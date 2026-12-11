/**
 * Recordes e ranking do Comercial: o melhor número de sempre em cada métrica e a classificação do mês.
 * Contas puras sobre factos já carregados (vendas do Comercial e calls marcadas), sempre no fuso de Lisboa.
 */
export type Fact = { at: string; who: string | null; value: number };
export type Best = { who: string | null; period: string; value: number; count: number };

const TIME_ZONE = "Europe/Lisbon";
/** "2026-12" (mês) ou "2026-12-10" (dia) em Lisboa. */
export const periodKey = (iso: string, unit: "month" | "day", timeZone = TIME_ZONE) =>
  new Date(iso).toLocaleDateString("sv-SE", { timeZone }).slice(0, unit === "month" ? 7 : 10);

/**
 * O melhor período de sempre. `mode` soma os valores ou conta os factos; com `perPerson`
 * compara pessoa a pessoa (factos sem pessoa ficam de fora), senão soma a equipa toda.
 * Em caso de empate fica o período mais antigo: quem bateu primeiro fica com o recorde.
 */
export function bestPeriod(facts: Fact[], unit: "month" | "day", mode: "sum" | "count", perPerson: boolean): Best | null {
  const buckets = new Map<string, Best>();
  for (const f of facts) {
    if (perPerson && !f.who) continue;
    const period = periodKey(f.at, unit);
    const key = perPerson ? `${f.who}|${period}` : period;
    const b = buckets.get(key) ?? { who: perPerson ? f.who : null, period, value: 0, count: 0 };
    b.value += f.value; b.count += 1;
    buckets.set(key, b);
  }
  let best: Best | null = null;
  for (const b of buckets.values()) {
    const score = mode === "sum" ? b.value : b.count;
    const top = best ? (mode === "sum" ? best.value : best.count) : -1;
    if (score > top || (score === top && best && b.period < best.period)) best = b;
  }
  return best && (mode === "sum" ? best.value : best.count) > 0 ? best : null;
}

/** O maior facto isolado (ex.: a maior venda). */
export function biggest(facts: Fact[]): Fact | null {
  let top: Fact | null = null;
  for (const f of facts) if (f.value > 0 && (!top || f.value > top.value || (f.value === top.value && f.at < top.at))) top = f;
  return top;
}

export type Rank = { who: string; value: number; count: number };

/** Classificação de um mês por pessoa: soma e número de factos, do maior para o menor. */
export function rankMonth(facts: Fact[], monthKey: string, by: "sum" | "count"): Rank[] {
  const rows = new Map<string, Rank>();
  for (const f of facts) {
    if (!f.who || periodKey(f.at, "month") !== monthKey) continue;
    const r = rows.get(f.who) ?? { who: f.who, value: 0, count: 0 };
    r.value += f.value; r.count += 1;
    rows.set(f.who, r);
  }
  return [...rows.values()].sort((a, b) => (by === "sum" ? b.value - a.value || b.count - a.count : b.count - a.count || b.value - a.value));
}
