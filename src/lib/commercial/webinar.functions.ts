import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isCommercial, totalsByOrigin } from "./commercial-scope-rules";
import type { SaleRow, SalesDetail } from "./commercial-sales.server";

/**
 * O banner, a pílula do topo e os cartões pedem as mesmas vendas quase ao mesmo tempo (e a cada minuto):
 * guarda o resultado 20 s no servidor e partilha o pedido que já está a correr, para não repetir as consultas.
 */
const SALES_TTL_MS = 20_000;
const salesCache = new Map<string, { at: number; rows: Promise<SaleRow[]> }>();
async function cachedSales(from: string, to: string, detail: SalesDetail): Promise<SaleRow[]> {
  const key = `${detail}|${from}|${to}`;
  const now = Date.now();
  const hit = salesCache.get(key);
  if (hit && now - hit.at < SALES_TTL_MS) return hit.rows;
  for (const [k, v] of salesCache) if (now - v.at >= SALES_TTL_MS) salesCache.delete(k);
  const { loadSales } = await import("./commercial-sales.server");
  const rows = loadSales(from, to, { detail });
  salesCache.set(key, { at: now, rows });
  rows.catch(() => salesCache.delete(key));
  return rows;
}

/**
 * Painel /webinar (pedido do victor, 10/12/2026): no topo o total de TODAS as vendas pagas, e por baixo
 * o detalhe em duas partes: Comercial (mesmas regras do /comercial: valor contratado e cash collect) e
 * vendas diretas (links MMpay diretos, lives, Stripe externo, suporte e prestações). Só o super admin.
 */
export const webinarSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: range }) => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context);
    const { bucketByDay, previousRange } = await import("./dashboard-rules");
    const prev = previousRange(range);
    // Período anterior: só para comparar totais. Período atual: sem SDR nem contactos de recuperação (não aparecem aqui).
    const [cur, before] = await Promise.all([cachedSales(range.fromIso, range.toIso, "names"), cachedSales(prev.fromIso, prev.toIso, "totals")]);
    // Valor de cada venda: no Comercial o contratado (como no /comercial); nas diretas o pago.
    const value = (r: (typeof cur)[number]) => (isCommercial(r.origin) ? r.grossCents ?? r.cents : r.cents);
    const t = totalsByOrigin(cur);
    const tp = totalsByOrigin(before);
    return {
      days: bucketByDay(cur.map(r => ({ at: r.at, cents: value(r) })), range.fromIso, range.toIso),
      totalCents: t.commercialCents + t.outsideCents, sales: t.commercialCount + t.outsideCount,
      cashCents: t.cashCents + t.outsideCents,
      previous: { totalCents: tp.commercialCents + tp.outsideCents, sales: tp.commercialCount + tp.outsideCount },
      commercial: { grossCents: t.commercialCents, cashCents: t.cashCents, sales: t.commercialCount, closer: t.closer, manual: t.manual },
      direct: { cents: t.outsideCents, sales: t.outsideCount, direta: t.direta, suporte: t.suporte, prestacao: t.prestacao },
      products: [...cur.reduce((m, r) => { const k = r.product ?? "Fecho à mão"; const g = m.get(k) ?? { count: 0, cents: 0 }; g.count += 1; g.cents += value(r); m.set(k, g); return m; }, new Map<string, { count: number; cents: number }>())]
        .map(([name, g]) => ({ name, ...g })).sort((x, y) => y.cents - x.cents).slice(0, 6),
      // Todas as vendas do período (a página mostra as 300 mais recentes, mas a pesquisa corre sobre todas).
      list: [...cur].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5000)
        .map(r => ({ id: r.id, kind: r.kind, at: r.at, cents: value(r), origin: r.origin, commercial: isCommercial(r.origin), buyer: r.buyer, email: r.email, phone: r.phone ?? null, product: r.product })),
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
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context);
    const t = totalsByOrigin(await cachedSales(range.fromIso, range.toIso, "totals"));
    return { totalCents: t.commercialCents + t.outsideCents, sales: t.commercialCount + t.outsideCount };
  });
