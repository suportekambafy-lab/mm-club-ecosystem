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
