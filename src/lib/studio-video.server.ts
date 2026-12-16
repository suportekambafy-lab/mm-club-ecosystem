// Motor de geração de vídeo do MM Studio.
// Usa o Lovable AI Gateway (/v1/videos, Veo 3.1) — sem chaves de terceiros.
// Server-only: nunca importar no cliente nem no module scope de *.functions.ts.

const GATEWAY = "https://ai.gateway.lovable.dev/v1/videos";
export const VIDEO_MODEL = "google/veo-3.1-fast";

export type VideoAspect = "9:16" | "1:1" | "16:9";

/** O Gemini Omni aceita 3 a 15 segundos por chamada. */
export function normalizeSeconds(seconds: number): string {
  return String(Math.min(15, Math.max(3, Math.round(seconds || 8))));
}

/** Veo aceita apenas tamanhos fixos; 1:1 cai para paisagem. */
export function sizeFromAspect(aspect: VideoAspect): string {
  return aspect === "9:16" ? "720x1280" : "1280x720";
}

function apiKey(): string {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY não configurada.");
  return key;
}

function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

/** Cria um job de vídeo e devolve o id. */
export async function startVideoJob(opts: {
  prompt: string;
  aspect: VideoAspect;
  seconds: number;
  ref?: { bytes: Uint8Array; mime: string } | null;
  /** More reference images (e.g. the avatar portrait), sent after `ref`. */
  extraRefs?: { bytes: Uint8Array; mime: string }[];
  /** Id do job anterior: continua esse vídeo (o resultado é o vídeo inteiro). */
  extendFrom?: string;
}): Promise<string> {
  const body: Record<string, unknown> = {
    model: VIDEO_MODEL,
    prompt: opts.prompt,
    seconds: normalizeSeconds(opts.seconds),
    size: sizeFromAspect(opts.aspect),
  };
  if (opts.extendFrom) body.extend_from = opts.extendFrom;
  if (opts.ref && !opts.extendFrom) {
    const mime = opts.ref.mime.startsWith("image/") ? opts.ref.mime : "image/jpeg";
    body.input_reference = `data:${mime};base64,${b64(opts.ref.bytes)}`;
  }
  if (opts.extraRefs?.length && !opts.extendFrom) {
    body.input_references = opts.extraRefs.map((r) => `data:${r.mime.startsWith("image/") ? r.mime : "image/jpeg"};base64,${b64(r.bytes)}`);
  }

  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 402 || /insufficient_quota|billing|exceeded your current quota|no credits/i.test(text)) {
      console.error("[studio] video: conta de IA sem saldo", res.status, text.slice(0, 300));
      throw new Error("O serviço de IA está sem saldo de momento. Já estamos a resolver; tenta mais tarde (não gastaste créditos).");
    }
    if (res.status === 429) throw new Error("Demasiados vídeos em geração — tenta novamente em instantes.");
    throw new Error(`Geração de vídeo falhou (${res.status}): ${text.slice(0, 220)}`);
  }
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error("O serviço de vídeo não devolveu identificador de job.");
  return json.id;
}

export type VideoJobStatus = {
  status: "pending" | "completed" | "failed";
  error?: { message?: string };
};

export async function pollVideoJob(jobId: string): Promise<VideoJobStatus> {
  const res = await fetch(`${GATEWAY}/${jobId}`, {
    headers: { Authorization: `Bearer ${apiKey()}` },
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Estado do vídeo (${res.status}): ${t.slice(0, 200)}`);
  }
  const job = (await res.json()) as {
    status?: string;
    error?: { code?: string; message?: string };
  };
  if (job.status === "completed") return { status: "completed" };
  if (job.status === "failed" || job.error) {
    return {
      status: "failed",
      error: { message: job.error?.message ?? "A geração de vídeo falhou." },
    };
  }
  return { status: "pending" };
}

/** Descarrega o MP4 de um job concluído (o 302 é seguido automaticamente). */
export async function downloadVideoBytes(jobId: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const res = await fetch(`${GATEWAY}/${jobId}/content`, {
    headers: { Authorization: `Bearer ${apiKey()}` },
  });
  if (!res.ok) throw new Error(`Download do vídeo falhou (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error("O serviço de vídeo devolveu ficheiro vazio.");
  return { bytes, mime: "video/mp4" };
}
