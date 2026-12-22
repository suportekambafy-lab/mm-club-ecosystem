/**
 * Condições de comissão (pedido do Victor, 22/12/2026). Módulo puro.
 * - Cada pessoa pode ter várias taxas, cada uma a partir de um dia; conta a que valia no dia da venda.
 * - Uma venda pode ter percentagem própria e ser paga noutro mês.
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
export type CommissionTerms = {
  ready: boolean;
  periods: RatePeriod[];
  overrides: CommissionOverride[];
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
};

/** A comissão de uma venda. `recorded` é o que já está gravado e vale quando não há taxa nem ajuste. */
export function commissionWith(
  input: {
    userId: string;
    at: string;
    baseCents: number | null;
    recorded: { cents: number | null; currency: string | null };
    override: CommissionOverride | null;
  },
  periods: RatePeriod[],
  eurBrlRate: number,
): Commission {
  const { userId, at, baseCents, recorded, override } = input;
  const dated = ruleOn(periods, userId, lisbonDay(at));
  const percentBp = override?.percentBp ?? null;
  const rule: CommissionRule | null =
    percentBp === null
      ? dated
      : {
          kind: "percent",
          percentBp,
          fixedCents: null,
          currency: dated?.currency ?? (recorded.currency === "BRL" ? "BRL" : "EUR"),
        };
  if (!rule || baseCents === null) return { ...recorded, percentBp: null };
  return {
    cents: commissionFor(rule, baseCents, eurBrlRate),
    currency: rule.currency,
    percentBp: rule.kind === "percent" ? rule.percentBp : null,
  };
}

export const overrideFor = (
  overrides: CommissionOverride[],
  entryKey: string,
  userId: string,
): CommissionOverride | null =>
  overrides.find((o) => o.entryKey === entryKey && o.userId === userId) ?? null;
