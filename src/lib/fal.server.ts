// fal.ai queue client (Kling video edit, ElevenLabs voice changer, ffmpeg merge).
// Server-only: never import in the client or at module scope of *.functions.ts.

const QUEUE = "https://queue.fal.run";

export const FAL_MODELS = {
  swapFlash: "kling/v4/flash/video-to-video", // 720p, 3–20s
  swapEdit: "kling/v4/video-to-video/edit", // 3–30s
  swapO3: "fal-ai/kling-video/o3/pro/video-to-video/edit", // 3–15s, mais realista ($0.168/s de saída)
  voice: "fal-ai/elevenlabs/voice-changer",
  merge: "fal-ai/ffmpeg-api/merge-audio-video",
  lipsync: "fal-ai/sync-lipsync/v2",
  subtitles: "fal-ai/workflow-utilities/auto-subtitle",
  scale: "fal-ai/workflow-utilities/scale-video",
} as const;

export type FalJob = { requestId: string; statusUrl: string; responseUrl: string };

function key(): string {
  const k = process.env.FAL_KEY?.trim();
  if (!k) throw new Error("FAL_KEY não configurada.");
  return k;
}

function headers() {
  return { Authorization: `Key ${key()}`, "Content-Type": "application/json" };
}

/** Only follow URLs that point back at fal's own queue. */
function assertQueueUrl(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== "queue.fal.run") throw new Error("Endereço do fal.ai inválido.");
  return u.toString();
}

export async function falSubmit(model: string, input: Record<string, unknown>): Promise<FalJob> {
  const res = await fetch(`${QUEUE}/${model}`, { method: "POST", headers: headers(), body: JSON.stringify(input) });
  const json = (await res.json().catch(() => null)) as { request_id?: string; status_url?: string; response_url?: string; detail?: unknown } | null;
  if (!res.ok || !json?.request_id || !json.status_url || !json.response_url) {
    const detail = json?.detail ? JSON.stringify(json.detail).slice(0, 240) : "";
    if (res.status === 402 || res.status === 403) throw new Error("Sem saldo no fal.ai para editar o vídeo agora.");
    throw new Error(`O editor de vídeo recusou o pedido (${res.status}). ${detail}`.trim());
  }
  return { requestId: json.request_id, statusUrl: assertQueueUrl(json.status_url), responseUrl: assertQueueUrl(json.response_url) };
}

export type FalStatus = { state: "pending" | "completed" | "failed"; error?: string };

export async function falStatus(job: FalJob): Promise<FalStatus> {
  const res = await fetch(assertQueueUrl(job.statusUrl), { headers: headers() });
  const json = (await res.json().catch(() => null)) as { status?: string; error?: string } | null;
  if (!res.ok) return { state: "failed", error: `Estado do editor (${res.status}).` };
  if (json?.status === "COMPLETED") return json.error ? { state: "failed", error: json.error } : { state: "completed" };
  if (json?.status === "IN_QUEUE" || json?.status === "IN_PROGRESS") return { state: "pending" };
  return { state: "failed", error: json?.error ?? "O editor de vídeo falhou." };
}

/** Result payload; throws with fal's message when the job failed (e.g. content filter). */
export async function falResult<T = Record<string, unknown>>(job: FalJob): Promise<T> {
  const res = await fetch(assertQueueUrl(job.responseUrl), { headers: headers() });
  const json = (await res.json().catch(() => null)) as (T & { detail?: unknown }) | null;
  if (!res.ok || !json) {
    const detail = json && (json as { detail?: unknown }).detail ? JSON.stringify((json as { detail?: unknown }).detail).slice(0, 240) : "";
    throw new Error(`O editor de vídeo falhou (${res.status}). ${detail}`.trim());
  }
  return json;
}

/** Downloads a file fal produced (its own CDN). */
export async function falDownload(url: string): Promise<Uint8Array> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !/(^|\.)fal\.media$|(^|\.)fal\.run$|(^|\.)fal\.ai$/.test(u.hostname)) {
    throw new Error("Ficheiro do editor num endereço inesperado.");
  }
  const res = await fetch(u.toString(), { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Download do vídeo editado falhou (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error("O editor devolveu um ficheiro vazio.");
  return bytes;
}
