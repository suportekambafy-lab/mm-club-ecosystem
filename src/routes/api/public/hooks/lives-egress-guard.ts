import { createFileRoute } from "@tanstack/react-router";

/**
 * Guarda de gravações (Vercel Cron, cada minuto; GET ou POST).
 *
 * Corrige a falha que gerou um "replay" de 11 horas: se o `stopEgress` do fim
 * da live falhar, o egress continua a empurrar RTMP para o Cloudflare durante
 * horas e o ficheiro gravado fica inutilizável.
 *
 * Regras:
 *  - egress ativo cuja live já não está `live` → parar;
 *  - egress ativo há mais de MAX_HOURS → parar (e encerrar a live);
 *  - live com status `live` sem atividade há mais de MAX_HOURS → encerrar.
 *
 * Auth: header `x-cron-secret` com CRON_SECRET.
 */
const MAX_HOURS = 6;

export const Route = createFileRoute("/api/public/hooks/lives-egress-guard")({
  server: {
    handlers: {
      GET: async ({ request }) => run(request),
      POST: async ({ request }) => run(request),
    },
  },
});

async function run(request: Request): Promise<Response> {
      {
        const { verifyCronRequest } = await import("@/lib/cron-auth.server");
        const denied = verifyCronRequest(request);
        if (denied) return denied;

        const actions: Array<Record<string, unknown>> = [];
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { listActiveEgress, parseRoomName, stopLiveRecording } = await import(
            "@/lib/live-egress.server"
          );

          const maxMs = MAX_HOURS * 60 * 60 * 1000;
          const now = Date.now();

          let active: Awaited<ReturnType<typeof listActiveEgress>> = [];
          try {
            active = await listActiveEgress();
          } catch (e) {
            console.error("[lives-egress-guard] listActiveEgress failed", e);
          }

          for (const e of active) {
            const parsed = e.roomName ? parseRoomName(e.roomName) : null;
            const tooLong = e.startedAtMs ? now - e.startedAtMs > maxMs : false;
            let stale = false;

            if (parsed) {
              const { data: live } = await supabaseAdmin
                .from("lives")
                .select("id,status")
                .eq("id", parsed.liveId)
                .maybeSingle();
              stale = !live || live.status !== "live";
            } else {
              stale = true; // sala desconhecida → não deve haver gravação
            }

            if (!stale && !tooLong) continue;
            const stopped = e.egressId ? await stopLiveRecording(e.egressId) : false;
            actions.push({ egressId: e.egressId, room: e.roomName, stale, tooLong, stopped });

            if (parsed && tooLong) {
              await supabaseAdmin
                .from("lives")
                .update({
                  status: "ended",
                  ended_at: new Date().toISOString(),
                  recording_stopped_at: new Date().toISOString(),
                })
                .eq("id", parsed.liveId)
                .eq("status", "live");
            }
          }

          // Teste automático de gravação (lives de teste "[SOAK]").
          try {
            const soak = await import("@/lib/recording-soak.server");
            await soak.finalizeSoaks();
            await soak.maybeAutoStartSoak();
          } catch (err) {
            console.warn("[soak] erro", err);
          }

          // Lives no ar sem gravação ativa → reiniciar.
          const { data: onAir } = await supabaseAdmin
            .from("lives")
            .select("id,mode,started_at,recording_stopped_at,is_test,description")
            .eq("status", "live");

          for (const row of onAir ?? []) {
            if (!row.is_test || !row.description?.startsWith("[SOAK]")) continue;
            try {
              const { tickSoak } = await import("@/lib/recording-soak.server");
              await tickSoak(row);
            } catch (err) {
              console.warn("[soak] tick falhou", err);
            }
          }

          for (const row of onAir ?? []) {
            // O anfitrião parou a gravação de propósito → não voltar a ligar.
            if (row.recording_stopped_at) continue;
            const hasActive = active.some((e) => {
              const p = e.roomName ? parseRoomName(e.roomName) : null;
              return p?.liveId === row.id;
            });
            if (hasActive) continue;
            // Diagnóstico: porque é que a gravação anterior parou (fica nos logs).
            try {
              const { getLiveRecordingStatus } = await import("@/lib/live-egress.server");
              const history = await getLiveRecordingStatus(row.id);
              const last = history
                .filter((e) => e.endedAt)
                .sort((a, b) => Number(b.endedAt) - Number(a.endedAt))[0];
              let storage: unknown = null;
              try {
                const { getStorageUsage } = await import("@/lib/cloudflare-stream.server");
                storage = await getStorageUsage();
              } catch {
                /* sem leitura do armazenamento */
              }
              console.warn("[lives-egress-guard] gravação parada, a religar", {
                liveId: row.id,
                lastEgress: last
                  ? {
                      egressId: last.egressId,
                      status: last.status,
                      error: last.error,
                      details: last.details,
                      kind: last.kind,
                      streams: last.streams,
                      startedAt: last.startedAt ? new Date(Number(last.startedAt) / 1e6).toISOString() : null,
                      endedAt: last.endedAt ? new Date(Number(last.endedAt) / 1e6).toISOString() : null,
                    }
                  : null,
                egressCount: history.length,
                storage,
              });
            } catch (err) {
              console.warn("[lives-egress-guard] diagnóstico falhou", err);
            }
            const { ensureLiveRecording } = await import("@/lib/live-recording.server");
            const res = await ensureLiveRecording(row.id);
            actions.push({ liveId: row.id, restartedRecording: res.ok, reason: res.reason });
          }

          // Lives penduradas em "live" há demasiado tempo (browser fechado).
          const cutoff = new Date(now - maxMs).toISOString();
          const { data: hanging } = await supabaseAdmin
            .from("lives")
            .select("id,started_at,recording_egress_id")
            .eq("status", "live")
            .lt("started_at", cutoff);

          for (const row of hanging ?? []) {
            if (row.recording_egress_id) await stopLiveRecording(row.recording_egress_id);
            await supabaseAdmin
              .from("lives")
              .update({
                status: "ended",
                ended_at: new Date().toISOString(),
                recording_stopped_at: new Date().toISOString(),
              })
              .eq("id", row.id);
            actions.push({ liveId: row.id, forcedEnd: true });
          }

          return new Response(
            JSON.stringify({ ok: true, activeEgress: active.length, actions }),
            { headers: { "Content-Type": "application/json" } },
          );
        } catch (e: any) {
          console.error("[lives-egress-guard] fatal", e);
          return new Response(JSON.stringify({ error: e?.message ?? "error", actions }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      }
}
