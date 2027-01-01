/**
 * Outbound fetch shim for running MM Club outside Lovable (e.g. on Vercel).
 *
 * Inactive unless OFF_LOVABLE=1, so the Lovable deployment is unaffected.
 *
 * OFF_LOVABLE=1
 *   Rewrites calls to Lovable-only gateways to the providers' own APIs:
 *   - ai.gateway.lovable.dev/v1/*            -> AI_GATEWAY_BASE_URL/* (Bearer AI_GATEWAY_API_KEY),
 *     or, with AI_PROVIDER=openai (default when only OPENAI_API_KEY is set), straight to
 *     OpenAI, and to Gemini for /v1/videos (see ai-direct.server.ts)
 *   - connector-gateway.lovable.dev/resend/* -> api.resend.com/*      (Bearer X-Connection-Api-Key)
 *   - connector-gateway.lovable.dev/paddle/* -> (sandbox-)api.paddle.com/*
 *   - connector-gateway.lovable.dev/firecrawl/* -> api.firecrawl.dev/*
 *   The code still checks that LOVABLE_API_KEY is set; any placeholder works, it is never sent.
 *
 *   Chat requests to OpenAI (direct or through the gateway name) fall back to Gemini when OpenAI
 *   has no balance or is down (see ai-chat-fallback.server.ts).
 *
 * SAFE_MODE=1 (test deployments)
 *   Only allowlisted hosts are reachable. Emails and web push are swallowed with a fake
 *   success, Stripe/Mollie need test keys, Viva must be the demo environment, and
 *   everything else (old app, CRM, Meta CAPI, partner webhooks...) is blocked with a 503.
 *   Extra hosts: SAFE_MODE_ALLOW_HOSTS="host1,host2".
 *   Exception: a Resend call marked with the SAFE_MODE_EMAIL_HEADER (set by send-email.ts only
 *   for one-to-one access emails, e.g. the welcome email with the password) is delivered.
 */

import { chatFallbackEnabled, chatWithGeminiFallback } from "./ai-chat-fallback.server";
import { directAiEnabled, handleDirectAi } from "./ai-direct.server";
import { STAFF_PUSH_HEADER } from "./staff-push-header";

const LOVABLE_AI = "ai.gateway.lovable.dev";
/** Marks a single, staff- or purchase-triggered access email that must reach the member even in SAFE_MODE. */
export const SAFE_MODE_EMAIL_HEADER = "x-mm-access-email";
const LOVABLE_CONNECTORS = "connector-gateway.lovable.dev";
/**
 * Marks a plain public read (GET/HEAD, no credentials) of a page or image, e.g. importing a
 * product from its shop link. It can't message anyone or move money, so SAFE_MODE lets it through.
 */
export const SAFE_MODE_PUBLIC_READ_HEADER = "x-mm-public-read";

const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

const SAFE_BASE_ALLOW = [
  "api.cloudflare.com",
  "videodelivery.net",
  "cloudflarestream.com",
  "demo.vivapayments.com",
  "demo-api.vivapayments.com",
  "demo-accounts.vivapayments.com",
  "sandbox-api.paddle.com",
  "api.firecrawl.dev",
  "r.jina.ai",
  // AI providers: they never message students or move money.
  "api.openai.com",
  "generativelanguage.googleapis.com",
  // fal.ai (Kling video edit, voice changer) and its file CDN.
  "fal.run",
  "fal.media",
  // Meta Conversions API: only conversion events to our own pixel.
  "graph.facebook.com",
  // fal.ai account API: read-only balance check for the daily AI spend alert.
  "api.fal.ai",
  // IntegraX SMS do workshop: só envia com SMS_DISPATCH_ENABLED=1 (ou o teste pedido no painel).
  "sms.aresfun.com",
  // Cloudflare TURN: só cria credenciais temporárias para a voz do escritório.
  "rtc.live.cloudflare.com",
];

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

function hostOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).host;
  } catch {
    return undefined;
  }
}

function matchesHost(host: string, entry: string): boolean {
  return host === entry || host.endsWith(`.${entry}`);
}

function safeAllowList(): string[] {
  const extra = (env("SAFE_MODE_ALLOW_HOSTS") ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  const dynamic = [
    hostOf(env("SUPABASE_URL")),
    hostOf(env("VITE_SUPABASE_URL")),
    hostOf(env("AI_GATEWAY_BASE_URL")),
    hostOf(env("LIVEKIT_URL")?.replace(/^wss?:/, "https:")),
    hostOf(env("LIVEKIT_EGRESS_S3_ENDPOINT")),
    hostOf(env("PUBLIC_APP_URL")),
  ].filter((h): h is string => !!h);
  return [...SAFE_BASE_ALLOW, ...dynamic, ...extra];
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function authToken(headers: Headers): string {
  return (headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
}

type Rewritten = { url: string; headers: Headers };

function rewriteLovable(url: URL, headers: Headers): Rewritten | null {
  if (url.host === LOVABLE_AI) {
    const base = (env("AI_GATEWAY_BASE_URL") ?? "https://ai-gateway.vercel.sh/v1").replace(/\/+$/, "");
    const key = env("AI_GATEWAY_API_KEY");
    if (!key) throw new Error("AI_GATEWAY_API_KEY is not configured");
    const rest = url.pathname.replace(/^\/v1/, "");
    headers.delete("lovable-api-key");
    headers.delete("x-lovable-aig-sdk");
    headers.set("authorization", `Bearer ${key}`);
    return { url: `${base}${rest}${url.search}`, headers };
  }

  if (url.host === LOVABLE_CONNECTORS) {
    const [, connector, ...rest] = url.pathname.split("/");
    const path = `/${rest.join("/")}${url.search}`;
    const key = headers.get("x-connection-api-key") ?? "";
    headers.delete("x-connection-api-key");
    headers.delete("lovable-api-key");
    headers.set("authorization", `Bearer ${key}`);
    if (connector === "resend") return { url: `https://api.resend.com${path}`, headers };
    if (connector === "firecrawl") return { url: `https://api.firecrawl.dev${path}`, headers };
    if (connector === "paddle") {
      const sandbox = key.includes("_sdbx");
      return { url: `https://${sandbox ? "sandbox-api" : "api"}.paddle.com${path}`, headers };
    }
    throw new Error(`Lovable connector "${connector}" has no off-Lovable mapping`);
  }

  return null;
}

/** A GET of a stored file on any Supabase project (storage objects only). */
export function isSupabaseStorageRead(url: URL, method = "GET"): boolean {
  return (
    (method === "GET" || method === "HEAD") &&
    url.protocol === "https:" &&
    url.hostname.endsWith(".supabase.co") &&
    url.pathname.startsWith("/storage/v1/object/")
  );
}

function safeModeVerdict(url: URL, headers: Headers, method = "GET"): Response | null {
  const host = url.host;

  if (host === "api.resend.com") {
    if (headers.get(SAFE_MODE_EMAIL_HEADER) === "1") {
      headers.delete(SAFE_MODE_EMAIL_HEADER);
      return null;
    }
    console.warn("[safe-mode] email not sent:", url.pathname);
    return json(200, { id: `safe-mode-${crypto.randomUUID()}` });
  }
  if (PUSH_HOST_SUFFIXES.some((s) => matchesHost(host, s))) {
    // Sale/lead alerts for the commercial team's own devices are delivered.
    if (headers.get(STAFF_PUSH_HEADER) === "1") return null;
    console.warn("[safe-mode] web push not sent");
    return new Response(null, { status: 201 });
  }
  if (host === "api.stripe.com") {
    return authToken(headers).startsWith("sk_test_") ? null : json(503, { blocked: "stripe live key" });
  }
  if (host === "api.mollie.com") {
    return authToken(headers).startsWith("test_") ? null : json(503, { blocked: "mollie live key" });
  }
  if (safeAllowList().some((entry) => matchesHost(host, entry))) return null;
  if (
    headers.get(SAFE_MODE_PUBLIC_READ_HEADER) === "1" &&
    (method === "GET" || method === "HEAD") &&
    !headers.has("authorization") &&
    !headers.has("cookie")
  ) {
    headers.delete(SAFE_MODE_PUBLIC_READ_HEADER);
    return null;
  }
  // Reading a stored file from another Supabase project (e.g. product photos uploaded
  // before the move) is a plain download: it can't message anyone or move money.
  if (isSupabaseStorageRead(url, method)) return null;

  console.warn("[safe-mode] blocked outbound request to", host);
  return json(503, { blocked: host });
}

type AiProvider = "fal" | "openai" | "gemini";

/** Which AI provider a request goes to (for out-of-balance alerts), or null. */
export function aiProviderFor(url: URL): AiProvider | null {
  if (url.host === LOVABLE_AI) return url.pathname.startsWith("/v1/videos") ? "gemini" : "openai";
  if (matchesHost(url.host, "fal.run")) return "fal";
  if (url.host === "api.openai.com") return "openai";
  if (url.host === "generativelanguage.googleapis.com") return "gemini";
  return null;
}

/** Emails the team when an AI provider says it has no balance or refuses the key. Never delays the caller. */
function watchAiResponse(provider: AiProvider | null, res: Response): Response {
  if (!provider || ![400, 401, 402, 403, 429].includes(res.status)) return res;
  const status = res.status;
  void res
    .clone()
    .text()
    .then(async (body) => {
      const { classifyAiFailure, reportAiProblem } = await import("./ai-budget.server");
      const problem = classifyAiFailure(provider, status, body);
      if (problem) {
        console.warn(`[ai-alert] ${provider} ${problem} (${status})`);
        reportAiProblem(provider, problem, status);
      }
    })
    .catch(() => undefined);
  return res;
}

/** When Gemini covers for OpenAI the caller sees no error, so the team alerts are raised here. */
const chatWatch = {
  onSwitch: (res: Response) => void watchAiResponse("openai", res),
  onGeminiError: (res: Response) => void watchAiResponse("gemini", res),
};

let installed = false;

export function installOutboundShim(): void {
  if (installed || env("OFF_LOVABLE") !== "1") return;
  installed = true;
  const safeMode = env("SAFE_MODE") === "1";
  const original = globalThis.fetch.bind(globalThis);

  const routed = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    let url = new URL(request.url);
    let headers = new Headers(request.headers);

    // AI straight from OpenAI/Gemini instead of a gateway (AI_PROVIDER=openai, or no gateway key).
    if (url.host === LOVABLE_AI && directAiEnabled()) return handleDirectAi(original, request, url, chatWatch);

    if (url.host === "api.openai.com" && url.pathname === "/v1/chat/completions" && request.method === "POST" && chatFallbackEnabled()) {
      const text = await request.text();
      const send = () => original(request.url, { method: "POST", headers, body: text, signal: request.signal });
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(text);
      } catch {
        return send();
      }
      return chatWithGeminiFallback(original, body, request.signal, send, chatWatch);
    }

    const rewritten = rewriteLovable(url, headers);
    if (rewritten) {
      url = new URL(rewritten.url);
      headers = rewritten.headers;
    }

    if (safeMode) {
      const verdict = safeModeVerdict(url, headers, request.method);
      if (verdict) return verdict;
    }

    headers.delete(SAFE_MODE_EMAIL_HEADER);
    if (headers.has(STAFF_PUSH_HEADER)) {
      headers.delete(STAFF_PUSH_HEADER);
      const pushBody = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
      return original(url.toString(), { method: request.method, headers, body: pushBody, redirect: request.redirect, signal: request.signal });
    }
    if (headers.has(SAFE_MODE_PUBLIC_READ_HEADER)) {
      headers.delete(SAFE_MODE_PUBLIC_READ_HEADER);
      return original(url.toString(), { method: request.method, headers, redirect: request.redirect, signal: request.signal });
    }
    if (!rewritten) return original(request);
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
    return original(url.toString(), {
      method: request.method,
      headers,
      body,
      redirect: request.redirect,
      signal: request.signal,
    });
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    let provider: AiProvider | null = null;
    try {
      provider = aiProviderFor(new URL(input instanceof Request ? input.url : String(input)));
    } catch {
      provider = null;
    }
    return watchAiResponse(provider, await routed(input, init));
  }) as typeof fetch;

  console.info(`[outbound-shim] active (safe mode ${safeMode ? "on" : "off"})`);
}
