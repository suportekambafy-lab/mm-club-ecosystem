/**
 * sale-notify-tick — envia as vendas MMpay pagas à NovaWebinar (GlobalStream)
 * e ao CRM. Só esvazia esses dois consumidores da fila, por isso funciona
 * mesmo com QUEUE_DISABLED=1 sem tocar nas cobranças/recuperações antigas.
 *
 * Chamado pelo Vercel Cron (GET com Authorization: Bearer CRON_SECRET) ou
 * por pg_cron (POST com x-cron-secret).
 */
import { createFileRoute } from "@tanstack/react-router";

// Por agora só a NovaWebinar (o CRM ainda não tem chave no site novo).
const SALE_CONSUMERS = ["globalstream"] as const;

async function run(request: Request): Promise<Response> {
  const { verifyCronRequest } = await import("@/lib/cron-auth.server");
  const denied = verifyCronRequest(request);
  if (denied) return denied;
  try {
    const { drainQueue, requeueStaleJobs } = await import("@/lib/queue/worker.server");
    if (process.env.QUEUE_DISABLED !== "1") await requeueStaleJobs(10);
    const result = await drainQueue(25, { consumers: SALE_CONSUMERS });
    return Response.json(result);
  } catch (e) {
    console.error("[sale-notify-tick]", e instanceof Error ? e.message : "error");
    return new Response("error", { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/hooks/sale-notify-tick")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
