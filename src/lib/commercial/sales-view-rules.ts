/**
 * Página Vendas do Comercial (modelo do CRM de referência) — regras puras:
 * períodos, estado de cada venda, forma de pagamento e somas dos quadros.
 */
import { dayWindow, monthlyWindow } from "./goal-rules";

export type SalesPeriod = "today" | "week" | "lastWeek" | "month" | "lastMonth" | "30" | "custom";
export const SALES_PERIODS: [SalesPeriod, string][] = [["today", "Hoje"], ["week", "Esta semana"], ["lastWeek", "Semana passada"], ["month", "Este mês"], ["lastMonth", "Mês passado"], ["30", "Últimos 30 dias"], ["custom", "Personalizado"]];

const lisbonDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const atNoon = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const shift = (ymd: string, days: number) => new Date(atNoon(ymd).getTime() + days * 864e5).toISOString().slice(0, 10);

/** Primeiro e último dia (AAAA-MM-DD, Lisboa) de cada período. Semana de segunda a domingo; "Este mês" é o mês inteiro. */
export function periodDays(period: Exclude<SalesPeriod, "custom">, now = new Date()): { from: string; to: string } {
  const today = lisbonDay(now);
  const [y, m] = today.split("-").map(Number);
  const ymd = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd, 12)).toISOString().slice(0, 10);
  if (period === "today") return { from: today, to: today };
  if (period === "30") return { from: shift(today, -29), to: today };
  if (period === "month") return { from: ymd(y, m, 1), to: ymd(y, m + 1, 0) };
  if (period === "lastMonth") return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
  const monday = shift(today, -((atNoon(today).getUTCDay() + 6) % 7));
  return period === "week" ? { from: monday, to: shift(monday, 6) } : { from: shift(monday, -7), to: shift(monday, -1) };
}

/** Dias inteiros de Lisboa → intervalo ISO [início, fim). Devolve null se as datas não fizerem sentido. */
export function daysToRange(from: string, to: string): { fromIso: string; toIso: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return null;
  const a = atNoon(from), b = atNoon(to);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return { fromIso: dayWindow(a).startIso, toIso: dayWindow(b).endIso };
}

/** Últimos `count` meses para o "Escolher mês": chave AAAA-MM, nome e os dias do mês. */
export function monthChoices(now = new Date(), count = 12): { key: string; label: string; from: string; to: string }[] {
  const [y, m] = lisbonDay(now).split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const mid = new Date(Date.UTC(y, m - 1 - i, 15, 12));
    const key = mid.toISOString().slice(0, 7);
    const last = new Date(Date.UTC(mid.getUTCFullYear(), mid.getUTCMonth() + 1, 0, 12)).toISOString().slice(0, 10);
    const name = mid.toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
    return { key, label: name.charAt(0).toUpperCase() + name.slice(1), from: `${key}-01`, to: last };
  });
}

/** Chave e título do mês em que a venda conta (Lisboa), para agrupar o registo. */
export function saleMonth(iso: string): { key: string; label: string } {
  const key = monthlyWindow(new Date(iso)).monthKey;
  const [y, m] = key.split("-").map(Number);
  const name = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  return { key, label: name.replace(" de ", " ").toUpperCase() };
}

type SaleLike = { kind: string; cents: number; grossCents: number; method: string | null; plan: { paid: number; cycles: number | null; nextAt?: string | null; status?: string | null } | null };

export type PayKind = "avista" | "recorrente" | "manual";
/** À vista, recorrente (plano parcelado ou assinatura) ou venda registada à mão (lead fechado sem pagamento MMpay). */
export function payKind(s: SaleLike): PayKind {
  // Venda registada à mão: com plano é recorrente, com forma de pagamento é à vista; sem nada, é um fecho antigo no Kanban.
  if (s.kind === "lead" && !s.plan && !s.method) return "manual";
  return s.plan ? "recorrente" : "avista";
}
export const PAY_KIND_LABEL: Record<PayKind, string> = { avista: "À vista", recorrente: "Recorrente", manual: "Registada à mão" };

/** Meio de pagamento como se lê: "Klarna", "Cartão". */
export function methodLabel(method: string | null): string {
  if (!method) return "";
  return /card/i.test(method) ? "Cartão" : method.charAt(0).toUpperCase() + method.slice(1);
}

/** "À vista · Klarna", "Recorrente 1/2 · Cartão", "Registada à mão". */
export function payLabel(s: SaleLike): string {
  const kind = payKind(s);
  if (kind === "manual") return PAY_KIND_LABEL.manual;
  const method = methodLabel(s.method) || (kind === "recorrente" && s.kind !== "lead" ? "Cartão" : "");
  const head = kind === "recorrente" ? `Recorrente ${s.plan!.paid}/${s.plan!.cycles ?? "…"}` : "À vista";
  return method ? `${head} · ${method}` : head;
}

export type SaleState = "pago" | "parcial" | "atraso";
export const SALE_STATE_LABEL: Record<SaleState, string> = { pago: "Pago", parcial: "Parcialmente pago", atraso: "Em atraso" };
/** Pago quando já entrou tudo; em atraso quando a assinatura tem uma cobrança falhada; senão parcialmente pago. */
export function saleState(s: SaleLike): SaleState {
  if (s.cents >= s.grossCents) return "pago";
  return s.plan?.status === "past_due" ? "atraso" : "parcial";
}

/** Os quatro números do topo: bruto contratado, recebido, por receber e quantas vendas de cada tipo. */
export function summarizeSales(rows: SaleLike[]) {
  const gross = rows.reduce((t, r) => t + r.grossCents, 0);
  const received = rows.reduce((t, r) => t + Math.min(r.cents, r.grossCents), 0);
  const count = (k: PayKind) => rows.filter(r => payKind(r) === k).length;
  return { grossCents: gross, receivedCents: received, pendingCents: gross - received, count: rows.length, avista: count("avista"), recorrente: count("recorrente"), manual: count("manual"), partial: rows.filter(r => saleState(r) !== "pago").length };
}
