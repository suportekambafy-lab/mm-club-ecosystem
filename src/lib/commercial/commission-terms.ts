/**
 * Condições de comissão (pedido do Victor, 22/12/2026). Módulo puro.
 * - Cada pessoa pode ter várias taxas, cada uma a partir de um dia; conta a que valia no dia da venda.
 * - Uma venda pode ter percentagem própria e ser paga noutro mês.
 * - Quem tem comissão sobre tudo o que é pago no Comercial (ex.: Pablo) recebe essa percentagem de cada venda,
 *   sinal e parcela, seja quem for que vendeu. As vendas próprias já estão incluídas: não somam outra vez.
 * - Ao fim de semana as taxas normais sobem: closer de 7% para 10%, SDR de 5% para 7% (ver weekendBp).
 * - Antes da primeira taxa registada, as vendas ficam com a comissão que já tinham gravada.
 */
import { commissionFor, type CommissionRule } from "./commission-rules";

export type RatePeriod = { userId: string; startsOn: string; rule: CommissionRule };
export type CommissionOverride = {
  entryKey: string;
  userId: string;
  sourceMonth: string;
  payMonth: string;
  percentBp: number | null;
};
/** Percentagem sobre tudo o que é pago no Comercial, a partir de um dia. null = volta a contar só as vendas próprias. */
export type TotalPeriod = { userId: string; startsOn: string; percentBp: number | null };
export type CommissionTerms = {
  ready: boolean;
  periods: RatePeriod[];
  overrides: CommissionOverride[];
  totals: TotalPeriod[];
  totalsReady: boolean;
};

const lisbon = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** O dia (AAAA-MM-DD) em Lisboa. */
export const lisbonDay = (at: string | Date): string => lisbon.format(new Date(at));

/** A taxa que valia nesse dia, ou null se ainda não havia nenhuma registada. */
export function ruleOn(periods: RatePeriod[], userId: string, day: string): CommissionRule | null {
  let best: RatePeriod | null = null;
  for (const p of periods)
    if (p.userId === userId && p.startsOn <= day && (!best || p.startsOn > best.startsOn)) best = p;
  return best?.rule ?? null;
}

/**
 * EDA (Victor, 22/12/2026): a empresa parceira recebe 20% de tudo o que entra no Comercial desde 1 de dezembro.
 * Não é uma conta: tem um id fixo, para usar as mesmas contas, ajustes e pagamentos das pessoas.
 */
export const EDA_ID = "eda00000-0000-4000-8000-000000000001";
const EDA_DEFAULT: TotalPeriod = { userId: EDA_ID, startsOn: "2026-12-01", percentBp: 2000 };
/** Vale o combinado até haver no mesmo dia, ou depois, uma percentagem guardada no Financeiro. */
export const withEda = (totals: TotalPeriod[]): TotalPeriod[] =>
  totals.some((t) => t.userId === EDA_ID && t.startsOn === EDA_DEFAULT.startsOn)
    ? totals
    : [EDA_DEFAULT, ...totals];

/** A percentagem sobre o total do Comercial que valia nesse dia, ou null se a pessoa só ganha nas vendas próprias. */
export function totalOn(totals: TotalPeriod[], userId: string, day: string): number | null {
  let best: TotalPeriod | null = null;
  for (const p of totals)
    if (p.userId === userId && p.startsOn <= day && (!best || p.startsOn > best.startsOn)) best = p;
  return best?.percentBp ?? null;
}

/** Uma comissão por cada pagamento do Comercial e por cada pessoa com comissão sobre o total nesse dia. */
export function totalCommissions<T extends { at: string; cents: number }>(
  payments: T[],
  totals: TotalPeriod[],
): { payment: T; userId: string; percentBp: number }[] {
  const people = [...new Set(totals.map((t) => t.userId))];
  return payments.flatMap((payment) =>
    people.flatMap((userId) => {
      const percentBp = totalOn(totals, userId, lisbonDay(payment.at));
      return percentBp === null ? [] : [{ payment, userId, percentBp }];
    }),
  );
}

/**
 * Fim de semana (Victor, 22/12/2026, "como na operação da EDA"): o closer ganha 7% à semana e 10% ao fim de semana,
 * o SDR 5% à semana e 7% ao fim de semana. Vale desde 1/12/2026 e conta o dia em que o cliente pagou.
 * Só sobe quem está na taxa normal da sua função: uma percentagem combinada à parte (ex.: os 10% da Lysa até 5/12) fica igual.
 */
const WEEKEND_SINCE = "2026-12-01";
const WEEKEND: Record<SaleRole, { weekBp: number; weekendBp: number }> = {
  closer: { weekBp: 700, weekendBp: 1000 },
  sdr: { weekBp: 500, weekendBp: 700 },
};
export type SaleRole = "closer" | "sdr";
/** A percentagem de fim de semana de quem tem esta taxa à semana, ou null se não muda. */
export const weekendBp = (role: SaleRole, bp: number | null): number | null =>
  bp === WEEKEND[role].weekBp ? WEEKEND[role].weekendBp : null;
/** Sábado ou domingo em Lisboa, desde que a regra existe. */
export function isWeekendSale(at: string): boolean {
  const day = lisbonDay(at);
  return day >= WEEKEND_SINCE && [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
}

/** Para comissões que se calculam na leitura: sem taxa nesse dia, usa a mais antiga e, sem nenhuma, a atual. */
export function liveRule(
  periods: RatePeriod[],
  current: Record<string, CommissionRule>,
  userId: string,
  at: string,
): CommissionRule | null {
  const first = periods
    .filter((p) => p.userId === userId)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  return ruleOn(periods, userId, lisbonDay(at)) ?? first?.rule ?? current[userId] ?? null;
}

export type Commission = {
  cents: number | null;
  currency: string | null;
  percentBp: number | null;
  /** Subiu por ser uma venda de fim de semana. */
  weekend: boolean;
};

/**
 * A comissão de uma venda. `recorded` é o que já está gravado e vale quando não há taxa nem ajuste.
 * `paidAt` é o dia em que o cliente pagou (decide o fim de semana); `current`, a taxa de quem ainda não tem taxas com data.
 */
export function commissionWith(
  input: {
    userId: string;
    role: SaleRole;
    at: string;
    paidAt?: string | null;
    current?: CommissionRule | null;
    baseCents: number | null;
    recorded: { cents: number | null; currency: string | null };
    override: CommissionOverride | null;
  },
  periods: RatePeriod[],
  eurBrlRate: number,
): Commission {
  const { userId, role, at, paidAt, current, baseCents, recorded, override } = input;
  const dated = ruleOn(periods, userId, lisbonDay(at));
  const percentBp = override?.percentBp ?? null;
  const normal = isWeekendSale(paidAt ?? at) ? (dated ?? current ?? null) : null;
  const raisedBp = normal?.kind === "percent" ? weekendBp(role, normal.percentBp) : null;
  const weekend = percentBp === null && raisedBp !== null;
  const rule: CommissionRule | null =
    percentBp === null
      ? weekend
        ? { ...normal!, percentBp: raisedBp }
        : dated
      : {
          kind: "percent",
          percentBp,
          fixedCents: null,
          currency: dated?.currency ?? (recorded.currency === "BRL" ? "BRL" : "EUR"),
        };
  if (!rule || baseCents === null) return { ...recorded, percentBp: null, weekend: false };
  return {
    cents: commissionFor(rule, baseCents, eurBrlRate),
    currency: rule.currency,
    percentBp: rule.kind === "percent" ? rule.percentBp : null,
    weekend,
  };
}

export const overrideFor = (
  overrides: CommissionOverride[],
  entryKey: string,
  userId: string,
): CommissionOverride | null =>
  overrides.find((o) => o.entryKey === entryKey && o.userId === userId) ?? null;
