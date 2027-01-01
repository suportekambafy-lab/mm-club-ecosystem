/**
 * Backup for text AI: when OpenAI can't answer a chat request (no balance, key refused, model
 * retired, too many requests, outage), the same request goes to Gemini through its OpenAI-compatible API, so the
 * member gets an answer instead of an error. OpenAI is always tried first, so everything goes
 * back to normal by itself once it has balance again.
 *
 * Needs GEMINI_API_KEY. Overrides: GEMINI_CHAT_MODEL, GEMINI_CHAT_MODEL_LITE.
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

/**
 * Runs `send` (the OpenAI call) and, if OpenAI is unavailable, answers with Gemini instead.
 * `onSwitch` gets the OpenAI error when Gemini took over, `onGeminiError` Gemini's own error.
 * If Gemini fails too, the caller sees the original OpenAI result.
 */
export async function chatWithGeminiFallback(
  original: Fetch,
  body: Json,
  signal: AbortSignal | undefined,
  send: () => Promise<Response>,
  watch: { onSwitch?: (openai: Response) => void; onGeminiError?: (gemini: Response) => void } = {},
): Promise<Response> {
  let first: Response | null = null;
  let thrown: unknown;
  try {
    first = await send();
    if (!(await shouldFallBack(first))) return first;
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
    const res = await original(GEMINI_CHAT_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(toGeminiChatBody(body)),
      signal,
    });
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
