import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isCommercial, totalsByOrigin } from "./commercial-scope-rules";
import type { SalesDetail } from "./commercial-sales.server";

type AllSales = Awaited<ReturnType<typeof import("./commercial-month.server").loadAllSales>>;

/**
 * O banner, a pílula do topo e os cartões pedem as mesmas vendas quase ao mesmo tempo (e a cada minuto):
 * guarda o resultado 20 s no servidor e partilha o pedido que já está a correr, para não repetir as consultas.
 */
const SALES_TTL_MS = 20_000;
const salesCache = new Map<string, { at: number; rows: Promise<AllSales> }>();
async function cachedSales(from: string, to: string, detail: SalesDetail): Promise<AllSales> {
  const key = `${detail}|${from}|${to}`;
  const now = Date.now();
  const hit = salesCache.get(key);
  if (hit && now - hit.at < SALES_TTL_MS) return hit.rows;
  for (const [k, v] of salesCache) if (now - v.at >= SALES_TTL_MS) salesCache.delete(k);
  const { loadAllSales } = await import("./commercial-month.server");
  const rows = loadAllSales(from, to, detail);
  salesCache.set(key, { at: now, rows });
  rows.catch(() => salesCache.delete(key));
  return rows;
}
const sum = (rows: { cents: number }[]) => rows.reduce((t, r) => t + r.cents, 0);

/**
 * Painel /webinar (pedido do victor, 10/12/2026): no topo o total de TODAS as vendas pagas, e por baixo
 * o detalhe em duas partes: Comercial (mesmas regras do /comercial) e vendas diretas (links MMpay diretos,
 * lives, Stripe externo, suporte). Só o super admin.
 * Victor, 01/01/2027: o bruto é o valor total de cada venda, no mês da venda (997 € em 3 vezes conta 997 €);
 * o líquido é o que entrou no período. As prestações seguintes só somam no líquido.
 */
export const webinarSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: range }) => {
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context);
    const { bucketByDay, previousRange } = await import("./dashboard-rules");
    const prev = previousRange(range);
    // Período anterior: só para comparar totais. Período atual: sem SDR nem contactos de recuperação (não aparecem aqui).
    const [cur, before] = await Promise.all([cachedSales(range.fromIso, range.toIso, "names"), cachedSales(prev.fromIso, prev.toIso, "totals")]);
    const sales = cur.rows.filter(r => r.kind !== "charge");
    const t = totalsByOrigin(cur.rows);
    const renewalCents = sum(cur.renewals);
    const paidInstallments = cur.net.filter(e => e.installment);
    return {
      days: bucketByDay(cur.gross, range.fromIso, range.toIso),
      totalCents: sum(cur.gross), sales: sales.length,
      /** Ticket médio: só o valor das vendas, sem cobranças de assinaturas sem fim. */
      ticketCents: sales.length ? Math.round(sales.reduce((n, r) => n + r.grossCents, 0) / sales.length) : null,
      cashCents: sum(cur.net), installments: { count: paidInstallments.length, cents: sum(paidInstallments) },
      previous: { totalCents: sum(before.gross), sales: before.rows.filter(r => r.kind !== "charge").length },
      commercial: { grossCents: t.commercialCents + renewalCents, sales: t.commercialCount, closer: t.closer, manual: t.manual },
      direct: { cents: t.outsideCents, sales: t.outsideCount, direta: t.direta, suporte: t.suporte },
      /** Cobranças de assinaturas sem fim definido, as únicas que somam também no bruto. */
      renewals: { commercialCents: renewalCents, directCents: t.prestacao.cents },
      products: [...sales.reduce((m, r) => { const k = r.product ?? "Fecho à mão"; const g = m.get(k) ?? { count: 0, cents: 0 }; g.count += 1; g.cents += r.grossCents; m.set(k, g); return m; }, new Map<string, { count: number; cents: number }>())]
        .map(([name, g]) => ({ name, ...g })).sort((x, y) => y.cents - x.cents).slice(0, 6),
      // Todas as vendas do período, com o valor total e o que já entrou; uma prestação leva o valor pago (a página mostra as 300 mais recentes, mas a pesquisa corre sobre todas).
      list: [...cur.rows].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5000)
        .map(r => ({ id: r.id, kind: r.kind, at: r.at, cents: r.kind === "charge" ? r.cents : r.grossCents, grossCents: r.grossCents, receivedCents: r.receivedCents, origin: r.origin, commercial: isCommercial(r.origin), buyer: r.buyer, email: r.email, phone: r.phone ?? null, product: r.product, plan: r.plan ? true : null })),
    };
  });

/**
 * Só o faturamento e o número de vendas do mês, para o banner e a pílula do /webinar (15/12/2026):
 * antes pediam o painel completo (com o mês anterior e a lista), o que atrasava os números da Visão geral.
 */
export const webinarMonthTotals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: range }) => {
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context);
    const all = await cachedSales(range.fromIso, range.toIso, "totals");
    return { totalCents: sum(all.gross), cashCents: sum(all.net), sales: all.rows.filter(r => r.kind !== "charge").length };
  });

/**
 * Registar no /webinar uma venda paga por transferência (Victor, 02/01/2027: Prazeres da Graça, 297 € em 2 vezes).
 * O "Registar venda" do Comercial põe sempre a venda no Comercial; esta fica só no Webinar. Não cria pagamento MMpay,
 * não mexe em leads, não dá acesso e não envia nada. As prestações seguintes marcam-se como pagas em MMpay.
 */
export const registerWebinarSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    name: z.string().trim().min(3, "Escreve o nome do cliente.").max(120),
    email: z.string().trim().toLowerCase().email("Email inválido.").max(200),
    phone: z.string().trim().min(6, "Telefone inválido.").max(30).regex(/^[+\d][\d\s().-]+$/, "Telefone inválido.").nullable(),
    product: z.string().trim().min(2, "Escreve o produto.").max(120),
    amountCents: z.number().int().min(100, "Valor inválido.").max(10_000_000),
    saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    cycles: z.number().int().min(1).max(36),
  }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context, "Sem permissão para registar vendas.");
    const { installmentPlan, saleDateIso, WEBINAR_SALE_PREFIX } = await import("./register-sale-rules");
    const soldAt = saleDateIso(data.saleDate);
    if (!soldAt) throw new Error("A data da venda tem de ser entre 2024 e hoje.");
    const plan = installmentPlan(data.amountCents, data.cycles);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const since = new Date(Date.now() - 60 * 86400_000).toISOString();
    const email = data.email.replace(/[%_*\\]/g, "\\$&");
    const [subs, paid] = await Promise.all([
      db.from("mmpay_subscriptions").select("id").like("viva_initial_order_code", `${WEBINAR_SALE_PREFIX}%`).ilike("customer_email", email).eq("amount_cents", plan.perCents).gte("created_at", since).limit(1),
      db.from("mmpay_payments").select("id").eq("status", "paid").ilike("email", email).in("amount_cents", [plan.perCents, data.amountCents]).gte("created_at", since).limit(1),
    ]);
    if (subs.error || paid.error) throw new Error("Não foi possível confirmar se a venda já existe. Tenta outra vez.");
    if (subs.data?.length) throw new Error("Esta venda já foi registada com este email e este valor.");
    if (paid.data?.length) throw new Error("Este cliente já tem um pagamento MMpay deste valor. Não registei, para a venda não contar duas vezes.");
    const { createManualSubscription } = await import("@/lib/billing/mmpay-subscriptions.server");
    const { id } = await createManualSubscription({
      name: data.name, email: data.email, phone: data.phone, productTitle: data.product, amountCents: plan.perCents, interval: "month",
      totalCycles: data.cycles, paidCycles: 1, startedAt: new Date(soldAt), code: `${WEBINAR_SALE_PREFIX}${crypto.randomUUID()}`,
    });
    salesCache.clear();
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "webinar.register_sale", entity_type: "mmpay_subscription", entity_id: id, after: { product: data.product, amount_cents: plan.perCents, total_cents: plan.totalCents, cycles: data.cycles, sale_date: data.saleDate } } as never).then(() => null, () => null);
    return { ok: true };
  });
