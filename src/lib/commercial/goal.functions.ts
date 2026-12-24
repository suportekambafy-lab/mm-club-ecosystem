import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { summarizeByChannel, type ChannelPayment, type ManualLeadSale } from "./sales-channel-rules";
import { isCommercial, paidEntries, paidTotals, totalsByOrigin } from "./commercial-scope-rules";
import { bucketRevenue, dayWindow, goalTiers, monthlyGoalEurCents, monthlyWindow, previousMonthWindow, summarizeGoal } from "./goal-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };
/** Faturação da empresa (meta, faturamento, vendas por vendedor): só o super admin. */
async function assertSuper(context: Ctx) {
  const { assertCommercialSuperAdmin } = await import("./super-admin");
  await assertCommercialSuperAdmin(context);
}
async function assertCommercial(context: Ctx) {
  const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
  if (error || !allowed) throw new Error("Sem permissão.");
}

async function goalsFor(db: any, monthKey: string) {
  const { data } = await db.from("commercial_goals").select("revenue_goal_cents, sdr_daily_calls, closer_daily_closes").eq("month_key", monthKey).maybeSingle();
  return {
    revenueGoalCents: Number(data?.revenue_goal_cents ?? monthlyGoalEurCents(monthKey)),
    sdrDailyCalls: data?.sdr_daily_calls ?? 5,
    closerDailyCloses: data?.closer_daily_closes ?? 1,
  };
}

/**
 * Vendas do intervalo e o que entrou nele, para o faturamento pelo mês pago (Victor, 16/12/2026):
 * `rows` são as vendas (valor contratado, por origem); `entries` é o dinheiro do Comercial pela data em que
 * entrou: o primeiro pagamento de cada venda e cada prestação seguinte paga no intervalo, mesmo de vendas antigas.
 */
async function loadPaid(from: string, to: string) {
  const { loadSales } = await import("./commercial-sales.server");
  const { loadInstallmentCharges } = await import("./installment-commissions.server");
  const [sales, installments] = await Promise.all([loadSales(from, to, { detail: "totals" }), loadInstallmentCharges(from, to, { withSdr: false })]);
  // Uma prestação que conta para o Comercial não aparece outra vez em "fora do Comercial".
  const counted = new Set(installments.map(i => i.id));
  const rows = sales.filter(r => !(r.kind === "charge" && counted.has(r.id)));
  // Prestações de vendas de meses anteriores: somam também no bruto do mês em que foram pagas (Victor, 24/12/2026).
  const later = installments.filter(i => i.laterMonth).map(i => ({ at: i.at, cents: i.cents }));
  return { rows, later, entries: paidEntries(rows, installments) };
}

/**
 * Meta do mês e faturamento hoje / 7 dias / mês / mês anterior, só com vendas do Comercial
 * (leads fechados e pagamentos de closer). A meta conta o faturamento BRUTO (Victor, 17/12/2026: "na meta
 * tem que aparecer o bruto, não é o líquido"): `revenueCents` é o valor contratado das vendas do mês
 * (`contractCents`) mais as prestações pagas no mês de vendas de meses anteriores (Victor, 24/12/2026), o mesmo
 * número de "Faturamento bruto" em Vendas. `paidCents` é o que entrou no mês
 * (entradas das vendas do mês e prestações pagas no mês, `installmentsCents`), só para explicar por baixo.
 * `cashCents` é o que já entrou das vendas do mês.
 */
export const monthlyGoalProgress = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { stopwatch } = await import("@/lib/perf.server");
    const sw = stopwatch("monthlyGoalProgress");
    await sw.time("permission", assertSuper(context));
    const now = new Date();
    const window = monthlyWindow(now);
    const from = previousMonthWindow(now).startIso, to = window.endIso;
    const [{ rows, later, entries }, goals] = await Promise.all([sw.time("loadPaid", loadPaid(from, to)), sw.time("goals", goalsFor(context.supabase, window.monthKey))]);
    sw.done();

    const month = totalsByOrigin(rows.filter(r => r.at >= window.startIso && r.at < window.endIso));
    const paid = paidTotals(entries, window.startIso, window.endIso);
    const laterCents = later.reduce((t, i) => t + (i.at >= window.startIso && i.at < window.endIso ? i.cents : 0), 0);
    const revenueCents = month.commercialCents + laterCents;
    // "Faturamento hoje / 7 dias / este mês" acompanham a meta: valor contratado, na data da venda, e prestações de meses anteriores, no dia em que foram pagas.
    const periods = bucketRevenue([...rows.filter(r => isCommercial(r.origin)).map(r => ({ at: r.at, cents: r.grossCents })), ...later], now);
    const goalCents = goals.revenueGoalCents;
    return {
      ...window, goalCents, revenueCents, periods, ...summarizeGoal(revenueCents, goalCents),
      tiers: goalTiers(goalCents),
      sales: month.commercialCount,
      contractCents: month.commercialCents,
      paidCents: paid.paidCents,
      installmentsCents: paid.installmentsCents,
      installments: paid.installments,
      cashCents: month.cashCents,
      breakdown: { closerCents: month.closer.cents, manualCents: month.manual.cents },
      outside: { directCents: month.direta.cents, supportCents: month.suporte.cents, installmentsCents: month.prestacao.cents, totalCents: month.outsideCents },
    };
  });

/** Metas diárias da equipa: calls marcadas por SDR e fechos por closer hoje. */
export const dailyTeamGoals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const db = context.supabase;
    const now = new Date();
    const today = dayWindow(now);
    const [goals, roles, calls, closes] = await Promise.all([
      goalsFor(db, monthlyWindow(now).monthKey),
      db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]),
      db.from("leads").select("call_scheduled_by").gte("call_booked_at", today.startIso).lt("call_booked_at", today.endIso).limit(2000),
      db.from("leads").select("sale_closed_by").eq("status", "fechou").gte("sale_closed_at", today.startIso).lt("sale_closed_at", today.endIso).limit(2000),
    ]);
    const roleRows = (roles.data ?? []) as { user_id: string; role: string }[];
    const ids = [...new Set(roleRows.map(r => r.user_id))];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    const name = (id: string) => (profiles ?? []).find((p: any) => p.id === id)?.display_name ?? "Membro";
    const count = (rows: any[] | null, key: string, id: string) => (rows ?? []).filter(r => r[key] === id).length;
    const sdrs = roleRows.filter(r => r.role === "sdr").map(r => ({ id: r.user_id, name: name(r.user_id), done: count(calls.data, "call_scheduled_by", r.user_id) }));
    const closers = roleRows.filter(r => r.role === "closer").map(r => ({ id: r.user_id, name: name(r.user_id), done: count(closes.data, "sale_closed_by", r.user_id) }));
    const { hasFullAccessClaims } = await import("./super-admin");
    if (hasFullAccessClaims(context.claims)) return { goals, sdrs, closers };
    // Equipa: só a própria linha e sem a meta de faturação da empresa.
    const mine = <T extends { id: string }>(rows: T[]) => rows.filter(r => r.id === context.userId);
    return { goals: { ...goals, revenueGoalCents: 0 }, sdrs: mine(sdrs), closers: mine(closers) };
  });

export const goalsSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  revenueGoalCents: z.number().int().min(0).max(1_000_000_000),
  sdrDailyCalls: z.number().int().min(0).max(500),
  closerDailyCloses: z.number().int().min(0).max(500),
});

export const getCommercialGoals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ monthKey: z.string().regex(/^\d{4}-\d{2}$/) }).parse(i))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    return goalsFor(context.supabase, data.monthKey);
  });

/** Só administradores (Victor) definem as metas. */
export const saveCommercialGoals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => goalsSchema.parse(i))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await context.supabase.from("commercial_goals").upsert({
      month_key: data.monthKey, revenue_goal_cents: data.revenueGoalCents,
      sdr_daily_calls: data.sdrDailyCalls, closer_daily_closes: data.closerDailyCloses,
      updated_by: context.userId, updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Não foi possível guardar as metas.");
    return { ok: true };
  });

/**
 * Faturamento do Comercial num intervalo escolhido, por origem, e o que ficou de fora.
 * `contractCents` é o valor contratado das vendas do intervalo; `totalCents` (bruto) junta-lhe as prestações pagas
 * nele de vendas de meses anteriores; `cashCents` é o que já entrou dessas vendas;
 * `paidCents` é o que entrou no intervalo (entradas das vendas e prestações pagas nele, `installmentsCents`).
 */
export const revenueInRange = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: { fromIso: from, toIso: to } }) => {
    await assertSuper(context);
    const { rows, later, entries } = await loadPaid(from, to);
    const t = totalsByOrigin(rows);
    return {
      ...paidTotals(entries, from, to),
      totalCents: t.commercialCents + later.reduce((sum, i) => sum + i.cents, 0), contractCents: t.commercialCents, cashCents: t.cashCents, sales: t.commercialCount,
      closerCents: t.closer.cents, manualCents: t.manual.cents,
      outside: { directCents: t.direta.cents, supportCents: t.suporte.cents, installmentsCents: t.prestacao.cents, totalCents: t.outsideCents },
    };
  });


/**
 * Vendas por canal num intervalo: diretas (link MMpay genérico), de closer
 * (link gerado no lead, ou lead fechado à mão sem pagamento ligado) e do suporte
 * (link enviado no chat de suporte, por um atendente ou pela IA). Cada venda conta uma vez.
 * As prestações seguintes de assinaturas ficam de fora (não são vendas novas).
 */
export const salesByChannel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: { fromIso: from, toIso: to } }) => {
    await assertSuper(context);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { loadSales } = await import("./commercial-sales.server");
    const rows = await loadSales(from, to, { detail: "totals" });
    const payments: ChannelPayment[] = rows.filter(r => r.kind === "mmpay").map(r => ({ amount_cents: isCommercial(r.origin) ? r.grossCents : r.cents, sale_channel: r.origin, seller_id: r.sellerId }));
    const manual: ManualLeadSale[] = rows.filter(r => r.kind === "lead").map(r => ({ sale_amount_cents: r.cents, sale_closed_by: r.sellerId }));
    const summary = summarizeByChannel(payments, manual);
    const ids = [...summary.sellers, ...summary.support.agents].map(s => s.id).filter((v): v is string => Boolean(v));
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] as { id: string; display_name: string | null }[] };
    const nameOf = (id: string | null, fallback: string) => id ? (profiles ?? []).find(p => p.id === id)?.display_name ?? "Membro" : fallback;
    const sellers = summary.sellers.map(s => ({ ...s, name: nameOf(s.id, "Sem vendedor") }));
    const support = { ...summary.support, agents: summary.support.agents.map(s => ({ ...s, name: nameOf(s.id, "Atendente") })) };
    return { ...summary, sellers, support };
  });

/**
 * Painel do CRM: faturamento por dia no intervalo e o total do intervalo anterior, para comparar.
 * Por omissão só vendas do Comercial; o Live View pede `scope: "all"` (todas as vendas pagas).
 */
export const revenueDaily = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime(), scope: z.enum(["comercial", "all"]).optional() }).parse(d))
  .handler(async ({ context, data: { scope, ...range } }) => {
    { const { assertWebinarAccess } = await import("./super-admin"); await assertWebinarAccess(context); } // também é o gráfico do Live View no /webinar
    const { bucketByDay, previousRange } = await import("./dashboard-rules");
    const { loadSales } = await import("./commercial-sales.server");
    const prev = previousRange(range);
    // Comercial: o que entrou no dia (entrada da venda na data da venda, prestação no dia em que foi paga).
    // Tudo: as mesmas vendas e valores do banner do /webinar (grossCents: contratado no Comercial, pago nas restantes).
    const load = (from: string, to: string) => scope === "all"
      ? loadSales(from, to, { detail: "totals" }).then(rows => rows.map(r => ({ at: r.at, cents: r.grossCents, installment: r.kind === "charge" })))
      : loadPaid(from, to).then(p => p.entries);
    const [cur, before] = await Promise.all([load(range.fromIso, range.toIso), load(prev.fromIso, prev.toIso)]);
    const sum = (rows: { cents: number }[]) => rows.reduce((t, r) => t + r.cents, 0);
    const sales = (rows: { installment: boolean }[]) => rows.filter(r => !r.installment).length;
    return {
      days: bucketByDay(cur, range.fromIso, range.toIso),
      totalCents: sum(cur), sales: sales(cur), installments: cur.length - sales(cur),
      previous: { totalCents: sum(before), sales: sales(before) },
    };
  });
