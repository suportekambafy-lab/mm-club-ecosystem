import { describe, expect, it, vi } from "vitest";
import { generateText } from "ai";
import { createMMOpenAIProvider, MM_CHAT_MODEL, MM_EMBEDDING_MODEL, MM_TRANSCRIPTION_MODEL } from "./mm-inteligence-openai.server";

describe("MM Inteligence direct OpenAI", () => {
  it("sends chat directly to OpenAI with the configured key and OpenAI model", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      requests.push({ url: String(url), ...(init ? { init } : {}) });
      return Response.json({
        id: "test", created: 1, model: "gpt-4.1",
        choices: [{ index: 0, message: { role: "assistant", content: "Olá" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    });
    try {
      const result = await generateText({ model: createMMOpenAIProvider("test-key")(MM_CHAT_MODEL), prompt: "Olá" });
      expect(result.text).toBe("Olá");
      const request = requests[0];
      if (!request) throw new Error("No provider request");
      expect(request.url).toBe("https://api.openai.com/v1/chat/completions");
      expect(new Headers(request.init?.headers).get("Authorization")).toBe("Bearer test-key");
      expect(JSON.parse(String(request.init?.body)).model).toBe("gpt-4.1");
      expect(new Headers(request.init?.headers).has("Lovable-API-Key")).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
  it("keeps retrieval and transcription on native OpenAI model IDs", () => {
    expect(MM_EMBEDDING_MODEL).toBe("text-embedding-3-small");
    expect(MM_TRANSCRIPTION_MODEL).toBe("gpt-4o-mini-transcribe");
  });
});