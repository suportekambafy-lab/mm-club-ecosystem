/** Leituras do Financeiro do Comercial. Só para o servidor; quem chama confirma antes que é sócio. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SAFE_MODE_PUBLIC_READ_HEADER } from "@/lib/outbound-shim.server";
import { isCommercial } from "./commercial-scope-rules";
import { monthlyWindow } from "./goal-rules";
import type { CommissionRule } from "./commission-rules";
import { installmentCommissions, paymentSaleCommissions } from "./installment-commission-rules";
import {
  loadCommissionRules,
  loadInstallmentCharges,
  resolveSubscriptionOwners,
} from "./installment-commissions.server";
import {
  EDA_ID,
  commissionWith,
  lisbonDay,
  liveRule,
  overrideFor,
  ruleOn,
  totalCommissions,
  totalOn,
  type CommissionTerms,
} from "./commission-terms";
import { loadCommissionTerms, loadPaidAt, notReady } from "./commission-terms.server";
import { loadSales } from "./commercial-sales.server";
import { isSuperAdminClaims } from "./super-admin";
import {
  installmentsDue,
  lastDayOfMonth,
  managerScale,
  parseEcb,
  salaryFor,
  scaleBase,
  toEurCents,
  type FixedCost,
  type Rates,
  type Salary,
} from "./finance-rules";

import type { Payout, Receipt } from "./payout-rules";

const db = supabaseAdmin as any;
export { notReady };

/** O PostgREST devolve no máximo 1000 linhas: lê-se em páginas. */
async function allRows<T>(
  message: string,
  fetch: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await fetch(from, from + 499);
    if (error) throw new Error(message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 500) return out;
  }
}

/* ---------- cotação ---------- */
export type RateInfo = { rates: Rates; date: string | null; source: "BCE" | "Equipa" };
let rateCache: { at: number; value: RateInfo } | null = null;

/** Cotação do dia do BCE; se não responder, usa o câmbio definido em Equipa. */
export async function loadRates(): Promise<RateInfo> {
  if (rateCache && Date.now() - rateCache.at < 3_600_000) return rateCache.value;
  try {
    const res = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
      headers: { [SAFE_MODE_PUBLIC_READ_HEADER]: "1" },
      signal: AbortSignal.timeout(5000),
    });
    const parsed = res.ok ? parseEcb(await res.text()) : null;
    if (parsed) {
      const value: RateInfo = { ...parsed, source: "BCE" };
      rateCache = { at: Date.now(), value };
      return value;
    }
  } catch (e) {
    console.warn("[financeiro] cotação do BCE indisponível", e instanceof Error ? e.message : e);
  }
  if (rateCache) return rateCache.value;
  const { data } = await db
    .from("commercial_settings")
    .select("eur_brl_rate")
    .eq("id", 1)
    .maybeSingle();
  return { rates: { BRL: Number(data?.eur_brl_rate ?? 6), USD: 0 }, date: null, source: "Equipa" };
}

/* ---------- equipa ---------- */
export type FinancePerson = {
  id: string;
  name: string;
  role: string;
  manager: boolean;
  founder: boolean;
};

/** Equipa atual mais quem tenha movimentos no mês. Marca os sócios, que não recebem por aqui. */
export async function loadPeople(extraIds: string[]): Promise<FinancePerson[]> {
  const [{ data: roles, error }, { data: agents }, { data: staff }] = await Promise.all([
    db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]),
    db.from("support_agents").select("user_id").eq("active", true),
    db.from("user_roles").select("user_id").in("role", ["admin", "moderator"]),
  ]);
  if (error) throw new Error("Não foi possível carregar a equipa.");
  // Admins e moderadores têm linha automática no suporte: não são atendentes.
  const skip = new Set(((staff ?? []) as { user_id: string }[]).map((r) => r.user_id));
  const roleOf = new Map<string, string[]>();
  for (const r of (roles ?? []) as { user_id: string; role: string }[])
    roleOf.set(r.user_id, [...(roleOf.get(r.user_id) ?? []), r.role === "sdr" ? "SDR" : "Closer"]);
  for (const a of (agents ?? []) as { user_id: string }[])
    if (!skip.has(a.user_id))
      roleOf.set(a.user_id, [...(roleOf.get(a.user_id) ?? []), "Atendente"]);
  const ids = [...new Set([...roleOf.keys(), ...extraIds])];
  if (!ids.length) return [];
  const [{ data: profiles }, accounts] = await Promise.all([
    db.from("profiles").select("id, display_name").in("id", ids),
    Promise.all(
      ids
        .filter((id) => id !== EDA_ID)
        .map(async (id) => {
          const { data, error: failed } = await db.auth.admin.getUserById(id);
          // Sem saber quem é a conta não se decide quem é sócio: é preferível falhar a mostrar contas erradas.
          if (failed && failed.status !== 404)
            throw new Error("Não foi possível ler as contas da equipa.");
          return [id, data?.user ?? null] as const;
        }),
    ),
  ]);
  const account = new Map(accounts);
  return ids.map((id) => {
    // A empresa parceira trata-se como sócio: só aparece por causa da comissão sobre o total.
    if (id === EDA_ID)
      return { id, founder: true, manager: false, name: "EDA", role: "Empresa parceira" };
    const user = account.get(id) as
      | { email?: string; app_metadata?: Record<string, unknown> }
      | null
      | undefined;
    const meta = user?.app_metadata ?? {};
    const titled = meta.commercial_manager === true;
    const partner = titled && meta.commercial_partner === true;
    const founder = partner || isSuperAdminClaims({ email: user?.email });
    const manager = titled && !founder;
    const own = roleOf.get(id) ?? [];
    return {
      id,
      founder,
      manager,
      name:
        ((profiles ?? []) as { id: string; display_name: string | null }[]).find((p) => p.id === id)
          ?.display_name ??
        user?.email ??
        "Membro",
      role: founder
        ? "Sócio"
        : manager
          ? "Gestor comercial"
          : own.length
            ? own.join(" · ")
            : "Fora da equipa",
    };
  });
}

/* ---------- tabelas do Financeiro ---------- */
export async function loadCosts(): Promise<{ ready: boolean; costs: FixedCost[] }> {
  const { data, error } = await db
    .from("commercial_fixed_costs")
    .select(
      "id, name, amount_cents, currency, period, category, billing_day, payment_method, starts_on, ended_on",
    )
    .order("name")
    .limit(1000);
  if (!error) return { ready: true, costs: data ?? [] };
  if (!notReady(error)) throw new Error("Não foi possível carregar os custos fixos.");
  // Antes da migração 0055 os custos só têm nome e valor: mostram-se na mesma, sem se poder mexer.
  const old = await db
    .from("commercial_fixed_costs")
    .select("id, name, amount_cents")
    .order("name")
    .limit(1000);
  if (old.error && !notReady(old.error))
    throw new Error("Não foi possível carregar os custos fixos.");
  return {
    ready: false,
    costs: ((old.data ?? []) as { id: string; name: string; amount_cents: number }[]).map((c) => ({
      ...c,
      currency: "EUR",
      period: "mes" as const,
      category: "Outros",
      billing_day: null,
      payment_method: null,
      starts_on: null,
      ended_on: null,
    })),
  };
}

export type Bonus = {
  id: string;
  user_id: string;
  month_key: string;
  amount_cents: number;
  note: string | null;
};
export type TeamPayment = {
  user_id: string;
  total_cents: number;
  eur_brl_rate: number;
  breakdown: PayParts;
  paid_at: string;
};
export async function loadTeamTables(
  monthKey: string,
): Promise<{ ready: boolean; salaries: Salary[]; bonuses: Bonus[]; payments: TeamPayment[] }> {
  const [s, b, p] = await Promise.all([
    db
      .from("commercial_team_salaries")
      .select("id, user_id, amount_cents, currency, starts_on, ends_on, note")
      .order("starts_on", { ascending: false })
      .limit(1000),
    db
      .from("commercial_team_bonuses")
      .select("id, user_id, month_key, amount_cents, note")
      .eq("month_key", monthKey)
      .order("created_at")
      .limit(1000),
    db
      .from("commercial_team_payments")
      .select("user_id, total_cents, eur_brl_rate, breakdown, paid_at")
      .eq("month_key", monthKey)
      .limit(1000),
  ]);
  const failed = [s, b, p].find((r) => r.error)?.error ?? null;
  if (failed && !notReady(failed))
    throw new Error("Não foi possível carregar os fixos e os pagamentos da equipa.");
  if (failed) return { ready: false, salaries: [], bonuses: [], payments: [] };
  return {
    ready: true,
    salaries: s.data ?? [],
    bonuses: b.data ?? [],
    payments: (p.data ?? []).map((x: TeamPayment) => ({
      ...x,
      eur_brl_rate: Number(x.eur_brl_rate),
    })),
  };
}

/* ---------- comissões ---------- */
export type CommissionEntry = {
  key: string;
  personId: string;
  /** "total": comissão sobre tudo o que é pago no Comercial. */
  role: "closer" | "sdr" | "total";
  at: string;
  label: string;
  detail: string;
  cents: number;
  currency: string;
  /** Sobre que valor da venda se calcula, em euros. */
  baseCents: number;
  percentBp: number | null;
  /** Mês da venda e mês em que se paga (diferentes quando a venda foi passada para outro mês). */
  sourceMonth: string;
  payMonth: string;
  adjusted: boolean;
};
type RawEntry = Omit<
  CommissionEntry,
  "cents" | "currency" | "percentBp" | "sourceMonth" | "payMonth" | "adjusted"
> & {
  recorded: { cents: number | null; currency: string | null };
  /** Dia que decide a taxa, quando não é o dia em que a comissão conta (prestações). */
  rateAt?: string;
  /** Dia em que o cliente pagou, quando não é o dia em que a comissão conta. */
  paidAt?: string | null;
};

/** Vendas, prestações e cada comissão de um mês. Mesmas regras das comissões que a equipa vê. */
async function loadMonthMoney(monthKey: string, terms: CommissionTerms) {
  const { startIso: from, endIso: to } = monthlyWindow(new Date(`${monthKey}-15T12:00:00Z`));
  const [rows, charges, { rules, eurBrlRate }, leads] = await Promise.all([
    loadSales(from, to),
    loadInstallmentCharges(from, to),
    loadCommissionRules(),
    allRows<any>("Não foi possível consultar as comissões.", (a, b) =>
      db
        .from("leads")
        .select(
          "id, nome, sale_amount_cents, sale_closed_at, sale_closed_by, sale_payment_id, call_scheduled_by, sale_commission_cents, sale_commission_currency, sdr_commission_cents, sdr_commission_currency",
        )
        .eq("status", "fechou")
        .gte("sale_closed_at", from)
        .lt("sale_closed_at", to)
        .order("id")
        .range(a, b),
    ),
  ]);
  const sales = rows.filter((r) => isCommercial(r.origin));
  const byId = new Map(sales.map((r) => [r.id, r]));
  const raw: RawEntry[] = [];
  const ruleAt = (id: string, at: string) => liveRule(terms.periods, rules, id, at);
  const paidAtOf = await loadPaidAt(leads.map((l) => l.sale_payment_id));
  for (const l of leads) {
    const paidAt = paidAtOf.get(l.sale_payment_id) ?? null;
    const label = l.nome ?? "Venda";
    if (l.sale_closed_by)
      raw.push({
        key: `lead-${l.id}-closer`,
        personId: l.sale_closed_by,
        role: "closer",
        at: l.sale_closed_at,
        paidAt,
        label,
        detail: "Venda fechada",
        baseCents: l.sale_amount_cents ?? 0,
        recorded: { cents: l.sale_commission_cents, currency: l.sale_commission_currency },
      });
    if (l.call_scheduled_by && l.call_scheduled_by !== l.sale_closed_by)
      raw.push({
        key: `lead-${l.id}-sdr`,
        personId: l.call_scheduled_by,
        role: "sdr",
        at: l.sale_closed_at,
        paidAt,
        label,
        detail: "Venda fechada",
        baseCents: l.sale_amount_cents ?? 0,
        recorded: { cents: l.sdr_commission_cents, currency: l.sdr_commission_currency },
      });
  }
  for (const c of paymentSaleCommissions(
    sales.map((r) => ({
      id: r.id,
      kind: r.kind,
      at: r.at,
      commercial: true,
      byLead: r.byLead,
      firstCents: r.firstCents ?? r.cents,
      sellerId: r.sellerId,
      sdrId: r.sdrId ?? null,
    })),
    ruleAt,
    eurBrlRate,
  )) {
    const sale = byId.get(c.saleId);
    if (sale)
      raw.push({
        key: `sale-${c.saleId}-${c.role}`,
        personId: c.personId,
        role: c.role,
        at: c.at,
        label: sale.buyer ?? sale.email ?? "Venda",
        detail: sale.product ?? "Venda",
        baseCents: sale.firstCents ?? sale.cents,
        recorded: { cents: c.cents, currency: c.currency },
      });
  }
  for (const c of installmentCommissions(charges, ruleAt, eurBrlRate))
    if (c.cents !== null && c.currency)
      raw.push({
        key: `charge-${c.chargeId}-${c.role}`,
        personId: c.personId,
        role: c.role,
        at: c.at,
        rateAt: c.rateAt,
        label: c.buyer ?? "Prestação",
        detail: `Prestação ${c.cycle}`,
        baseCents: c.chargeCents,
        recorded: { cents: c.cents, currency: c.currency },
      });
  const entries = raw.flatMap(({ recorded, rateAt, paidAt, ...e }): CommissionEntry[] => {
    // Quem ganha sobre o total já tem esta venda incluída aí.
    if (totalOn(terms.totals, e.personId, lisbonDay(e.at)) !== null) return [];
    const override = overrideFor(terms.overrides, e.key, e.personId);
    const c = commissionWith(
      {
        userId: e.personId,
        role: e.role === "sdr" ? "sdr" : "closer",
        at: rateAt ?? e.at,
        paidAt,
        current: ruleAt(e.personId, rateAt ?? e.at),
        baseCents: e.baseCents,
        recorded,
        override,
      },
      terms.periods,
      eurBrlRate,
    );
    // Sem comissão não há linha, a não ser que tenha sido posta a 0% à mão (para se poder voltar atrás).
    if (!c.currency || c.cents === null || (!c.cents && !override)) return [];
    return [
      {
        ...e,
        detail: c.weekend ? `${e.detail} · fim de semana` : e.detail,
        cents: c.cents,
        currency: c.currency,
        percentBp: c.percentBp,
        sourceMonth: monthKey,
        payMonth: override?.payMonth ?? monthKey,
        adjusted: Boolean(override),
      },
    ];
  });
  // Comissão sobre tudo o que é pago no Comercial: vendas e sinais (o que entrou) e parcelas.
  const payments = [
    ...sales.map((s) => ({
      key: `${s.kind}-${s.id}`,
      at: s.at,
      cents: s.firstCents ?? s.cents,
      label: s.buyer ?? s.email ?? "Venda",
      detail: s.product ?? "Venda",
    })),
    ...charges.map((c) => ({
      key: `charge-${c.id}`,
      at: c.at,
      cents: c.cents,
      label: c.buyer ?? "Prestação",
      detail: `Prestação ${c.cycle}`,
    })),
  ];
  for (const { payment, userId, percentBp } of totalCommissions(payments, terms.totals)) {
    const key = `total-${payment.key}-${userId}`;
    const override = overrideFor(terms.overrides, key, userId);
    const bp = override?.percentBp ?? percentBp;
    entries.push({
      key,
      personId: userId,
      role: "total",
      at: payment.at,
      label: payment.label,
      detail: payment.detail,
      cents: Math.round((payment.cents * bp) / 10000),
      currency: "EUR",
      baseCents: payment.cents,
      percentBp: bp,
      sourceMonth: monthKey,
      payMonth: override?.payMonth ?? monthKey,
      adjusted: Boolean(override),
    });
  }
  return { sales, charges, rules, entries };
}

/* ---------- parcelas por receber (hoje) ---------- */
async function loadDue(): Promise<{ overdueCents: number; upcomingCents: number }> {
  const subs = await allRows<any>("Não foi possível consultar os recorrentes.", (a, b) =>
    db
      .from("mmpay_subscriptions")
      .select(
        "id, viva_initial_order_code, customer_email, status, amount_cents, total_amount_cents, total_cycles, installment_schedule_cents, charges_count, billing_interval, billing_interval_count, next_charge_at, started_at",
      )
      .in("status", ["active", "past_due"])
      .order("id")
      .range(a, b),
  );
  const owners = await resolveSubscriptionOwners(subs, { withSdr: false });
  const now = new Date();
  const out = { overdueCents: 0, upcomingCents: 0 };
  for (const s of subs) {
    if (!owners.get(s.id)?.commercial) continue;
    const due = installmentsDue(
      {
        status: s.status,
        amountCents: s.amount_cents,
        totalCents: s.total_amount_cents,
        totalCycles: s.total_cycles,
        schedule: s.installment_schedule_cents,
        chargesCount: s.charges_count,
        interval: s.billing_interval,
        intervalCount: s.billing_interval_count,
        nextChargeAt: s.next_charge_at,
        startedAt: s.started_at,
      },
      now,
    );
    out.overdueCents += due.overdueCents;
    out.upcomingCents += due.upcomingCents;
  }
  return out;
}

/* ---------- o mês ---------- */
export type PayParts = {
  fixed: { cents: number; currency: string } | null;
  fixedEurCents: number;
  commissions: Record<string, number>;
  commissionsEurCents: number;
  commissionCount: number;
  scaleCents: number;
  bonusCents: number;
};
export type PayRow = PayParts & {
  id: string;
  name: string;
  role: string;
  totalCents: number;
  entries: CommissionEntry[];
  /** Vendas deste mês passadas para outro mês de pagamento. */
  movedOut: CommissionEntry[];
  /** Taxa de comissão que vale neste mês (hoje, se for o mês atual). */
  rule: CommissionRule | null;
  /** Percentagem sobre tudo o que é pago no Comercial (null = só as vendas próprias). */
  totalBp: number | null;
  paidAt: string | null;
  rate: number;
  /** Já pago: diferença entre as contas de agora e o que ficou gravado (ex.: uma venda que entrou depois). */
  changedCents: number;
};

/** `onlyFor`: as contas são para essa pessoa ver, por isso não se lê o que é só da empresa. */
export async function buildMonth(monthKey: string, opts: { onlyFor?: string } = {}) {
  const terms = await loadCommissionTerms();
  // Vendas de outros meses que se pagam neste.
  const otherMonths = [
    ...new Set(
      terms.overrides
        .filter((o) => o.payMonth === monthKey && o.sourceMonth !== monthKey)
        .map((o) => o.sourceMonth),
    ),
  ];
  const [money, others, due, costs, tables, rate, payouts] = await Promise.all([
    loadMonthMoney(monthKey, terms),
    Promise.all(otherMonths.map((m) => loadMonthMoney(m, terms))),
    opts.onlyFor ? { overdueCents: 0, upcomingCents: 0 } : loadDue(),
    opts.onlyFor ? { ready: true, costs: [] } : loadCosts(),
    loadTeamTables(monthKey),
    loadRates(),
    opts.onlyFor
      ? { ready: true, payouts: {} as Record<string, Payout>, receipts: [] }
      : import("./payout.server").then((m) => m.loadPayouts({ monthKey })),
  ]);
  const { sales, charges, rules } = money;
  const all = [money, ...others].flatMap((m) => m.entries);
  const entries = all
    .filter((e) => e.payMonth === monthKey)
    .sort((a, b) => b.at.localeCompare(a.at));
  /** Vendas deste mês que se pagam noutro: mostram-se, mas não contam aqui. */
  const movedOut = all.filter((e) => e.sourceMonth === monthKey && e.payMonth !== monthKey);
  const today = lisbonDay(new Date());
  const lastDay = lastDayOfMonth(monthKey);
  const ruleDay = today < lastDay ? today : lastDay;
  const people = await loadPeople(
    [
      ...entries.map((e) => e.personId),
      ...movedOut.map((e) => e.personId),
      ...sales.map((s) => s.sellerId),
      ...charges.map((c) => c.closerId),
      ...tables.salaries.map((s) => s.user_id),
      ...tables.bonuses.map((b) => b.user_id),
      ...tables.payments.map((p) => p.user_id),
      ...terms.totals.map((t) => t.userId),
    ].filter((v): v is string => Boolean(v)),
  );
  const founderIds = new Set(people.filter((p) => p.founder).map((p) => p.id));
  const cash = [
    ...sales.map((s) => ({ cents: s.firstCents ?? s.cents, sellerId: s.sellerId })),
    ...charges.map((c) => ({ cents: c.cents, sellerId: c.closerId })),
  ];

  // O gestor comercial recebe pela parte da EDA, por isso não tem linha nem escala (Victor, 22/12/2026).
  // Só volta a aparecer num mês que já tenha sido marcado como pago.
  const paidIds = new Set(tables.payments.map((p) => p.user_id));
  const outside = (p: FinancePerson) => p.manager && !paidIds.has(p.id);
  const scales = people
    .filter((p) => p.manager && !outside(p) && totalOn(terms.totals, p.id, ruleDay) === null)
    .map((p) => {
      const baseCents = scaleBase(cash, p.id, founderIds);
      return { id: p.id, name: p.name, baseCents, ...managerScale(baseCents) };
    });
  // Os sócios só aparecem quando têm comissão sobre o total do Comercial.
  const rows: PayRow[] = people
    .filter(
      (p) =>
        !outside(p) &&
        (!p.founder ||
          totalOn(terms.totals, p.id, ruleDay) !== null ||
          entries.some((e) => e.personId === p.id && e.role === "total")),
    )
    .flatMap((p): PayRow[] => {
      const mine = entries.filter((e) => e.personId === p.id);
      const salary = salaryFor(tables.salaries, p.id, monthKey);
      const commissions: Record<string, number> = {};
      for (const e of mine) commissions[e.currency] = (commissions[e.currency] ?? 0) + e.cents;
      const live: PayParts = {
        fixed: salary ? { cents: salary.amount_cents, currency: salary.currency } : null,
        fixedEurCents: salary ? toEurCents(salary.amount_cents, salary.currency, rate.rates) : 0,
        commissions,
        commissionCount: mine.length,
        commissionsEurCents: Object.entries(commissions).reduce(
          (t, [c, v]) => t + toEurCents(v, c, rate.rates),
          0,
        ),
        scaleCents: scales.find((s) => s.id === p.id)?.cents ?? 0,
        bonusCents: tables.bonuses
          .filter((b) => b.user_id === p.id)
          .reduce((t, b) => t + b.amount_cents, 0),
      };
      const paid = tables.payments.find((x) => x.user_id === p.id) ?? null;
      const liveAt = (brl: number) =>
        (salary
          ? toEurCents(salary.amount_cents, salary.currency, { ...rate.rates, BRL: brl })
          : 0) +
        Object.entries(commissions).reduce(
          (t, [c, v]) => t + toEurCents(v, c, { ...rate.rates, BRL: brl }),
          0,
        ) +
        live.scaleCents +
        live.bonusCents;
      // Quem já saiu da equipa só aparece nos meses em que tem alguma coisa a receber.
      if (p.role === "Fora da equipa" && !paid && !liveAt(rate.rates.BRL)) return [];
      const base = {
        id: p.id,
        name: p.name,
        role: p.role,
        entries: mine,
        movedOut: movedOut.filter((e) => e.personId === p.id),
        rule: ruleOn(terms.periods, p.id, ruleDay) ?? rules[p.id] ?? null,
        totalBp: totalOn(terms.totals, p.id, ruleDay),
      };
      // Pago: mostra os valores e a cotação do dia do pagamento, mesmo que as contas mudem depois.
      if (paid)
        return [
          {
            ...base,
            ...paid.breakdown,
            totalCents: paid.total_cents,
            rate: paid.eur_brl_rate,
            paidAt: paid.paid_at,
            changedCents: liveAt(paid.eur_brl_rate) - paid.total_cents,
          },
        ];
      return [
        {
          ...base,
          ...live,
          totalCents: liveAt(rate.rates.BRL),
          rate: rate.rates.BRL,
          paidAt: null,
          changedCents: 0,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.role === "Gestor comercial") - Number(a.role === "Gestor comercial") ||
        b.totalCents - a.totalCents ||
        a.name.localeCompare(b.name, "pt"),
    );

  return {
    monthKey,
    rate,
    teamReady: tables.ready,
    ratesReady: terms.ready,
    periods: terms.periods,
    totals: terms.totals,
    totalsReady: terms.totalsReady,
    costsReady: costs.ready,
    inflow: {
      // Prestações de vendas de meses anteriores somam no bruto do mês em que foram pagas (Victor, 24/12/2026).
      grossCents:
        sales.reduce((t, s) => t + s.grossCents, 0) +
        charges.reduce((t, c) => t + (c.laterMonth ? c.cents : 0), 0),
      sales: sales.length,
      netCents: sales.reduce((t, s) => t + (s.firstCents ?? s.cents), 0),
      recurringCents: charges.reduce((t, c) => t + c.cents, 0),
      ...due,
    },
    rows,
    scales,
    team: people
      .filter((p) => !p.founder && !p.manager)
      .map((p) => ({ id: p.id, name: p.name, role: p.role }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt")),
    /** Sócios da equipa: só podem ter comissão sobre o total. */
    partners: people
      .filter((p) => p.founder)
      .map((p) => ({ id: p.id, name: p.name, role: p.role }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt")),
    salaries: tables.salaries,
    bonuses: tables.bonuses,
    costs: costs.costs,
    /** Como cada pessoa quer receber, preenchido por ela, e os comprovativos deste mês. */
    payoutsReady: payouts.ready,
    payouts: payouts.payouts,
    receipts: Object.fromEntries(
      payouts.receipts.map((r): [string, Receipt] => [
        r.user_id,
        { name: r.name, uploadedAt: r.uploadedAt, url: r.url },
      ]),
    ),
  };
}

/* ---------- o ano ---------- */
export async function buildYear(year: number) {
  const windows = Array.from({ length: 12 }, (_, m) =>
    monthlyWindow(new Date(Date.UTC(year, m, 15))),
  );
  const from = windows[0].startIso,
    to = windows[11].endIso;
  const [rows, charges, goals] = await Promise.all([
    loadSales(from, to, { detail: "totals" }),
    loadInstallmentCharges(from, to, { withSdr: false }),
    db
      .from("commercial_goals")
      .select("month_key, revenue_goal_cents")
      .in(
        "month_key",
        windows.map((w) => w.monthKey),
      ),
  ]);
  if (goals.error) throw new Error("Não foi possível consultar as metas.");
  const { monthlyGoalEurCents } = await import("./goal-rules");
  const goalOf = new Map(
    ((goals.data ?? []) as { month_key: string; revenue_goal_cents: number }[]).map((g) => [
      g.month_key,
      Number(g.revenue_goal_cents),
    ]),
  );
  const months = windows.map((w) => ({
    monthKey: w.monthKey,
    sales: 0,
    grossCents: 0,
    laterCents: 0,
    netCents: 0,
    recurringCents: 0,
    goalCents: goalOf.get(w.monthKey) ?? monthlyGoalEurCents(w.monthKey),
  }));
  const at = (iso: string) => months[windows.findIndex((w) => iso >= w.startIso && iso < w.endIso)];
  for (const r of rows) {
    const m = at(r.at);
    if (!m || !isCommercial(r.origin)) continue;
    m.sales += 1;
    m.grossCents += r.grossCents;
    m.netCents += r.firstCents ?? r.cents;
  }
  for (const c of charges) {
    const m = at(c.at);
    if (!m) continue;
    m.recurringCents += c.cents;
    if (!c.laterMonth) continue;
    m.grossCents += c.cents;
    // A venda é deste ano: o valor contratado já está no mês dela, não soma outra vez no total do ano.
    if (c.soldAt && c.soldAt >= from) m.laterCents += c.cents;
  }
  return { year, months };
}
