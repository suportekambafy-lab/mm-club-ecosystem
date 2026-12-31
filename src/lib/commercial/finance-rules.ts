/**
 * Regras do Financeiro do Comercial (pedido do Victor, 22/12/2026). Módulo puro.
 * - Bruto: valor contratado das vendas fechadas no mês. Líquido: o que entrou no momento dessas vendas.
 *   Recorrentes: prestações (da 2.ª em diante) pagas no mês; não entram no líquido.
 * - Total a pagar a cada pessoa = fixo + comissões + escala + bónus, em euros. O que é em reais converte-se
 *   à cotação do dia; ao marcar como pago, os valores e a cotação ficam gravados.
 * - Escala: prémio do gestor comercial sobre o caixa do time (vendas e prestações do mês), sem as vendas do
 *   próprio gestor nem as dos fundadores.
 */
import {
  addBillingInterval,
  installmentAmounts,
  type BillingInterval,
} from "@/lib/mmpay/subscription-rules";

export type Rates = { BRL: number; USD: number };
export type Money = { cents: number; currency: string };

/** Valor em euros. As cotações são "1 € = X". */
export function toEurCents(cents: number, currency: string, rates: Rates): number {
  if (currency === "EUR") return cents;
  const rate = currency === "BRL" ? rates.BRL : currency === "USD" ? rates.USD : 0;
  if (!(rate > 0)) throw new Error(`Sem cotação para ${currency}.`);
  return Math.round(cents / rate);
}

export const SCALE_BANDS = [
  { fromCents: 350_000, percent: 2 },
  { fromCents: 500_000, percent: 3 },
  { fromCents: 700_000, percent: 4 },
  { fromCents: 900_000, percent: 5 },
] as const;

export function managerScale(baseCents: number): { percent: number; cents: number } {
  const percent = [...SCALE_BANDS].reverse().find((b) => baseCents >= b.fromCents)?.percent ?? 0;
  return { percent, cents: Math.round((baseCents * percent) / 100) };
}

/** Caixa do time para a escala de um gestor. */
export function scaleBase(
  entries: { cents: number; sellerId: string | null }[],
  managerId: string,
  founderIds: Set<string>,
): number {
  return entries.reduce(
    (t, e) =>
      e.sellerId === managerId || (e.sellerId && founderIds.has(e.sellerId)) ? t : t + e.cents,
    0,
  );
}

/* ---------- meses ---------- */
export const lastDayOfMonth = (monthKey: string): string => {
  const [y, m] = monthKey.split("-").map(Number);
  return `${monthKey}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};
export const shiftMonth = (monthKey: string, by: number): string => {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
export const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/* ---------- fixos ---------- */
export type Salary = {
  id: string;
  user_id: string;
  amount_cents: number;
  currency: string;
  starts_on: string;
  ends_on: string | null;
  note: string | null;
};
/** O fixo que vale num mês: o mais recente que já começou e ainda não tinha acabado. */
export function salaryFor(salaries: Salary[], userId: string, monthKey: string): Salary | null {
  const last = lastDayOfMonth(monthKey);
  return (
    salaries
      .filter(
        (s) => s.user_id === userId && s.starts_on <= last && (!s.ends_on || s.ends_on >= last),
      )
      .sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0] ?? null
  );
}

/* ---------- custos fixos ---------- */
export const COST_CATEGORIES = [
  "Ferramentas e software",
  "Plataformas e hospedagem",
  "Escritório",
  "Serviços",
  "Outros",
] as const;
export type FixedCost = {
  id: string;
  name: string;
  amount_cents: number;
  currency: string;
  period: "mes" | "ano";
  category: string;
  billing_day: number | null;
  payment_method: string | null;
  starts_on: string | null;
  ended_on: string | null;
};

export const costActiveIn = (c: FixedCost, monthKey: string) =>
  (!c.starts_on || c.starts_on.slice(0, 7) <= monthKey) &&
  (!c.ended_on || c.ended_on.slice(0, 7) >= monthKey);
/** Por mês, em euros: os anuais contam 1/12. */
export const costMonthlyEur = (c: FixedCost, rates: Rates) => {
  const eur = toEurCents(c.amount_cents, c.currency, rates);
  return c.period === "ano" ? Math.round(eur / 12) : eur;
};
/** Próxima cobrança a partir de `today` (AAAA-MM-DD). Os anuais precisam do início para se saber o mês. */
export function nextBilling(c: FixedCost, today: string): string | null {
  if (!c.billing_day || (c.period === "ano" && !c.starts_on)) return null;
  const start = c.starts_on && c.starts_on > today ? c.starts_on : today;
  for (let i = 0; i <= 12; i++) {
    const key = shiftMonth(start.slice(0, 7), i);
    if (c.period === "ano" && key.slice(5) !== c.starts_on!.slice(5, 7)) continue;
    const last = lastDayOfMonth(key);
    const day = `${key}-${String(Math.min(c.billing_day, Number(last.slice(8)))).padStart(2, "0")}`;
    if (day < start) continue;
    return c.ended_on && day > c.ended_on ? null : day;
  }
  return null;
}

/* ---------- parcelas por receber ---------- */
export type DueSub = {
  status: string;
  amountCents: number;
  totalCents: number | null;
  totalCycles: number | null;
  schedule: number[] | null;
  chargesCount: number;
  interval: BillingInterval;
  intervalCount: number;
  nextChargeAt: string | null;
  startedAt: string | null;
};
/**
 * O que falta receber de uma assinatura: vencido (devia já ter entrado) e por vencer.
 * Sem número de prestações definido, por vencer conta só a próxima.
 */
export function installmentsDue(
  s: DueSub,
  now: Date,
): { overdueCents: number; upcomingCents: number } {
  const out = { overdueCents: 0, upcomingCents: 0 };
  if (s.status !== "active" && s.status !== "past_due") return out;
  const cycles = s.totalCycles;
  const amounts = cycles
    ? installmentAmounts(s.totalCents ?? s.amountCents * cycles, cycles, s.schedule)
    : null;
  // Sem próxima cobrança marcada (à mão, em atraso), conta-se do início do plano.
  const anchor = s.nextChargeAt
    ? new Date(s.nextChargeAt)
    : s.startedAt
      ? addBillingInterval(new Date(s.startedAt), s.interval, s.intervalCount * s.chargesCount)
      : null;
  for (let i = 0; i < (cycles ? cycles - s.chargesCount : 600); i++) {
    const due = anchor ? addBillingInterval(anchor, s.interval, s.intervalCount * i) : null;
    const late =
      (i === 0 && s.status === "past_due") || Boolean(due && due.getTime() < now.getTime());
    const cents = amounts?.[s.chargesCount + i] ?? s.amountCents;
    if (late) out.overdueCents += cents;
    else out.upcomingCents += cents;
    if (!cycles && !late) break;
    if (!due) break;
  }
  return out;
}

/* ---------- visão anual ---------- */
export type YearMonth = {
  monthKey: string;
  sales: number;
  /** Vendas do mês (valor contratado) e prestações pagas no mês de vendas de meses anteriores. */
  grossCents: number;
  /** Parte do bruto que são prestações de vendas do mesmo ano: já conta no mês da venda. */
  laterCents?: number;
  netCents: number;
  recurringCents: number;
  goalCents: number;
};
export function summarizeYear(months: YearMonth[], nowKey: string) {
  const grossCents = months.reduce((t, m) => t + m.grossCents - (m.laterCents ?? 0), 0);
  const netCents = months.reduce((t, m) => t + m.netCents, 0);
  // A média conta os meses já fechados, a partir do primeiro com vendas.
  const first = months.findIndex((m) => m.sales > 0);
  const closed = first < 0 ? [] : months.slice(first).filter((m) => m.monthKey < nowKey);
  const best = months.reduce<YearMonth | null>(
    (b, m) => (m.grossCents > (b?.grossCents ?? 0) ? m : b),
    null,
  );
  return {
    grossCents,
    netCents,
    netPercent: grossCents > 0 ? Math.round((netCents / grossCents) * 100) : 0,
    averageCents: closed.length
      ? Math.round(closed.reduce((t, m) => t + m.grossCents, 0) / closed.length)
      : 0,
    closedMonths: closed.length,
    // A meta do Comercial conta o dinheiro que entrou no mês: vendas e prestações (regra de 16/12/2026).
    goalsHit: closed.filter((m) => m.goalCents > 0 && m.netCents + m.recurringCents >= m.goalCents)
      .length,
    best: best ? { monthKey: best.monthKey, grossCents: best.grossCents } : null,
  };
}

/** Lê a tabela diária do Banco Central Europeu. */
export function parseEcb(xml: string): { rates: Rates; date: string } | null {
  const rate = (c: string) =>
    Number(new RegExp(`currency=['"]${c}['"]\\s+rate=['"]([\\d.]+)['"]`).exec(xml)?.[1]);
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const BRL = rate("BRL"),
    USD = rate("USD");
  return date && BRL > 0 && USD > 0 ? { rates: { BRL, USD }, date } : null;
}

/** Sem cotação (BCE em baixo) um custo em dólares não se converte: fica de fora da soma e diz-se. */
const inEur = (c: FixedCost, rates: Rates): number | null => {
  try {
    return costMonthlyEur(c, rates);
  } catch {
    return null;
  }
};
export function monthCosts(d: { costs: FixedCost[]; monthKey: string; rate: { rates: Rates } }) {
  const active = d.costs
    .filter((c) => costActiveIn(c, d.monthKey))
    .map((c) => ({ ...c, eur: inEur(c, d.rate.rates) }));
  return {
    active,
    total: active.reduce((t, c) => t + (c.eur ?? 0), 0),
    missing: active.filter((c) => c.eur === null).length,
  };
}
