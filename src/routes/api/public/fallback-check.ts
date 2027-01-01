import { createFileRoute } from "@tanstack/react-router";
import { generateText, stepCountIs, streamText, tool } from "ai";
import { z } from "zod";

/** TEMPORARY, preview only: checks the Gemini backup with the real keys. Fixed prompts. */
export const Route = createFileRoute("/api/public/fallback-check")({
  server: {
    handlers: {
      GET: async () => {
        if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
        const { createMMOpenAIProvider, MM_CHAT_MODEL } = await import("@/lib/mm-inteligence-openai.server");
        const { createLovableAiGatewayProvider } = await import("@/lib/ai-gateway.server");
        const gateway = createLovableAiGatewayProvider("x");
        const run = async (fn: () => Promise<unknown>) => {
          const t = Date.now();
          try { return { ok: true, out: await fn(), ms: Date.now() - t }; }
          catch (e: any) { return { ok: false, status: e?.statusCode, error: String(e?.responseBody ?? e?.message).slice(0, 400), ms: Date.now() - t }; }
        };
        const [chat, tools, json, lite] = await Promise.all([
          run(async () => {
            const r = streamText({ model: createMMOpenAIProvider(process.env.OPENAI_API_KEY!)(MM_CHAT_MODEL), system: "És o MM Inteligence. Português de Portugal, trata por tu, respostas curtas.", prompt: "Como escolho o meu primeiro produto para vender online?", maxRetries: 0 });
            return { text: await r.text, model: (await r.response).modelId };
          }),
          run(async () => {
            const r = await generateText({ model: gateway("google/gemini-2.5-flash"), maxRetries: 0, stopWhen: stepCountIs(4), prompt: "Vê o estado da minha conta e diz-me em uma frase.",
              tools: { ver_estado_da_conta: tool({ description: "Estado da conta do membro", inputSchema: z.object({}), execute: async () => ({ ok: true, plano: "Anual", ativo: true }) }) } });
            return { text: r.text, steps: r.steps.length, model: r.response.modelId };
          }),
          run(async () => {
            const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "google/gemini-2.5-flash", temperature: 0.4, response_format: { type: "json_object" }, messages: [{ role: "user", content: 'Devolve JSON {"cor": string} com uma cor.' }] }) });
            const j: any = await res.json();
            return { status: res.status, model: j.model, content: j.choices?.[0]?.message?.content ?? j };
          }),
          run(async () => (await generateText({ model: gateway("google/gemini-2.5-flash-lite"), prompt: "Diz olá.", maxRetries: 0 })).response.modelId),
        ]);
        return Response.json({ chat, tools, json, lite });
      },
    },
  },
});
