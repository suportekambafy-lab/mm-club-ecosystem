/**
 * Recording orchestration for interactive rooms (server-only).
 *
 * `ensureLiveRecording` is idempotent: it starts a RoomComposite egress that
 * pushes the composed room into the live's Cloudflare Stream input, but only
 * when the live is on air and no active egress exists yet. It is safe to call
 * on every join / heartbeat, which covers the common race where the host
 * presses "Ir ao ar" before the LiveKit room actually exists (LiveKit rejects
 * egress with "requested room does not exist" in that window).
 */
import { livekitRoomName } from "./livekit.server";
import { startLiveRecording, getLiveRecordingStatus } from "./live-egress.server";
import { recordingStorageBlock } from "./recording-rules";

export async function ensureLiveRecording(liveId: string): Promise<{
  ok: boolean;
  egressId: string | null;
  reason: string | null;
}> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: live } = await supabaseAdmin
      .from("lives")
      .select("id,title,status,mode,recording_egress_id,recording_started_at,cf_live_input_id,cf_rtmps_url,cf_stream_key")
      .eq("id", liveId)
      .maybeSingle();

    if (!live) return { ok: false, egressId: null, reason: "live_not_found" };
    if (live.status !== "live") return { ok: false, egressId: null, reason: "not_live" };

    const roomName = livekitRoomName(liveId, "main");

    // Already recording?
    try {
      const active = await getLiveRecordingStatus(liveId, { active: true });
      const running = active.find(
        (e) => e.status === "EGRESS_ACTIVE" || e.status === "EGRESS_STARTING",
      );
      if (running) {
        if (running.egressId && running.egressId !== live.recording_egress_id) {
          await supabaseAdmin
            .from("lives")
            .update({ recording_egress_id: running.egressId })
            .eq("id", liveId);
        }
        return { ok: true, egressId: running.egressId ?? null, reason: "already_running" };
      }
    } catch {
      /* fall through and try to start */
    }

    // Never start an ingest known to be rejected. Check after already-running
    // egress so existing recordings are not interrupted by this admission guard.
    try {
      const { getStorageUsage } = await import("@/lib/cloudflare-stream.server");
      const reason = recordingStorageBlock(await getStorageUsage());
      if (reason) return { ok: false, egressId: null, reason };
    } catch {
      // Existing RTMP credentials/S3 fallback may still work when read access
      // to the storage endpoint is unavailable; preserve that fallback.
    }

    // Provision a Cloudflare live input if the row lacks one.
    let rtmpsUrl = live.cf_rtmps_url;
    let streamKey = live.cf_stream_key;
    if (!rtmpsUrl || !streamKey) {
      try {
        const { createLiveInput } = await import("@/lib/cloudflare-stream.server");
        const input = await createLiveInput({ title: live.title ?? "MM Club Live" });
        rtmpsUrl = input.rtmps.url;
        streamKey = input.rtmps.streamKey;
        await supabaseAdmin
          .from("lives")
          .update({
            cf_live_input_id: input.uid,
            cf_rtmps_url: input.rtmps.url,
            cf_stream_key: input.rtmps.streamKey,
            cf_webrtc_url: input.webRTC?.url ?? null,
            cf_playback_id: input.uid,
          })
          .eq("id", liveId);
      } catch (err) {
        console.warn("[live-recording] cf input provisioning failed", err);
      }
    }

    // Lives antigas foram criadas com timeoutSeconds 30: atualizar antes de
    // ligar, para que uma falha curta não abra uma parte nova do replay.
    const inputId = live.cf_live_input_id;
    if (inputId) {
      try {
        const { applyLiveInputRecordingSettings } = await import("@/lib/cloudflare-stream.server");
        await applyLiveInputRecordingSettings(inputId);
      } catch (err) {
        console.warn("[live-recording] could not update recording timeout", err);
      }
    }

    // Só um arranque de cada vez: várias entradas na sala (e a guarda do cron)
    // chamavam isto ao mesmo tempo e abriam dois egress para a mesma chave do
    // Cloudflare, que desliga um deles. Reserva de 45 s na própria live.
    const previousStartedAt = live.recording_started_at ?? null;
    const claimAt = new Date().toISOString();
    const claimCutoff = new Date(Date.now() - 45_000).toISOString();
    const { data: claimed } = await supabaseAdmin
      .from("lives")
      .update({ recording_started_at: claimAt })
      .eq("id", liveId)
      .or(`recording_started_at.is.null,recording_started_at.lt.${claimCutoff}`)
      .select("id");
    if (!claimed || claimed.length === 0) {
      return { ok: true, egressId: null, reason: "starting_elsewhere" };
    }

    // Sempre RTMPS primeiro (o RTMP simples só se o RTMPS recusar arrancar).
    // Antes alternava para RTMP depois de uma falha, e era o RTMP simples que
    // caía (ver live-egress.server.ts).
    const result = await startLiveRecording({ liveId, roomName, rtmpsUrl, streamKey, variant: "rtmps" });
    if (!result.egressId) {
      await supabaseAdmin
        .from("lives")
        .update({ recording_started_at: previousStartedAt })
        .eq("id", liveId)
        .eq("recording_started_at", claimAt);
    }
    if (result.egressId) {
      await supabaseAdmin
        .from("lives")
        .update({
          recording_egress_id: result.egressId,
          recording_started_at: new Date().toISOString(),
          recording_stopped_at: null,
          recording_filepath: result.filepath,
        })
        .eq("id", liveId);
      return { ok: true, egressId: result.egressId, reason: result.target };
    }

    return { ok: false, egressId: null, reason: result.error ?? "start_failed" };
  } catch (err) {
    console.warn("[live-recording] ensure failed", err);
    return { ok: false, egressId: null, reason: err instanceof Error ? err.message : "error" };
  }
}
