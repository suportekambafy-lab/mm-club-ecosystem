import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Call = { url: string; headers: Headers };

async function load(envs: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(envs)) vi.stubEnv(k, v);
  const calls: Call[] = [];
  const fake = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    calls.push({ url: req.url, headers: new Headers(req.headers) });
    return new Response("{}", { status: 200 });
  });
  globalThis.fetch = fake as unknown as typeof fetch;
  const mod = await import("./outbound-shim.server");
  mod.installOutboundShim();
  return calls;
}

const realFetch = globalThis.fetch;

describe("outbound shim", () => {
  beforeEach(() => vi.unstubAllEnvs());
  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.unstubAllEnvs();
  });

  it("does nothing unless OFF_LOVABLE=1", async () => {
    const calls = await load({ OFF_LOVABLE: "" });
    await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", { method: "POST" });
    expect(calls[0].url).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
  });

  it("rewrites the AI gateway with the new key", async () => {
    const calls = await load({ OFF_LOVABLE: "1", AI_GATEWAY_API_KEY: "k1", AI_GATEWAY_BASE_URL: "https://ai.example.com/v1" });
    await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer lovable", "Lovable-API-Key": "lovable" },
      body: "{}",
    });
    expect(calls[0].url).toBe("https://ai.example.com/v1/chat/completions");
    expect(calls[0].headers.get("authorization")).toBe("Bearer k1");
    expect(calls[0].headers.get("lovable-api-key")).toBeNull();
  });

  it("rewrites Resend and Paddle connectors to the providers", async () => {
    const calls = await load({ OFF_LOVABLE: "1" });
    await fetch("https://connector-gateway.lovable.dev/resend/emails", {
      method: "POST",
      headers: { Authorization: "Bearer lovable", "X-Connection-Api-Key": "re_123" },
      body: "{}",
    });
    await fetch("https://connector-gateway.lovable.dev/paddle/transactions/1", {
      headers: { "X-Connection-Api-Key": "pdl_sdbx_apikey_1" },
    });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect(calls[0].headers.get("authorization")).toBe("Bearer re_123");
    expect(calls[0].headers.get("x-connection-api-key")).toBeNull();
    expect(calls[1].url).toBe("https://sandbox-api.paddle.com/transactions/1");
  });

  it("in safe mode swallows emails and blocks unknown hosts and live keys", async () => {
    const calls = await load({ OFF_LOVABLE: "1", SAFE_MODE: "1", SUPABASE_URL: "https://abc.supabase.co" });
    const email = await fetch("https://connector-gateway.lovable.dev/resend/emails", {
      method: "POST",
      headers: { "X-Connection-Api-Key": "re_123" },
      body: "{}",
    });
    expect(email.status).toBe(200);
    expect((await fetch("https://project--x.lovable.app/api/public/hooks/billing-tick")).status).toBe(503);
    expect((await fetch("https://www.vivapayments.com/api/orders")).status).toBe(503);
    expect(
      (await fetch("https://api.stripe.com/v1/charges", { headers: { Authorization: "Bearer sk_live_1" } })).status,
    ).toBe(503);
    await fetch("https://api.stripe.com/v1/charges", { headers: { Authorization: "Bearer sk_test_1" } });
    await fetch("https://abc.supabase.co/rest/v1/profiles");
    expect(calls.map((c) => new URL(c.url).host)).toEqual(["api.stripe.com", "abc.supabase.co"]);
  });
});

describe("direct AI providers", () => {
  beforeEach(() => vi.unstubAllEnvs());
  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.unstubAllEnvs();
  });

  async function loadWithBodies(envs: Record<string, string>, reply: (url: string) => Response = () => new Response("{}")) {
    vi.resetModules();
    for (const [k, v] of Object.entries(envs)) vi.stubEnv(k, v);
    const calls: { url: string; headers: Headers; body: string }[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      const type = req.headers.get("content-type") ?? "";
      const body = type.includes("multipart") ? String((await req.formData()).get("model")) : await req.text();
      calls.push({ url: req.url, headers: new Headers(req.headers), body });
      return reply(req.url);
    }) as unknown as typeof fetch;
    const mod = await import("./outbound-shim.server");
    mod.installOutboundShim();
    return calls;
  }

  const base = { OFF_LOVABLE: "1", SAFE_MODE: "1", OPENAI_API_KEY: "sk-test", AI_GATEWAY_API_KEY: "" };

  it("sends chat to OpenAI with a mapped model", async () => {
    const calls = await loadWithBodies(base);
    await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer lovable", "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-3.6-flash", messages: [] }),
    });
    expect(calls[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[0].headers.get("authorization")).toBe("Bearer sk-test");
    expect(JSON.parse(calls[0].body).model).toBe("gpt-4.1-mini");
  });

  it("keeps OpenAI models and rewrites multipart transcription", async () => {
    const calls = await loadWithBodies(base);
    await fetch("https://ai.gateway.lovable.dev/v1/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai/text-embedding-3-small", input: "x" }),
    });
    const form = new FormData();
    form.append("model", "openai/gpt-4o-mini-transcribe");
    form.append("file", new Blob(["a"]), "a.mp3");
    await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", { method: "POST", body: form });
    expect(JSON.parse(calls[0].body).model).toBe("text-embedding-3-small");
    expect(calls[1].url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect(calls[1].body).toBe("gpt-4o-mini-transcribe");
  });

  it("turns a Gemini-style image request into an OpenAI image generation", async () => {
    const calls = await loadWithBodies(base);
    await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3.1-flash-image",
        messages: [{ role: "user", content: [{ type: "text", text: "a cover" }] }],
        modalities: ["image", "text"],
      }),
    });
    expect(calls[0].url).toBe("https://api.openai.com/v1/images/generations");
    expect(JSON.parse(calls[0].body)).toEqual({ model: "gpt-image-2", prompt: "a cover", n: 1 });
  });

  it("runs video jobs on Gemini Omni through the Interactions API", async () => {
    const done = {
      id: "v1_abc",
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: Buffer.from("mp4").toString("base64") }] }],
    };
    const calls = await loadWithBodies({ ...base, GEMINI_API_KEY: "g-test" }, (url) =>
      url.endsWith("/interactions") ? new Response(JSON.stringify({ id: "v1_abc", status: "in_progress" })) : new Response(JSON.stringify(done)),
    );
    const start = await fetch("https://ai.gateway.lovable.dev/v1/videos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/veo-3.1-fast", prompt: "p", seconds: "6", size: "720x1280" }),
    });
    const { id } = (await start.json()) as { id: string };
    const status = await fetch(`https://ai.gateway.lovable.dev/v1/videos/${id}`);
    const content = await fetch(`https://ai.gateway.lovable.dev/v1/videos/${id}/content`);
    expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(calls[0].headers.get("x-goog-api-key")).toBe("g-test");
    const sent = JSON.parse(calls[0].body);
    expect(sent.model).toBe("gemini-omni-1.2-flash");
    expect(sent.background).toBe(true);
    expect(sent.input).toContain("6 second video in 9:16");
    expect(sent.response_format).toEqual({ type: "video", aspect_ratio: "9:16", duration: "6s" });
    expect(calls[1].url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions/v1_abc");
    expect(((await status.json()) as { status: string }).status).toBe("completed");
    expect(await content.text()).toBe("mp4");
  });

  it("continues a Gemini video with previous_interaction_id and returns the last video", async () => {
    const done = {
      id: "v1_ext",
      status: "completed",
      steps: [
        { type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: Buffer.from("old").toString("base64") }] },
        { type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: Buffer.from("full").toString("base64") }] },
      ],
    };
    const calls = await loadWithBodies({ ...base, GEMINI_API_KEY: "g-test" }, (url) =>
      url.endsWith("/interactions") ? new Response(JSON.stringify({ id: "v1_ext", status: "in_progress" })) : new Response(JSON.stringify(done)),
    );
    await fetch("https://ai.gateway.lovable.dev/v1/videos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "close", seconds: "10", size: "720x1280", extend_from: "v1_first" }),
    });
    const sent = JSON.parse(calls[0].body);
    expect(sent.previous_interaction_id).toBe("v1_first");
    expect(sent.input).toContain("Continue this exact video seamlessly for 10 more seconds");
    expect(sent.response_format).toBeUndefined();
    const content = await fetch("https://ai.gateway.lovable.dev/v1/videos/v1_ext/content");
    expect(await content.text()).toBe("full");
  });

  it("in safe mode delivers only access emails marked by send-email", async () => {
    const calls = await load({ OFF_LOVABLE: "1", SAFE_MODE: "1" });
    await fetch("https://connector-gateway.lovable.dev/resend/emails", {
      method: "POST",
      headers: { "X-Connection-Api-Key": "re_123", "x-mm-access-email": "1" },
      body: "{}",
    });
    await fetch("https://connector-gateway.lovable.dev/resend/emails", {
      method: "POST",
      headers: { "X-Connection-Api-Key": "re_123" },
      body: "{}",
    });
    expect(calls.map((c) => c.url)).toEqual(["https://api.resend.com/emails"]);
    expect(calls[0].headers.get("x-mm-access-email")).toBeNull();
    expect(calls[0].headers.get("authorization")).toBe("Bearer re_123");
  });
});
