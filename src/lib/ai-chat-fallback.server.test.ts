import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateText, streamText } from "ai";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("./ai-budget.server", async () => ({
  classifyAiFailure: (_p: string, _s: number, b: string) => (/insufficient_quota|depleted/.test(b) ? "no_balance" : null),
  reportAiProblem: () => undefined,
}));

/** Team alerts raised by the shim, read from its "[ai-alert] provider problem" log lines. */
const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
const reported = () =>
  warn.mock.calls.map((c) => /^\[ai-alert\] (\w+ \w+)/.exec(String(c[0]))?.[1]).filter((x): x is string => !!x).sort();

const realFetch = globalThis.fetch;
const NO_CREDIT = () => Response.json({ error: { code: "insufficient_quota", message: "no credits" } }, { status: 429 });
const ANSWER = () =>
  Response.json({
    id: "g", created: 1, model: "gemini",
    choices: [{ index: 0, message: { role: "assistant", content: "Olá do Gemini" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });

type Seen = { url: string; auth: string | null; body: any };
async function setup(openai: () => Response, gemini: () => Response) {
  vi.resetModules();
  warn.mockClear();
  for (const [k, v] of Object.entries({ OFF_LOVABLE: "1", SAFE_MODE: "1", OPENAI_API_KEY: "oa", GEMINI_API_KEY: "gm" })) vi.stubEnv(k, v);
  const seen: Seen[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const r = new Request(input, init);
    seen.push({ url: r.url, auth: r.headers.get("authorization"), body: JSON.parse((await r.text()) || "{}") });
    return r.url.includes("api.openai.com") ? openai() : gemini();
  }) as typeof fetch;
  (await import("./outbound-shim.server")).installOutboundShim();
  const { createMMOpenAIProvider } = await import("./mm-inteligence-openai.server");
  const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
  return { seen, mm: createMMOpenAIProvider("oa")("gpt-4.1"), gateway: createLovableAiGatewayProvider("x")("google/gemini-2.5-flash") };
}

describe("chat fallback to Gemini", () => {
  beforeEach(() => vi.unstubAllEnvs());
  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.unstubAllEnvs();
  });

  it("MM Inteligence answers through Gemini when OpenAI has no balance, and the team is alerted", async () => {
    const { seen, mm } = await setup(NO_CREDIT, ANSWER);
    const r = await generateText({ model: mm, prompt: "Olá", maxRetries: 0 });
    expect(r.text).toBe("Olá do Gemini");
    expect(seen.map((s) => new URL(s.url).host)).toEqual(["api.openai.com", "generativelanguage.googleapis.com"]);
    expect(seen[1].auth).toBe("Bearer gm");
    expect(seen[1].body.model).toBe("gemini-3.8-flash");
    await vi.waitFor(() => expect(reported()).toEqual(["openai no_balance"]));
  });

  it("streams the Gemini answer", async () => {
    const sse = () =>
      new Response(
        `data: ${JSON.stringify({ id: "g", created: 1, model: "g", choices: [{ index: 0, delta: { role: "assistant", content: "Olá" } }] })}\n\n` +
          `data: ${JSON.stringify({ id: "g", created: 1, model: "g", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      );
    const { mm } = await setup(NO_CREDIT, sse);
    expect(await streamText({ model: mm, prompt: "Olá", maxRetries: 0 }).text).toBe("Olá");
  });

  it("covers the chats that use the gateway name (support)", async () => {
    const { seen, gateway } = await setup(NO_CREDIT, ANSWER);
    expect((await generateText({ model: gateway, prompt: "Olá", maxRetries: 0 })).text).toBe("Olá do Gemini");
    expect(seen).toHaveLength(2);
  });

  it("also covers a model that OpenAI retired", async () => {
    const { gateway } = await setup(() => Response.json({ error: { code: "model_not_found" } }, { status: 404 }), ANSWER);
    expect((await generateText({ model: gateway, prompt: "Olá", maxRetries: 0 })).text).toBe("Olá do Gemini");
  });

  it("does not touch Gemini when OpenAI answers or the request itself is invalid", async () => {
    const ok = await setup(ANSWER, NO_CREDIT);
    await generateText({ model: ok.mm, prompt: "Olá", maxRetries: 0 });
    expect(ok.seen).toHaveLength(1);
    const bad = await setup(() => Response.json({ error: { message: "bad" } }, { status: 400 }), ANSWER);
    await expect(generateText({ model: bad.mm, prompt: "Olá", maxRetries: 0 })).rejects.toThrow();
    expect(bad.seen).toHaveLength(1);
  });

  it("shows the OpenAI error when Gemini fails too", async () => {
    const { mm } = await setup(NO_CREDIT, () => new Response("depleted", { status: 429 }));
    await expect(generateText({ model: mm, prompt: "Olá", maxRetries: 0 })).rejects.toMatchObject({ statusCode: 429 });
    await vi.waitFor(() => expect(reported()).toEqual(["gemini no_balance", "openai no_balance"]));
  });
});
