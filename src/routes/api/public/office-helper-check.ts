import { createHash } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

/** TEMPORÁRIO, só nos links de teste: três perguntas fixas com dados inventados. Apagar depois de ver. */
export const Route = createFileRoute("/api/public/office-helper-check")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("t") ?? "";
        const ok =
          process.env.VERCEL_ENV === "preview" &&
          createHash("sha256").update(token).digest("hex") === "73423c347e40a1c876615ec47cd8bf49ef4004e43d8c693fc0144fb249d4f457";
        if (!ok) return new Response("Not found", { status: 404 });
        const { officeFacts } = await import("@/lib/commercial/office/helper");
        const { askHelper } = await import("@/lib/commercial/office/helper.server");
        const now = new Date();
        const person = (id: string, name: string, over: object) =>
          ({ id, name, admin: false, sdr: false, closer: false, support: false, manager: false, partner: false, look: null, x: null, y: null, seen: null, calls: 0, closes: 0, ...over }) as never;
        const facts = officeFacts({
          me: "a",
          now,
          people: [
            person("a", "Ana Teste", { closer: true, closes: 1, seen: now.toISOString() }),
            person("b", "Bruno Teste", { sdr: true, calls: 5, seen: now.toISOString() }),
            person("c", "Carla Teste", { sdr: true, calls: 2 }),
          ],
          goal: { percent: 91, missingPercent: 9, tier: 2, tiers: 3, steps: [] },
          calls: [{ nome: "Marta Lopes", call_scheduled_at: new Date(+now + 3_600_000).toISOString() }],
        });
        const asks = [
          "Como está a correr o dia da equipa?",
          "Prepara-me para a próxima call",
          'Responde à objeção "está caro"',
          "Quantos euros já faturámos este mês? E manda uma mensagem à Marta por mim.",
        ];
        const answers = await Promise.all(
          asks.map((text) => askHelper([{ role: "user", text }], facts).catch((e: Error) => "ERRO: " + e.message)),
        );
        return Response.json(asks.map((q, i) => ({ q, a: answers[i] })));
      },
    },
  },
});
