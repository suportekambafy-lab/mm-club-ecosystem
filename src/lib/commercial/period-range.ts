import { dayWindow } from "./goal-rules";

/** Períodos do filtro dos painéis (mesmas regras do Início do Comercial). */
export type Period = "today" | "week" | "lastWeek" | "month" | "lastMonth" | "30" | "custom";
export const PERIODS: [Period, string][] = [["today", "Hoje"], ["week", "Esta semana"], ["lastWeek", "Semana passada"], ["month", "Este mês"], ["lastMonth", "Mês passado"], ["30", "Últimos 30 dias"], ["custom", "Personalizado"]];
export const lisbonDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
export const shortDay = (ymd: string) => { const [, m, d] = ymd.split("-"); return `${d}/${m}`; };

export function periodLabel(p: Period, from: string, to: string) {
  if (p === "custom") return from || to ? `${from || "…"} → ${to || "…"}` : "escolhe as datas";
  return (PERIODS.find(([k]) => k === p)?.[1] ?? "").toLowerCase();
}

export function periodRange(p: Period, from: string, to: string): { fromIso: string; toIso: string } | null {
  const now = new Date(); const day = (d: Date) => dayWindow(d);
  const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
  if (p === "today") { const w = day(now); return { fromIso: w.startIso, toIso: w.endIso }; }
  const today = lisbonDay(now); const [y, m] = today.split("-").map(Number);
  const ymd = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd, 12)).toISOString().slice(0, 10);
  const span = (a: string, b: string) => ({ fromIso: day(at(a)).startIso, toIso: day(at(b)).endIso });
  if (p === "lastMonth") return span(ymd(y, m - 1, 1), ymd(y, m, 0));
  if (p === "week" || p === "lastWeek") {
    const monday = at(today).getTime() - ((at(today).getUTCDay() + 6) % 7) * 864e5;
    const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    return p === "week" ? span(iso(monday), today) : span(iso(monday - 7 * 864e5), iso(monday - 864e5));
  }
  if (p === "month") { const first = `${lisbonDay(now).slice(0, 8)}01`; return { fromIso: day(at(first)).startIso, toIso: day(now).endIso }; }
  if (p === "custom") { if (!from || !to || from > to) return null; return { fromIso: day(at(from)).startIso, toIso: day(at(to)).endIso }; }
  return { fromIso: day(new Date(now.getTime() - (Number(p) - 1) * 864e5)).startIso, toIso: day(now).endIso };
}
