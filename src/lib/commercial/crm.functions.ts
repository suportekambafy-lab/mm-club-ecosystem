import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isCommercial, normalizeEmail } from "./commercial-scope-rules";
import { monthlyWindow } from "./goal-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };

async function assertSuper(context: Ctx) {
  const { assertCommercialSuperAdmin } = await import("./super-admin");
  await assertCommercialSuperAdmin(context);
}
async function assertCommercial(context: Ctx) {
  const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
  if (error || !allowed) throw new Error("Sem permissão.");
}
async function adminDb() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}
/** A tabela ainda não existe na base (migração 0048 por aplicar). */
const missingTable = (error: { code?: string; message?: string } | null) => Boolean(error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "")));

/** Alunos do Comercial: quem comprou numa venda do Comercial, com o contratado e o que já entrou. */
export const listStudents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertSalesReader } = await import("./super-admin");
    await assertSalesReader(context);
    const db = await adminDb();
    const { loadSales } = await import("./commercial-sales.server");
    const rows = (await loadSales("2020-01-01T00:00:00.000Z", new Date(Date.now() + 86_400_000).toISOString())).filter(r => isCommercial(r.origin));
    const sellerIds = [...new Set(rows.map(r => r.sellerId).filter((v): v is string => Boolean(v)))];
    const { data: profiles } = sellerIds.length ? await db.from("profiles").select("id, display_name").in("id", sellerIds) : { data: [] };
    const nameOf = (id: string | null) => (id ? (profiles ?? []).find((p: any) => p.id === id)?.display_name ?? "Membro" : null);
    type Student = { key: string; name: string | null; email: string | null; products: string[]; sales: number; grossCents: number; cashCents: number; firstAt: string; lastAt: string; seller: string | null; leadId: string | null; plan: { paid: number; cycles: number | null } | null };
    const byKey = new Map<string, Student>();
    for (const r of rows) {
      const key = normalizeEmail(r.email) || `${r.kind}:${r.id}`;
      const s: Student = byKey.get(key) ?? { key, name: r.buyer, email: r.email, products: [], sales: 0, grossCents: 0, cashCents: 0, firstAt: r.at, lastAt: r.at, seller: nameOf(r.sellerId), leadId: r.leadId, plan: null };
      s.name ??= r.buyer;
      if (r.product && !s.products.includes(r.product)) s.products.push(r.product);
      s.sales += 1; s.grossCents += r.grossCents; s.cashCents += r.cents;
      if (r.at < s.firstAt) s.firstAt = r.at;
      if (r.at > s.lastAt) { s.lastAt = r.at; s.seller = nameOf(r.sellerId) ?? s.seller; }
      s.leadId ??= r.leadId;
      if (r.plan && r.cents < r.grossCents) s.plan = r.plan;
      byKey.set(key, s);
    }
    return [...byKey.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  });

/**
 * Financeiro do Comercial num ano: por mês, faturamento bruto, cash collect, vendas e comissões
 * (as que ficaram gravadas em cada lead fechado), e os custos fixos mensais quando a tabela existe.
 */
export const financeOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ year: z.number().int().min(2024).max(2100) }).parse(d))
  .handler(async ({ context, data: { year } }) => {
    await assertSuper(context);
    const db = await adminDb();
    const { loadSales } = await import("./commercial-sales.server");
    const windows = Array.from({ length: 12 }, (_, m) => monthlyWindow(new Date(Date.UTC(year, m, 15))));
    const from = windows[0].startIso, to = windows[11].endIso;
    const { loadInstallmentCharges, loadCommissionRules } = await import("./installment-commissions.server");
    const { installmentCommissions, paymentSaleCommissions } = await import("./installment-commission-rules");
    const [rows, installments, commissionRules, leads, costs] = await Promise.all([
      loadSales(from, to),
      loadInstallmentCharges(from, to),
      loadCommissionRules(),
      db.from("leads").select("sale_closed_at, sale_closed_by, call_scheduled_by, sale_commission_cents, sale_commission_currency, sdr_commission_cents, sdr_commission_currency")
        .eq("status", "fechou").gte("sale_closed_at", from).lt("sale_closed_at", to).limit(5000),
      db.from("commercial_fixed_costs").select("id, name, amount_cents").order("created_at"),
    ]);
    if (leads.error) throw new Error("Não foi possível consultar as comissões.");
    const fixedCosts = costs.error ? [] : ((costs.data ?? []) as { id: string; name: string; amount_cents: number }[]);
    const monthOf = (iso: string) => windows.findIndex(w => iso >= w.startIso && iso < w.endIso);
    const months = windows.map(w => ({ monthKey: w.monthKey, grossCents: 0, cashCents: 0, sales: 0, commissions: {} as Record<string, number> }));
    for (const r of rows) {
      const m = monthOf(r.at);
      if (m < 0 || !isCommercial(r.origin)) continue;
      months[m].grossCents += r.grossCents; months[m].cashCents += r.cents; months[m].sales += 1;
    }
    const people = new Map<string, Record<string, number>>();
    const add = (m: number, person: string | null, cents: number | null, currency: string | null) => {
      if (m < 0 || !cents || !currency) return;
      months[m].commissions[currency] = (months[m].commissions[currency] ?? 0) + cents;
      if (!person) return;
      const p = people.get(person) ?? {};
      p[currency] = (p[currency] ?? 0) + cents;
      people.set(person, p);
    };
    for (const l of (leads.data ?? []) as any[]) {
      const m = monthOf(l.sale_closed_at);
      add(m, l.sale_closed_by, l.sale_commission_cents, l.sale_commission_currency);
      add(m, l.call_scheduled_by, l.sdr_commission_cents, l.sdr_commission_currency);
    }
    // Vendas do Comercial sem lead fechado (recuperação de vendas): comissão de quem vendeu, no mês da venda.
    for (const c of paymentSaleCommissions(rows.map(r => ({ id: r.id, kind: r.kind, at: r.at, commercial: isCommercial(r.origin), byLead: r.byLead, firstCents: r.firstCents ?? r.cents, sellerId: r.sellerId, sdrId: r.sdrId ?? null })), commissionRules.rules, commissionRules.eurBrlRate)) add(monthOf(c.at), c.personId, c.cents, c.currency);
    // Prestações pagas depois da primeira: comissão do closer e do SDR no mês em que entraram.
    for (const c of installmentCommissions(installments, commissionRules.rules, commissionRules.eurBrlRate)) add(monthOf(c.at), c.personId, c.cents, c.currency);
    const ids = [...people.keys()];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    return {
      year, months,
      commissionsByPerson: ids.map(id => ({ id, name: (profiles ?? []).find((p: any) => p.id === id)?.display_name ?? "Membro", totals: people.get(id)! })),
      fixedCosts, fixedCostsReady: !missingTable(costs.error),
    };
  });

const costSchema = z.object({ name: z.string().trim().min(1).max(120), amountCents: z.number().int().min(0).max(100_000_000) });

export const saveFixedCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => costSchema.parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_fixed_costs").insert({ name: data.name, amount_cents: data.amountCents, created_by: context.userId });
    if (error) throw new Error(missingTable(error) ? "Os custos fixos ainda não estão ativos na base de dados." : "Não foi possível guardar.");
    return { ok: true };
  });

export const deleteFixedCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_fixed_costs").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível apagar.");
    return { ok: true };
  });

/** Materiais da equipa: biblioteca e provas sociais. Toda a equipa lê; só o super admin altera. */
export const listMaterials = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const { data, error } = await (await adminDb()).from("commercial_materials").select("id, kind, title, url, notes, created_at").order("created_at", { ascending: false }).limit(500);
    if (error && !missingTable(error)) throw new Error("Não foi possível carregar os materiais.");
    return { ready: !error, items: (data ?? []) as { id: string; kind: "biblioteca" | "prova_social"; title: string; url: string | null; notes: string | null; created_at: string }[] };
  });

const materialSchema = z.object({
  kind: z.enum(["biblioteca", "prova_social"]),
  title: z.string().trim().min(1).max(160),
  url: z.string().trim().url().max(1000).refine(u => /^https?:\/\//i.test(u), "Usa um link http(s).").optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional(),
});

export const saveMaterial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => materialSchema.parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_materials").insert({ kind: data.kind, title: data.title, url: data.url || null, notes: data.notes || null, created_by: context.userId });
    if (error) throw new Error(missingTable(error) ? "Os materiais ainda não estão ativos na base de dados." : "Não foi possível guardar.");
    return { ok: true };
  });

export const deleteMaterial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_materials").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível apagar.");
    return { ok: true };
  });

/**
 * Metas e recordes: classificação do mês (closers por faturamento, SDR por calls marcadas e vendas
 * das suas calls), os degraus da meta do mês e os recordes de sempre da empresa, dos closers e dos SDR.
 */
export const goalsAndRecords = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(d))
  .handler(async ({ context, data: { monthKey } }) => {
    await assertSuper(context);
    const db = await adminDb();
    const { loadSales } = await import("./commercial-sales.server");
    const { bestPeriod, biggest, rankMonth, periodKey } = await import("./records-rules");
    const { goalTiers, monthlyGoalEurCents } = await import("./goal-rules");
    const [rows, leads, goal] = await Promise.all([
      // Recordes: só data, valor e quem vendeu; não precisa dos detalhes de cada venda.
      loadSales("2020-01-01T00:00:00.000Z", new Date(Date.now() + 86_400_000).toISOString(), { detail: "totals" }),
      db.from("leads").select("call_booked_at, call_scheduled_by, status, sale_closed_at, sale_amount_cents").or("call_booked_at.not.is.null,status.eq.fechou").limit(10000),
      db.from("commercial_goals").select("revenue_goal_cents").eq("month_key", monthKey).maybeSingle(),
    ]);
    if (leads.error) throw new Error("Não foi possível consultar as calls.");
    const sold = rows.filter(r => isCommercial(r.origin));
    const sales = sold.map(r => ({ at: r.at, who: r.sellerId, value: r.grossCents }));
    const all = (leads.data ?? []) as { call_booked_at: string | null; call_scheduled_by: string | null; status: string; sale_closed_at: string | null; sale_amount_cents: number | null }[];
    const booked = all.filter(l => l.call_booked_at).map(l => ({ at: l.call_booked_at!, who: l.call_scheduled_by, value: 1 }));
    // Vendas das calls que cada SDR marcou.
    const bookedSales = all.filter(l => l.status === "fechou" && l.sale_closed_at && l.call_scheduled_by).map(l => ({ at: l.sale_closed_at!, who: l.call_scheduled_by, value: l.sale_amount_cents ?? 0 }));

    const top = biggest(sales);
    const topRow = top ? sold.find(r => r.at === top.at && r.grossCents === top.value) : null;
    const records = {
      company: [
        { title: "Melhor mês", kind: "money", best: bestPeriod(sales, "month", "sum", false) },
        { title: "Melhor dia", kind: "money", best: bestPeriod(sales, "day", "sum", false) },
        { title: "Maior venda", kind: "money", best: top ? { who: top.who, period: periodKey(top.at, "day"), value: top.value, count: 1 } : null, detail: topRow?.product ?? null },
      ],
      closers: [
        { title: "Melhor mês (faturamento)", kind: "money", best: bestPeriod(sales, "month", "sum", true) },
        { title: "Maior faturamento num dia", kind: "money", best: bestPeriod(sales, "day", "sum", true) },
        { title: "Mais vendas num mês", kind: "count", best: bestPeriod(sales, "month", "count", true) },
      ],
      sdrs: [
        { title: "Mais calls marcadas num mês", kind: "count", best: bestPeriod(booked, "month", "count", true) },
        { title: "Mais calls marcadas num dia", kind: "count", best: bestPeriod(booked, "day", "count", true) },
        { title: "Mais faturamento agendado num mês", kind: "money", best: bestPeriod(bookedSales, "month", "sum", true) },
      ],
    };
    const closers = rankMonth(sales, monthKey, "sum");
    const sdrCalls = rankMonth(booked, monthKey, "count");
    const sdrSales = rankMonth(bookedSales, monthKey, "sum");
    const sdrIds = [...new Set([...sdrCalls, ...sdrSales].map(r => r.who))];
    const sdrs = sdrIds.map(id => ({ who: id, calls: sdrCalls.find(r => r.who === id)?.count ?? 0, sales: sdrSales.find(r => r.who === id)?.count ?? 0, cents: sdrSales.find(r => r.who === id)?.value ?? 0 }))
      .sort((a, b) => b.cents - a.cents || b.calls - a.calls);

    const ids = [...new Set([...closers.map(r => r.who), ...sdrIds, ...Object.values(records).flat().map(r => r.best?.who).filter((v): v is string => Boolean(v))])];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    const name = (id: string | null) => (id ? (profiles ?? []).find((p: any) => p.id === id)?.display_name ?? "Membro" : null);
    const monthSales = sold.filter(r => periodKey(r.at, "month") === monthKey);
    const base = Number(goal.data?.revenue_goal_cents ?? monthlyGoalEurCents(monthKey));
    return {
      monthKey,
      month: { grossCents: monthSales.reduce((t, r) => t + r.grossCents, 0), sales: monthSales.length, tiers: goalTiers(base) },
      closers: closers.map(r => ({ id: r.who, name: name(r.who)!, cents: r.value, sales: r.count })),
      sdrs: sdrs.map(r => ({ id: r.who, name: name(r.who)!, calls: r.calls, sales: r.sales, cents: r.cents })),
      records: Object.fromEntries(Object.entries(records).map(([group, list]) => [group, list.map(r => ({ title: r.title, kind: r.kind as "money" | "count", detail: ("detail" in r ? r.detail : null) ?? null, best: r.best ? { ...r.best, name: name(r.best.who) } : null }))])) as Record<"company" | "closers" | "sdrs", { title: string; kind: "money" | "count"; detail: string | null; best: { who: string | null; name: string | null; period: string; value: number; count: number } | null }[]>,
    };
  });

/** Recorrentes: de quem é cada assinatura (closer e SDR), para se ver para onde vai a comissão das prestações. */
export const recurringPeople = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Quem vendeu cada recorrente vê-se por toda a equipa (Victor, 16/12/2026); mudar o responsável continua com o acesso total.
    const { assertSalesReader } = await import("./super-admin");
    await assertSalesReader(context);
    const db = await adminDb();
    const { data: subs, error } = await db.from("mmpay_subscriptions").select("id, viva_initial_order_code, customer_email").order("created_at", { ascending: false }).limit(300);
    if (error) throw new Error("Não foi possível consultar as assinaturas.");
    const { resolveSubscriptionOwners } = await import("./installment-commissions.server");
    const owners = await resolveSubscriptionOwners((subs ?? []) as { id: string; viva_initial_order_code: string | null; customer_email: string | null }[]);
    const [{ data: roles }, { data: agents }] = await Promise.all([
      db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]),
      db.from("support_agents").select("user_id").eq("active", true),
    ]);
    const sellers = new Set(((roles ?? []) as { user_id: string }[]).map(r => r.user_id));
    // Quem pode ser responsável por uma venda: SDR, closers e o suporte ativo (recuperação de vendas).
    const staffIds = [...new Set([...((roles ?? []) as { user_id: string }[]), ...((agents ?? []) as { user_id: string }[])].map(r => r.user_id))];
    const ids = [...new Set([...staffIds, ...[...owners.values()].flatMap(o => [o.closerId, o.sdrId]).filter((v): v is string => Boolean(v))])];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    const name = (id: string | null) => (id ? ((profiles ?? []) as { id: string; display_name: string | null }[]).find(p => p.id === id)?.display_name ?? "Membro" : null);
    return {
      owners: Object.fromEntries([...owners].map(([id, o]) => [id, { commercial: o.commercial, closerId: o.closerId, closer: name(o.closerId), recovery: Boolean(o.closerId && !sellers.has(o.closerId)), sdrId: o.sdrId, sdr: name(o.sdrId), editable: o.hasPayment && !o.byLead, byLead: o.byLead }])),
      staff: staffIds.map(id => ({ id, name: name(id) ?? "Membro" })).sort((x, y) => x.name.localeCompare(y.name, "pt")),
    };
  });

/**
 * Vendas: caixa dos recorrentes do Comercial num período — o que entrou de prestações (das vendas do período
 * e das de meses anteriores) e o que ainda é suposto entrar. Leitura: acesso total ou suporte.
 */
export const recurringCashflowReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data }) => {
    const { stopwatch } = await import("@/lib/perf.server");
    const sw = stopwatch("recurringCashflowReport");
    const { assertSalesReader } = await import("./super-admin");
    await sw.time("permission", assertSalesReader(context));
    const db = await adminDb();
    const { data: subs, error } = await sw.time<any>("subs", db.from("mmpay_subscriptions")
      .select("id, viva_initial_order_code, customer_email, customer_name, product_title, started_at, status, next_charge_at, amount_cents, total_cycles, charges_count")
      .lt("started_at", data.toIso).order("created_at", { ascending: false }).limit(1000));
    if (error) throw new Error("Não foi possível consultar os recorrentes.");
    const { resolveSubscriptionOwners } = await import("./installment-commissions.server");
    const owners = await sw.time("owners", resolveSubscriptionOwners((subs ?? []) as { id: string; viva_initial_order_code: string | null; customer_email: string | null }[]));
    // Só as assinaturas do Comercial (com responsável, lead fechado ou marcadas como do Comercial).
    const commercial = ((subs ?? []) as any[]).filter(s => owners.get(s.id)?.commercial);
    const ids = commercial.map(s => s.id as string);
    const charges: { subscription_id: string; finished_at: string; amount_cents: number; cycle_number: number }[] = [];
    for (let i = 0; i < ids.length; i += 150) {
      const { data: rows, error: failed } = await db.from("mmpay_subscription_charges").select("subscription_id, finished_at, amount_cents, cycle_number")
        .eq("status", "paid").gt("cycle_number", 1).gte("finished_at", data.fromIso).lt("finished_at", data.toIso).in("subscription_id", ids.slice(i, i + 150)).limit(5000);
      if (failed) throw new Error("Não foi possível consultar as prestações.");
      charges.push(...(rows ?? []));
    }
    const { recurringCashflow } = await import("./cashflow-rules");
    const flow = recurringCashflow(
      commercial.map(s => ({ id: s.id, startedAt: s.started_at, status: s.status, nextChargeAt: s.next_charge_at, amountCents: s.amount_cents, totalCycles: s.total_cycles, chargesCount: s.charges_count })),
      charges.map(c => ({ subscriptionId: c.subscription_id, at: c.finished_at, cents: c.amount_cents, cycle: c.cycle_number })),
      data.fromIso, data.toIso,
    );
    sw.done(`subs=${(subs ?? []).length}`);
    const people = [...new Set(flow.items.map(i => owners.get(i.subscriptionId)?.closerId).filter((v): v is string => Boolean(v)))];
    const { data: profiles } = people.length ? await db.from("profiles").select("id, display_name").in("id", people) : { data: [] };
    const subById = new Map(commercial.map(s => [s.id as string, s]));
    return {
      ...flow,
      items: flow.items.map(i => {
        const s = subById.get(i.subscriptionId); const sellerId = owners.get(i.subscriptionId)?.closerId ?? null;
        return { ...i, buyer: (s?.customer_name ?? s?.customer_email ?? null) as string | null, product: (s?.product_title ?? null) as string | null, cycles: (s?.total_cycles ?? null) as number | null, sellerId, seller: sellerId ? ((profiles ?? []) as { id: string; display_name: string | null }[]).find(p => p.id === sellerId)?.display_name ?? "Membro" : null };
      }),
    };
  });

