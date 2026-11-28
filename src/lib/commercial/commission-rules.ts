/** Regras de comissão por pessoa (SDR ou closer). */
export type CommissionCurrency = "EUR" | "BRL";
export type CommissionKind = "percent" | "fixed";
export type CommissionRule = { kind: CommissionKind; percentBp: number | null; fixedCents: number | null; currency: CommissionCurrency };

export const CURRENCIES: CommissionCurrency[] = ["EUR", "BRL"];

export function formatMoney(cents: number, currency: CommissionCurrency | string): string {
  const locale = currency === "BRL" ? "pt-BR" : "pt-PT";
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

/** Texto curto da regra, ex.: "10% · BRL" ou "R$ 150,00 por venda". */
export function describeRule(rule: CommissionRule | null): string {
  if (!rule) return "Sem comissão definida";
  if (rule.kind === "percent") return `${((rule.percentBp ?? 0) / 100).toLocaleString("pt-PT", { maximumFractionDigits: 2 })}% da venda · ${rule.currency}`;
  return `${formatMoney(rule.fixedCents ?? 0, rule.currency)} por venda`;
}

/** Mesmo cálculo do servidor (função lead_commission), para pré-visualizar. */
export function commissionFor(rule: CommissionRule, saleEurCents: number, eurBrlRate: number): number {
  if (rule.kind === "fixed") return rule.fixedCents ?? 0;
  const eur = Math.round((saleEurCents * (rule.percentBp ?? 0)) / 10000);
  return rule.currency === "BRL" ? Math.round(eur * eurBrlRate) : eur;
}

/** "10,5" -> 1050 pontos base; aceita vírgula ou ponto, 0 a 100. */
export function parsePercent(value: string): number | null {
  const n = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n * 100);
}

/** Soma comissões separadas por moeda. */
export function totalsByCurrency(items: { cents: number | null; currency: string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) if (i.cents != null && i.currency) out[i.currency] = (out[i.currency] ?? 0) + i.cents;
  return out;
}
