/**
 * Backup for chat and images: when OpenAI can't answer a request (no balance, key refused, model
 * retired, too many requests, outage), the same request goes to Gemini through its OpenAI-compatible API, so the
 * member gets an answer instead of an error. OpenAI is always tried first, so everything goes
 * back to normal by itself once it has balance again.
 *
 * Needs GEMINI_API_KEY. Overrides: GEMINI_CHAT_MODEL, GEMINI_CHAT_MODEL_LITE, GEMINI_IMAGE_MODEL,
 * GEMINI_IMAGE_SIZE (1K, 2K, 4K).
 * Server-only. Used by the outbound shim.
 */
import { classifyOpenAiOutage } from "./ai-failure";

const GEMINI_CHAT_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
/** Gemini counts its thinking inside the output limit, so small limits need some room. */
const THINKING_ROOM = 2048;

type Fetch = typeof fetch;
type Json = Record<string, any>;

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function chatFallbackEnabled(): boolean {
  return !!env("GEMINI_API_KEY");
}

/** Fields both APIs understand; anything else could make Gemini refuse the request. */
const SHARED_FIELDS = [
  "messages",
  "stream",
  "stream_options",
  "tools",
  "tool_choice",
  "temperature",
  "top_p",
  "stop",
  "response_format",
] as const;

/** The same chat request, written for Gemini. */
export function toGeminiChatBody(body: Json): Json {
  const out: Json = {};
  for (const f of SHARED_FIELDS) if (body[f] !== undefined) out[f] = body[f];
  const limit = body.max_completion_tokens ?? body.max_tokens;
  if (typeof limit === "number") out.max_tokens = limit + THINKING_ROOM;
  const lite = /nano|lite/.test(String(body.model ?? ""));
  out.model = lite
    ? (env("GEMINI_CHAT_MODEL_LITE") ?? "gemini-3.5-flash-lite")
    : (env("GEMINI_CHAT_MODEL") ?? "gemini-3.8-flash");
  out.reasoning_effort = "low";
  return out;
}

/** True when trying another provider makes sense (not for a request that is itself invalid). */
async function shouldFallBack(res: Response): Promise<boolean> {
  if (res.ok) return false;
  // 404 = OpenAI retired the model (e.g. gpt-4.1-nano).
  if ([401, 402, 403, 404, 408, 429].includes(res.status) || res.status >= 500) return true;
  if (res.status !== 400) return false;
  return classifyOpenAiOutage(res.status, await res.clone().text().catch(() => "")) !== null;
}

type Watch = {
  /** Gets the OpenAI error when Gemini took over. */
  onSwitch?: (openai: Response) => void;
  /** Gets Gemini's own error when it failed too. */
  onGeminiError?: (gemini: Response) => void;
};
export type FallbackWatch = Watch;

/**
 * Runs `send` (the OpenAI call) and, if OpenAI is unavailable, answers with `gemini` instead.
 * `anyError` also switches when OpenAI refused the request itself.
 * If Gemini fails too, the caller sees the original OpenAI result.
 */
async function withGemini(
  signal: AbortSignal | undefined,
  send: () => Promise<Response>,
  gemini: (key: string) => Promise<Response>,
  watch: Watch,
  anyError = false,
): Promise<Response> {
  let first: Response | null = null;
  let thrown: unknown;
  try {
    first = await send();
    if (first.ok || !(anyError || (await shouldFallBack(first)))) return first;
  } catch (e) {
    if (signal?.aborted) throw e;
    thrown = e;
  }

  const giveUp = (): Response => {
    if (first) return first;
    throw thrown;
  };
  const key = env("GEMINI_API_KEY");
  if (!key) return giveUp();

  try {
    const res = await gemini(key);
    if (res.ok) {
      console.warn(`[ai-fallback] OpenAI unavailable (${first?.status ?? "network"}), answered by Gemini`);
      if (first) watch.onSwitch?.(first);
      return res;
    }
    console.error(`[ai-fallback] Gemini failed too (${res.status})`);
    watch.onGeminiError?.(res);
  } catch (e) {
    if (signal?.aborted) throw e;
    console.error("[ai-fallback] Gemini not reachable");
  }
  return giveUp();
}

/** A chat request: OpenAI first, Gemini if it is unavailable. */
export function chatWithGeminiFallback(
  original: Fetch,
  body: Json,
  signal: AbortSignal | undefined,
  send: () => Promise<Response>,
  watch: Watch = {},
): Promise<Response> {
  return withGemini(
    signal,
    send,
    (key) =>
      original(GEMINI_CHAT_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(toGeminiChatBody(body)),
        signal,
      }),
    watch,
  );
}

// ---- Images ----

const GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const RATIOS = ["1:1", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "16:9", "9:16", "21:9"];

/** "1024x1536" -> the closest shape Gemini can make ("2:3"); undefined when no size was asked. */
export function aspectFor(size: unknown): string | undefined {
  const m = /^(\d+)x(\d+)$/.exec(String(size ?? ""));
  if (!m) return undefined;
  const want = Math.log(Number(m[1]) / Number(m[2]));
  const off = (r: string) => {
    const [w, h] = r.split(":").map(Number);
    return Math.abs(Math.log(w / h) - want);
  };
  return RATIOS.reduce((best, r) => (off(r) < off(best) ? r : best));
}

function imageOf(interaction: any): string | null {
  let found: string | null = typeof interaction?.output_image?.data === "string" ? interaction.output_image.data : null;
  for (const step of interaction?.steps ?? []) {
    if (step?.type !== "model_output") continue;
    for (const c of step.content ?? []) if (c?.type === "image" && typeof c.data === "string" && c.data) found = c.data;
  }
  return found;
}

export type ImageRequest = { prompt: string; size?: unknown; images: Blob[] };

/**
 * An image request: OpenAI first, Gemini if it is unavailable. The answer always has OpenAI's
 * shape ({ data: [{ b64_json }] }, PNG). `anyError` is for callers asking for the second engine
 * after OpenAI already refused: Gemini then applies its own content rules.
 */
export function imageWithGeminiFallback(
  original: Fetch,
  image: ImageRequest,
  signal: AbortSignal | undefined,
  send: () => Promise<Response>,
  watch: Watch = {},
  anyError = false,
): Promise<Response> {
  return withGemini(
    signal,
    send,
    async (key) => {
      const aspect = aspectFor(image.size);
      const refs = await Promise.all(
        image.images.map(async (b) => ({
          type: "image",
          mime_type: b.type || "image/png",
          data: Buffer.from(await b.arrayBuffer()).toString("base64"),
        })),
      );
      const res = await original(GEMINI_INTERACTIONS_URL, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({
          model: env("GEMINI_IMAGE_MODEL") ?? "gemini-nano-banana-2.1",
          input: [{ type: "text", text: image.prompt }, ...refs],
          response_format: {
            type: "image",
            mime_type: "image/png",
            image_size: env("GEMINI_IMAGE_SIZE") ?? "1K",
            ...(aspect ? { aspect_ratio: aspect } : {}),
          },
        }),
        signal,
      });
      if (!res.ok) return res;
      const b64 = imageOf(await res.json().catch(() => null));
      if (!b64) return Response.json({ error: { message: "Gemini returned no image" } }, { status: 502 });
      return Response.json({ data: [{ b64_json: b64 }] });
    },
    watch,
    anyError,
  );
}
