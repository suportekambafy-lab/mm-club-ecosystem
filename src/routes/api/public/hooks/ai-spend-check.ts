/**
 * ai-spend-check — verificação diária dos gastos de IA (Vercel Cron).
 * Avisa por email quando o saldo do fal.ai está baixo e quando o MM Studio passa 80 %
 * do limite mensal (AI_MONTHLY_BUDGET_EUR). Não envia nada a alunos.
 *
 * Auth: CRON_SECRET (Authorization: Bearer ou x-cron-secret).
 */
import { createFileRoute } from "@tanstack/react-router";

async function run(request: Request): Promise<Response> {
  const { verifyCronRequest } = await import("@/lib/cron-auth.server");
  const denied = verifyCronRequest(request);
  if (denied) return denied;
  try {
    const { dailyAiCheck } = await import("@/lib/ai-budget.server");
    return Response.json(await dailyAiCheck());
  } catch (e) {
    console.error("[ai-spend-check]", e instanceof Error ? e.message : "error");
    return new Response("error", { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/hooks/ai-spend-check")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
