/**
 * Teste longo e automático da gravação das lives ("soak test").
 *
 * Cria uma live de TESTE (is_test = true: não aparece aos alunos e não envia
 * avisos), põe um "apresentador" na sala com uma ingress do LiveKit que toca um
 * replay antigo, e deixa a gravação real correr (egress → Cloudflare), igual a
 * uma aula. A guarda (cron a cada minuto) chama `tickSoak`, que:
 *  - escreve o estado da gravação nos logs a cada minuto ("[soak] ...");
 *  - provoca falhas de propósito: mata o egress (minuto 15 de cada meia hora)
 *    e faz 8 arranques ao mesmo tempo (minuto 5 de cada meia hora);
 *  - acaba a live ao fim de `minutes` e, 12 minutos depois, regista as
 *    gravações que a Cloudflare guardou e apaga tudo (vídeos, input, live).
 */
import { livekitRoomName } from "./livekit.server";

export const SOAK_MARK = "[SOAK]";
const SOAK_DONE = "[SOAK-DONE]";
/** Muda este valor (e publica) para correr outro teste. */
export const SOAK_RUN = "2026-12-10-a";
const SOAK_MINUTES = 180;
const SOURCES = ["36a58255281e67458d131016eb041aec", "c46a936aeaf362ed3359bef98d9b1b02"];

type SoakConfig = { minutes: number; sourceIndex?: number; run?: string; lastChaos?: number };

function lkEnv() {
  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!url || !apiKey || !apiSecret) throw new Error("LiveKit não configurado.");
  return { httpUrl: url.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:"), apiKey, apiSecret };
}

async function clients() {
  const sdk = await import("livekit-server-sdk");
  const env = lkEnv();
  return {
    sdk,
    room: new sdk.RoomServiceClient(env.httpUrl, env.apiKey, env.apiSecret),
    ingress: new sdk.IngressClient(env.httpUrl, env.apiKey, env.apiSecret),
    egress: new sdk.EgressClient(env.httpUrl, env.apiKey, env.apiSecret),
  };
}

function parseConfig(description: string | null): SoakConfig {
  try {
    return JSON.parse((description ?? "").slice(SOAK_MARK.length)) as SoakConfig;
  } catch {
    return { minutes: 180 };
  }
}

async function signedSourceUrl(uid: string): Promise<string> {
  const cf = await import("./cloudflare-stream.server");
  const dl = await cf.enableVideoDownload(uid);
  if (!dl.url || dl.status !== "ready") {
    throw new Error(`download ainda não pronto para ${uid} (${dl.status ?? "?"} ${dl.percentComplete ?? ""}%)`);
  }
  const token = await cf.signPlaybackToken(uid, { ttlSeconds: 6 * 3600, downloadable: true });
  return dl.url.replace(`/${uid}/`, `/${token}/`);
}

async function addPresenter(liveId: string, index: number) {
  const { sdk, ingress } = await clients();
  const uid = SOURCES[index % SOURCES.length]!;
  const url = await signedSourceUrl(uid);
  const info = await ingress.createIngress(sdk.IngressInput.URL_INPUT, {
    name: `soak-${liveId}-${index}`,
    roomName: livekitRoomName(liveId, "main"),
    participantIdentity: `soak-presenter-${index}`,
    participantName: "Apresentador de teste",
    url,
  });
  console.log("[soak] apresentador entrou", { liveId, source: uid, ingressId: info.ingressId });
}

export async function startSoak(minutes = SOAK_MINUTES) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: running } = await supabaseAdmin
    .from("lives")
    .select("id")
    .eq("is_test", true)
    .eq("status", "live")
    .like("description", `${SOAK_MARK}%`);
  if (running && running.length) return { ok: true, liveId: running[0]!.id, already: true };

  const now = new Date().toISOString();
  const config: SoakConfig = { minutes, sourceIndex: 0, run: SOAK_RUN };
  const { data: live, error } = await supabaseAdmin
    .from("lives")
    .insert({
      title: "Teste automático de gravação",
      description: SOAK_MARK + JSON.stringify(config),
      starts_at: now,
      started_at: now,
      went_live_at: now,
      status: "live",
      mode: "interactive",
      is_test: true,
      duration_minutes: minutes,
    })
    .select("id")
    .single();
  if (error || !live) throw new Error(error?.message ?? "insert falhou");

  const { room } = await clients();
  await room.createRoom({ name: livekitRoomName(live.id, "main"), emptyTimeout: 900 });
  await addPresenter(live.id, 0);

  const { ensureLiveRecording } = await import("./live-recording.server");
  const rec = await ensureLiveRecording(live.id);
  console.log("[soak] início", { liveId: live.id, minutes, recording: rec });
  return { ok: true, liveId: live.id, recording: rec };
}

/** Chamado pela guarda a cada minuto, para cada live de teste do soak no ar. */
export async function tickSoak(row: { id: string; description: string | null; started_at: string | null }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const config = parseConfig(row.description);
  const minute = Math.floor((Date.now() - new Date(row.started_at ?? Date.now()).getTime()) / 60000);
  const roomName = livekitRoomName(row.id, "main");
  const { room, ingress } = await clients();

  if (minute >= config.minutes) {
    await supabaseAdmin
      .from("lives")
      .update({ status: "ended", ended_at: new Date().toISOString(), recording_stopped_at: new Date().toISOString() })
      .eq("id", row.id);
    const { stopAllRoomEgress } = await import("./live-egress.server");
    await stopAllRoomEgress(roomName);
    for (const i of await ingress.listIngress({ roomName }).catch(() => [])) {
      if (i.ingressId) await ingress.deleteIngress(i.ingressId).catch(() => {});
    }
    await room.deleteRoom(roomName).catch(() => {});
    console.log("[soak] fim", { liveId: row.id, minute });
    return;
  }

  // Apresentador: se o vídeo acabou (ou a ingress falhou), entra o próximo.
  const participants = await room.listParticipants(roomName).catch(() => []);
  const presenters = participants.filter((p) => p.identity?.startsWith("soak-presenter"));
  // IngressState.Status: 0 inativa, 1 buffering, 2 a publicar, 3 erro, 4 acabou.
  const STATUS = ["INACTIVE", "BUFFERING", "PUBLISHING", "ERROR", "COMPLETE"];
  const ingresses = await ingress.listIngress({ roomName }).catch(() => []);
  const ingressStates = ingresses.map((i) => ({
    id: i.ingressId,
    status: STATUS[Number(i.state?.status ?? 0)] ?? String(i.state?.status),
    error: i.state?.error || null,
  }));
  const pending = ingresses.filter((i) => {
    const st = Number(i.state?.status ?? 0);
    return st !== 3 && st !== 4;
  });
  // Ingresses acabadas ou com erro: apagar.
  for (const i of ingresses) {
    if (!pending.includes(i) && i.ingressId) await ingress.deleteIngress(i.ingressId).catch(() => {});
  }
  // Mais do que uma à espera: ficar só com a mais recente.
  for (const i of pending.slice(0, -1)) {
    if (presenters.length === 0 && i.ingressId) await ingress.deleteIngress(i.ingressId).catch(() => {});
  }
  if (presenters.length === 0 && pending.length === 0) {
    const next = (config.sourceIndex ?? 0) + 1;
    await supabaseAdmin
      .from("lives")
      .update({ description: SOAK_MARK + JSON.stringify({ ...config, sourceIndex: next }) })
      .eq("id", row.id);
    try {
      await addPresenter(row.id, next);
    } catch (err) {
      console.warn("[soak] apresentador falhou", String(err));
    }
  }

  // Falhas provocadas (uma vez por minuto, mesmo que o cron corra duas vezes).
  let chaos: string | null = null;
  const chaosMinute = [5, 15, 25].includes(minute % 30) && config.lastChaos !== minute;
  if (chaosMinute) {
    const { data: cur } = await supabaseAdmin.from("lives").select("description").eq("id", row.id).maybeSingle();
    const curConfig = parseConfig(cur?.description ?? row.description);
    await supabaseAdmin
      .from("lives")
      .update({ description: SOAK_MARK + JSON.stringify({ ...curConfig, lastChaos: minute }) })
      .eq("id", row.id);
  }
  if (!chaosMinute) {
    /* sem falha provocada neste minuto */
  } else if (minute > 0 && minute % 30 === 15) {
    const { stopLiveRecording, getLiveRecordingStatus: liveStatus } = await import("./live-egress.server");
    const list = await liveStatus(row.id, { active: true });
    for (const e of list) if (e.egressId) await stopLiveRecording(e.egressId);
    chaos = `egress parado (${list.length})`;
  } else if (minute % 30 === 5) {
    // Corta a gravação e logo a seguir 8 entradas ao mesmo tempo tentam
    // religá-la: tem de ficar exatamente 1 gravação.
    const { stopAllRoomEgress } = await import("./live-egress.server");
    await stopAllRoomEgress(roomName);
    await new Promise((r) => setTimeout(r, 2000));
    const { ensureLiveRecording } = await import("./live-recording.server");
    const results = await Promise.all(Array.from({ length: 8 }, () => ensureLiveRecording(row.id)));
    await new Promise((r) => setTimeout(r, 3000));
    chaos = `8 arranques ao mesmo tempo: ${results.map((r) => r.reason).join(",")}`;
  }

  if (chaosMinute && minute % 30 === 25) {
    // O "anfitrião" sai da sala (como uma falha de internet): a gravação tem
    // de continuar com o mesmo egress.
    for (const i of ingresses) if (i.ingressId) await ingress.deleteIngress(i.ingressId).catch(() => {});
    chaos = "apresentador saiu da sala";
  }

  const { getLiveRecordingStatus } = await import("./live-egress.server");
  const active = await getLiveRecordingStatus(row.id, { active: true });
  console.log("[soak] minuto", {
    liveId: row.id,
    minute,
    activeEgress: active.length,
    egressIds: active.map((e) => e.egressId),
    presenters: presenters.length,
    participants: participants.length,
    ingress: ingressStates,
    chaos,
  });
}

/** Depois do fim: regista as gravações da Cloudflare e apaga tudo. */
export async function finalizeSoaks() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - 12 * 60 * 1000).toISOString();
  const { data: done } = await supabaseAdmin
    .from("lives")
    .select("id,cf_live_input_id,started_at,ended_at")
    .eq("is_test", true)
    .in("status", ["ended", "published"])
    .like("description", `${SOAK_MARK}%`)
    .lt("ended_at", cutoff);
  for (const row of done ?? []) {
    const cf = await import("./cloudflare-stream.server");
    const videos = row.cf_live_input_id ? await cf.listVideosForLiveInput(row.cf_live_input_id).catch(() => []) : [];
    const total = videos.reduce((s, v) => s + (v.duration ?? 0), 0);
    console.log("[soak] resultado", {
      liveId: row.id,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      parts: videos.length,
      totalMinutes: Math.round(total / 6) / 10,
      videos: videos.map((v) => ({ uid: v.uid, created: v.created, minutes: Math.round((v.duration ?? 0) / 6) / 10, state: v.status?.state })),
    });
    for (const v of videos) await cf.deleteVideo(v.uid).catch(() => {});
    if (row.cf_live_input_id) await cf.deleteLiveInput(row.cf_live_input_id).catch(() => {});
    // A linha fica (escondida, is_test) para não voltar a arrancar este teste.
    const { data: cur } = await supabaseAdmin.from("lives").select("description").eq("id", row.id).maybeSingle();
    await supabaseAdmin
      .from("lives")
      .update({ description: (cur?.description ?? "").replace(SOAK_MARK, SOAK_DONE) })
      .eq("id", row.id);
  }
}

/** Arranca o teste SOAK_RUN uma única vez (só em produção e sem live real no ar). */
export async function maybeAutoStartSoak() {
  if (process.env.VERCEL_ENV !== "production") return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing } = await supabaseAdmin
    .from("lives")
    .select("id")
    .eq("is_test", true)
    .like("description", `%"run":"${SOAK_RUN}"%`)
    .limit(1);
  if (existing && existing.length) return;
  const { data: real } = await supabaseAdmin
    .from("lives")
    .select("id")
    .eq("status", "live")
    .eq("is_test", false)
    .limit(1);
  if (real && real.length) return;
  await startSoak();
}
