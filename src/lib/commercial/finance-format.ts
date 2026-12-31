/** Dinheiro, meses e dias como se escrevem no Financeiro — funções puras, para o ecrã, o PDF e o email. */
/** Dinheiro como nas capturas: "2 755,89 €" e "R$ 7.350" (os reais certos vão sem cêntimos). */
export function cash(cents: number, currency = "EUR", whole = false): string {
  const digits = whole || (currency === "BRL" && cents % 100 === 0) ? 0 : 2;
  const locale = currency === "BRL" ? "pt-BR" : "pt-PT";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: "always",
  } as unknown as Intl.NumberFormatOptions).format(cents / 100);
}
/** Vários valores, um por moeda: "R$ 7.350 + 1 544,74 €". */
export const cashByCurrency = (totals: Record<string, number>) =>
  Object.entries(totals)
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([c, v]) => cash(v, c))
    .join(" + ") || cash(0);
export const addTo = (totals: Record<string, number>, currency: string, cents: number) => {
  totals[currency] = (totals[currency] ?? 0) + cents;
  return totals;
};

const at = (monthKey: string) => new Date(`${monthKey}-15T12:00:00Z`);
export const monthOnly = (monthKey: string, style: "long" | "short" = "long") => {
  const t = at(monthKey)
    .toLocaleDateString("pt-PT", { month: style, timeZone: "UTC" })
    .replace(".", "");
  return t[0].toUpperCase() + t.slice(1);
};
export const monthLabel = (monthKey: string) => `${monthOnly(monthKey)} ${monthKey.slice(0, 4)}`;
export const dayLabel = (day: string) => day.slice(0, 10).split("-").reverse().join("/");
export const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Lisbon",
  });
export const todayKey = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
