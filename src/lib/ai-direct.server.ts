/**
 * Direct AI providers for running outside Lovable (used by the outbound shim).
 *
 * Calls written for the Lovable AI gateway (OpenAI-compatible) are answered by:
 *   - OpenAI (OPENAI_API_KEY) for chat, embeddings, images and transcription;
 *   - Gemini (GEMINI_API_KEY) for chat and images when OpenAI is unavailable (see ai-chat-fallback.server.ts);
 *   - Gemini (GEMINI_API_KEY) for video generation (/v1/videos, Gemini Omni via the Interactions API).
 *
 * Model overrides: OPENAI_CHAT_MODEL, OPENAI_CHAT_MODEL_LITE, OPENAI_IMAGE_MODEL,
 * OPENAI_IMAGE_FALLBACK_MODEL, GEMINI_VIDEO_MODEL.
 */

import { chatWithGeminiFallback, imageWithGeminiFallback, type FallbackWatch } from "./ai-chat-fallback.server";

const OPENAI_BASE = "https://api.openai.com/v1";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function directAiEnabled(): boolean {
  const provider = env("AI_PROVIDER");
  if (provider) return provider === "openai";
  return !env("AI_GATEWAY_API_KEY") && !!env("OPENAI_API_KEY");
}

/** Maps a Lovable-gateway model id to the OpenAI model that replaces it. */
export function mapModel(model: string): string {
  if (model.startsWith("openai/")) {
    const name = model.slice("openai/".length);
    return name.startsWith("gpt-image") ? (env("OPENAI_IMAGE_MODEL") ?? name) : name;
  }
  if (model.startsWith("google/")) {
    if (model.includes("image")) return env("OPENAI_IMAGE_FALLBACK_MODEL") ?? env("OPENAI_IMAGE_MODEL") ?? "gpt-image-2";
    if (model.includes("lite")) return env("OPENAI_CHAT_MODEL_LITE") ?? "gpt-4.1-nano";
    return env("OPENAI_CHAT_MODEL") ?? "gpt-4.1-mini";
  }
  return model;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function dataUrlToBlob(url: string): Blob | null {
  const m = /^data:([^;,]+);base64,(.+)$/s.exec(url);
  if (!m) return null;
  return new Blob([Buffer.from(m[2], "base64")], { type: m[1] });
}

type Fetch = typeof fetch;

async function openai(original: Fetch, request: Request, path: string, search: string, watch?: FallbackWatch): Promise<Response> {
  const key = env("OPENAI_API_KEY");
  if (!key) throw new Error("OPENAI_API_KEY is not configured");
  const target = `${OPENAI_BASE}${path}${search}`;
  const auth = { authorization: `Bearer ${key}` };
  if (request.method === "GET" || request.method === "HEAD") {
    return original(target, { method: request.method, headers: auth, signal: request.signal });
  }

  const type = request.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const model = form.get("model");
    if (typeof model === "string") form.set("model", mapModel(model));
    const send = () => original(target, { method: request.method, headers: auth, body: form, signal: request.signal });
    if (path !== "/images/edits" || form.has("mask")) return send();
    const images = [...form.getAll("image[]"), ...form.getAll("image")].filter((f): f is File => typeof f !== "string");
    return imageWithGeminiFallback(original, { prompt: String(form.get("prompt") ?? ""), size: form.get("size"), images }, request.signal, send, watch);
  }

  const body = JSON.parse((await request.text()) || "{}") as Record<string, any>;
  if (typeof body.model === "string") body.model = mapModel(body.model);

  // Gemini-style image request (chat messages on /images/generations): turn it into
  // an OpenAI image generation, or an image edit when reference images are attached.
  if (path === "/images/generations" && Array.isArray(body.messages)) {
    const parts = body.messages.flatMap((m: any) => (Array.isArray(m?.content) ? m.content : [{ type: "text", text: String(m?.content ?? "") }]));
    const prompt = parts.filter((p: any) => p?.type === "text").map((p: any) => p.text).join("\n").trim();
    const images = parts
      .filter((p: any) => p?.type === "image_url")
      .map((p: any) => dataUrlToBlob(String(p.image_url?.url ?? "")))
      .filter((b: Blob | null): b is Blob => !!b);
    // The code asks for this engine when OpenAI refused the prompt: any refusal goes on to Gemini.
    const orGemini = (send: () => Promise<Response>) =>
      imageWithGeminiFallback(original, { prompt, size: body.size, images }, request.signal, send, watch, true);
    if (images.length > 0) {
      const form = new FormData();
      form.append("model", body.model);
      form.append("prompt", prompt);
      form.append("n", "1");
      if (typeof body.size === "string") form.append("size", body.size);
      images.slice(0, 4).forEach((blob: Blob, i: number) => form.append("image[]", blob, `ref-${i}.${blob.type.includes("jpeg") ? "jpg" : "png"}`));
      return orGemini(() => original(`${OPENAI_BASE}/images/edits`, { method: "POST", headers: auth, body: form, signal: request.signal }));
    }
    return orGemini(() =>
      original(target, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ model: body.model, prompt, n: 1, ...(typeof body.size === "string" ? { size: body.size } : {}) }),
        signal: request.signal,
      }),
    );
  }

  const send = () =>
    original(target, {
      method: request.method,
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: request.signal,
    });
  if (path === "/images/generations") {
    return imageWithGeminiFallback(original, { prompt: String(body.prompt ?? ""), size: body.size, images: [] }, request.signal, send, watch);
  }
  return path === "/chat/completions" ? chatWithGeminiFallback(original, body, request.signal, send, watch) : send();
}

// ---- Video: emulate the gateway's /v1/videos API on top of Gemini ----
// Google retired Veo on the Gemini API (late 2026): video now comes from the Gemini Omni
// models through the Interactions API. We start a background interaction, poll it, and
// decode the base64 MP4 that the finished interaction carries.

const ASPECTS: Record<string, string> = { "720x1280": "9:16", "1280x720": "16:9", "1024x1024": "1:1" };

function videoOf(interaction: any): { data: string; mime: string } | null {
  let found: { data: string; mime: string } | null = null;
  for (const step of interaction?.steps ?? []) {
    if (step?.type !== "model_output") continue;
    for (const c of step.content ?? []) {
      if (c?.type === "video" && typeof c.data === "string" && c.data) found = { data: c.data, mime: c.mime_type ?? "video/mp4" };
    }
  }
  return found;
}

async function geminiVideo(original: Fetch, request: Request, path: string): Promise<Response> {
  const key = env("GEMINI_API_KEY");
  if (!key) return json(503, { error: { message: "GEMINI_API_KEY is not configured" } });
  const headers = { "x-goog-api-key": key, "content-type": "application/json" };
  const model = env("GEMINI_VIDEO_MODEL") ?? "gemini-omni-1.2-flash";

  if (request.method === "POST" && path === "/videos") {
    const body = JSON.parse((await request.text()) || "{}") as Record<string, any>;
    const seconds = Number(body.seconds ?? 8) || 8;
    const aspect = ASPECTS[String(body.size ?? "")] ?? "16:9";
    const extendFrom = typeof body.extend_from === "string" && /^[A-Za-z0-9_-]+$/.test(body.extend_from) ? body.extend_from : null;
    // Formato, duração e resolução pedidos de forma explícita (antes iam só no texto, e o
    // Gemini podia ignorar o 9:16). Resolução: 720p por defeito; GEMINI_VIDEO_RESOLUTION=1080p
    // pede a versão ampliada pela Google (custa ~50% mais por segundo).
    const resolution = env("GEMINI_VIDEO_RESOLUTION");
    const responseFormat: Record<string, string> = {
      type: "video",
      aspect_ratio: aspect === "9:16" ? "9:16" : "16:9",
      duration: `${Math.min(15, Math.max(3, Math.round(seconds)))}s`,
    };
    if (resolution && /^(360p|720p|1080p|4k)$/.test(resolution)) responseFormat.resolution = resolution;
    if (extendFrom) {
      const res = await original(`${GEMINI_BASE}/interactions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          background: true,
          previous_interaction_id: extendFrom,
          // Continuação: duração e formato vêm do vídeo anterior; só a resolução, se escolhida.
          ...(responseFormat.resolution ? { response_format: { type: "video", resolution: responseFormat.resolution } } : {}),
          input: `Continue this exact video seamlessly for ${seconds} more seconds, with no cut or visual reset: same people, same product, same place, same lighting, same camera style and same voice. ${String(body.prompt ?? "")}`,
        }),
      });
      const out: any = await res.json().catch(() => null);
      if (!res.ok || !out?.id) return json(res.ok ? 502 : res.status, { error: { message: out?.error?.message ?? "Gemini video extension failed" } });
      return json(200, { id: out.id, status: "queued" });
    }
    const text = `Generate a ${seconds} second video in ${aspect} aspect ratio, no on-screen text unless asked. ${String(body.prompt ?? "")}`;
    const dataUrls = [body.input_reference, ...(Array.isArray(body.input_references) ? body.input_references : [])];
    const images = dataUrls
      .map((u) => (typeof u === "string" ? /^data:([^;,]+);base64,(.+)$/s.exec(u) : null))
      .filter((m): m is RegExpExecArray => !!m)
      .slice(0, 4)
      .map((m) => ({ type: "image", mime_type: m[1], data: m[2] }));
    const input = images.length
      ? [
          {
            type: "text",
            text:
              images.length === 1
                ? `${text} Use the attached image as the exact product reference: keep its shape, colours and label identical.`
                : `${text} The attached images are references, in order, as described above.`,
          },
          ...images,
        ]
      : text;
    const res = await original(`${GEMINI_BASE}/interactions`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, background: true, input, response_format: responseFormat }),
    });
    const out: any = await res.json().catch(() => null);
    if (!res.ok || !out?.id) return json(res.ok ? 502 : res.status, { error: { message: out?.error?.message ?? "Gemini video request failed" } });
    return json(200, { id: out.id, status: "queued" });
  }

  const match = /^\/videos\/([A-Za-z0-9_-]+)(\/content)?$/.exec(path);
  if (request.method === "GET" && match) {
    const res = await original(`${GEMINI_BASE}/interactions/${match[1]}`, { headers });
    const it: any = await res.json().catch(() => null);
    if (!res.ok) return json(res.status, { error: { message: it?.error?.message ?? "Gemini interaction lookup failed" } });
    const video = videoOf(it);

    if (!match[2]) {
      if (it?.status === "in_progress" || it?.status === "queued") return json(200, { id: match[1], status: "in_progress" });
      if (it?.status === "completed" && video) return json(200, { id: match[1], status: "completed" });
      const message = it?.error?.message ?? (it?.status === "completed" ? "O Gemini não devolveu vídeo (pedido recusado pelos filtros)." : "A geração de vídeo falhou.");
      return json(200, { id: match[1], status: "failed", error: { message } });
    }
    if (!video) return json(404, { error: { message: "video not ready" } });
    return new Response(Buffer.from(video.data, "base64"), { status: 200, headers: { "content-type": video.mime } });
  }

  return json(404, { error: { message: "unsupported video route" } });
}

/** Answers a Lovable AI gateway request with OpenAI (or Gemini for video). */
export async function handleDirectAi(original: Fetch, request: Request, url: URL, watch?: FallbackWatch): Promise<Response> {
  const path = url.pathname.replace(/^\/v1/, "");
  if (path === "/videos" || path.startsWith("/videos/")) return geminiVideo(original, request, path);
  return openai(original, request, path, url.search, watch);
}
