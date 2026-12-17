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

/**
 * Reenvio único das vendas pagas dos últimos 30 dias para o hook novo da NovaWebinar
 * (pedido do victor, 17/12/2026). Põe na fila um job por venda que ainda não tenha
 * um job deste reenvio (os pendentes também ficam marcados); corre em cada tick mas só acrescenta o
 * que falta, por isso não duplica. A NovaWebinar recebe o id da venda como
 * Idempotency-Key.
 */
const BACKFILL_TAG = "novawebinar-2026-12-17";
const BACKFILL_SINCE = "2026-11-17T00:00:00Z";
// Jobs criados depois disto já vão para o hook novo: contam como enviados.
const BACKFILL_CUTOFF = "2026-12-17T09:45:00Z";

async function enqueueBackfill(): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Os jobs pendentes (vendas que ficaram por enviar) ficam marcados com a etiqueta,
  // para contarem como "já na fila" e não serem postos outra vez depois de enviados.
  const { data: pending } = await supabaseAdmin
    .from("job_queue")
    .select("id, payload")
    .eq("consumer", "globalstream")
    .eq("status", "pending")
    .limit(2000);
  for (const j of (pending ?? []) as { id: string; payload: Record<string, unknown> }[]) {
    if (j.payload?.backfill === BACKFILL_TAG) continue;
    await supabaseAdmin
      .from("job_queue")
      .update({ payload: { ...(j.payload ?? {}), backfill: BACKFILL_TAG } as never })
      .eq("id", j.id)
      .eq("status", "pending");
  }
  const { data: existing } = await supabaseAdmin
    .from("job_queue")
    .select("payload")
    .eq("consumer", "globalstream")
    .or(`payload->>backfill.eq.${BACKFILL_TAG},created_at.gte.${BACKFILL_CUTOFF}`)
    .limit(5000);
  const seen = new Set(
    ((existing ?? []) as { payload: Record<string, unknown> }[]).map((j) => String(j.payload?.paymentId ?? "")),
  );
  const rows: { paymentId: string; source: "payment" | "charge" }[] = [];
  const { data: payments } = await supabaseAdmin
    .from("mmpay_payments").select("id").eq("status", "paid").gte("paid_at", BACKFILL_SINCE).limit(2000);
  for (const p of (payments ?? []) as { id: string }[]) if (!seen.has(p.id)) rows.push({ paymentId: p.id, source: "payment" });
  const { data: charges } = await supabaseAdmin
    .from("mmpay_subscription_charges").select("id").eq("status", "paid").gt("cycle_number", 1).gte("finished_at", BACKFILL_SINCE).limit(2000);
  for (const c of (charges ?? []) as { id: string }[]) if (!seen.has(c.id)) rows.push({ paymentId: c.id, source: "charge" });
  if (!rows.length) return 0;
  const { error } = await supabaseAdmin.from("job_queue").insert(
    rows.map((r) => ({
      consumer: "globalstream",
      job_type: "MmpaySaleApproved",
      max_attempts: 6,
      payload: { paymentId: r.paymentId, source: r.source, backfill: BACKFILL_TAG } as never,
    })),
  );
  if (error) throw new Error(`backfill enqueue failed: ${error.message}`);
  console.log("[sale-notify-tick] reenvio 30 dias: na fila", rows.length);
  return rows.length;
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
    if (!jobIds) await enqueueBackfill();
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
