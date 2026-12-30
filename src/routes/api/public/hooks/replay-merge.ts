import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";

/**
 * Juntar as partes de um replay num só vídeo (feito fora da Vercel, com ffmpeg).
 *
 * Auth: header `x-merge-secret` igual a REPLAY_MERGE_SECRET (só servidor).
 * Ações (JSON):
 *  - { action: "parts", liveId }            → partes por ordem + link MP4 de cada
 *  - { action: "upload", liveId, sizeBytes } → URL tus para carregar o vídeo junto
 *  - { action: "attach", liveId, videoUid }  → o vídeo junto passa a ser o replay
 *  - { action: "detach", liveId }            → volta às partes originais
 */
function authorized(request: Request): boolean {
  const expected = process.env.REPLAY_MERGE_SECRET;
  const provided = request.headers.get("x-merge-secret") ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const Route = createFileRoute("/api/public/hooks/replay-merge")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!authorized(request)) return json({ error: "unauthorized" }, 401);
        const body = (await request.json().catch(() => ({}))) as {
          action?: string;
          liveId?: string;
          sizeBytes?: number;
          videoUid?: string;
        };
        if (!body.liveId || !/^[0-9a-f-]{36}$/i.test(body.liveId)) return json({ error: "liveId" }, 400);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: live, error } = await supabaseAdmin
          .from("lives")
          .select("id,title,status,cf_live_input_id,recording_video_uid")
          .eq("id", body.liveId)
          .maybeSingle();
        if (error) return json({ error: error.message }, 500);
        if (!live) return json({ error: "not_found" }, 404);
        if (live.status === "live") return json({ error: "live_on_air" }, 409);

        const cf = await import("@/lib/cloudflare-stream.server");

        try {
          if (body.action === "parts") {
            if (!live.cf_live_input_id) return json({ parts: [] });
            const videos = await cf.listVideosForLiveInput(live.cf_live_input_id);
            const ready = videos
              .filter((v) => v.readyToStream)
              .sort((a, b) => new Date(a.created ?? 0).getTime() - new Date(b.created ?? 0).getTime());
            const parts = [];
            for (const v of ready) {
              const dl = await cf.enableVideoDownload(v.uid);
              // Os vídeos exigem URL assinado: trocar o uid pelo token no caminho.
              let signedUrl: string | null = null;
              if (dl.url) {
                try {
                  const token = await cf.signPlaybackToken(v.uid, { ttlSeconds: 6 * 3600, downloadable: true });
                  signedUrl = dl.url.replace(`/${v.uid}/`, `/${token}/`);
                } catch (e) {
                  signedUrl = null;
                }
              }
              parts.push({ uid: v.uid, created: v.created, duration: v.duration, download: { ...dl, signedUrl } });
            }
            return json({ title: live.title, recordingVideoUid: live.recording_video_uid, parts });
          }

          if (body.action === "upload") {
            const size = Number(body.sizeBytes);
            if (!Number.isFinite(size) || size <= 0) return json({ error: "sizeBytes" }, 400);
            const up = await cf.createTusDirectUpload(size, `Replay completo — ${live.title}`);
            return json(up);
          }

          if (body.action === "attach") {
            if (!body.videoUid) return json({ error: "videoUid" }, 400);
            const details = await cf.getVideoDetails(body.videoUid);
            if (!details?.readyToStream) return json({ error: "not_ready" }, 409);
            const { error: upErr } = await supabaseAdmin
              .from("lives")
              .update({ recording_video_uid: body.videoUid, status: "published" })
              .eq("id", live.id);
            if (upErr) return json({ error: upErr.message }, 500);
            return json({ ok: true, previous: live.recording_video_uid });
          }

          if (body.action === "detach") {
            // Repor a primeira parte original; o getLive volta a mostrar as partes.
            if (!live.cf_live_input_id) return json({ error: "no_input" }, 400);
            const videos = await cf.listVideosForLiveInput(live.cf_live_input_id);
            const first = videos
              .filter((v) => v.readyToStream)
              .sort((a, b) => new Date(a.created ?? 0).getTime() - new Date(b.created ?? 0).getTime())[0];
            await supabaseAdmin
              .from("lives")
              .update({ recording_video_uid: first?.uid ?? null })
              .eq("id", live.id);
            return json({ ok: true });
          }

          return json({ error: "action" }, 400);
        } catch (e) {
          return json({ error: e instanceof Error ? e.message : String(e) }, 500);
        }
      },
    },
  },
});
