/**
 * sale-notify-tick — envia vendas MMpay pagas à NovaWebinar (GlobalStream).
 * Só mexe no consumidor "globalstream" da fila, por isso funciona mesmo com
 * QUEUE_DISABLED=1 sem tocar nas cobranças/recuperações antigas.
 *
 * Auth: CRON_SECRET (Authorization: Bearer ou x-cron-secret).
 *   GET  (Vercel Cron)     → envia todos os pendentes da NovaWebinar. O Vercel Cron
 *                            chama sempre com GET; antes o GET só listava e nada saía.
 *   GET|POST ?list=1       → lista as vendas pendentes (valor, produto, 1.º nome), não envia nada.
 *   POST ?only=id1,id2     → envia só esses jobs da fila.
 *   POST (sem "only")      → envia todos os pendentes da NovaWebinar.
 */
import { createFileRoute } from "@tanstack/react-router";

// Por agora só a NovaWebinar (o CRM ainda não tem chave no site novo).
const SALE_CONSUMERS = ["globalstream"] as const;

async function list(): Promise<Response> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { loadMmpaySale } = await import("@/lib/queue/handlers/mmpay-sale.server");
  const { data: jobs } = await supabaseAdmin
    .from("job_queue")
    .select("id, created_at, payload, attempts")
    .eq("consumer", "globalstream")
    .eq("status", "pending")
    .order("created_at")
    .limit(50);
  const out = [];
  for (const j of (jobs ?? []) as { id: string; created_at: string; attempts: number; payload: Record<string, unknown> }[]) {
    const sale = await loadMmpaySale(j.payload).catch(() => null);
    out.push({
      job: j.id, created_at: j.created_at, attempts: j.attempts,
      amount: sale?.amount ?? null, currency: sale?.currency ?? null,
      product: sale?.product ?? null, first_name: (sale?.name ?? "").split(" ")[0] || null,
    });
  }
  return Response.json({ pending: out });
}

async function run(request: Request): Promise<Response> {
  const { verifyCronRequest } = await import("@/lib/cron-auth.server");
  const denied = verifyCronRequest(request);
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    if (url.searchParams.get("list") === "1") return await list();
    const only = url.searchParams.get("only");
    const jobIds = only ? only.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    const { drainQueue } = await import("@/lib/queue/worker.server");
    const result = await drainQueue(25, { consumers: SALE_CONSUMERS, jobIds });
    if (result.processed || result.failed) console.log("[sale-notify-tick] novawebinar", JSON.stringify(result));
    return Response.json(result);
  } catch (e) {
    console.error("[sale-notify-tick]", e instanceof Error ? e.message : "error");
    return new Response("error", { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/hooks/sale-notify-tick")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
