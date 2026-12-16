import { WORKSHOP_SESSION_TIME, lisbonDateTimeToUtc, lisbonToday } from "@/lib/workshop/session";

/**
 * Lista de chamadas do workshop (pedido do Victor, 16/12/2026): o suporte liga a quem participou na live
 * e ainda não pagou. Só leitura; sem valores pagos nem faturação.
 */
export type WorkshopCall = {
  id: string; name: string; email: string; phone: string; sessionDate: string; sessionTime: string;
  goal: string | null; createdAt: string; attendedAt: string | null; paid: boolean;
};
export type Tri = "all" | "yes" | "no";
export type CallFilters = { attended: Tri; paid: Tri; goal: string; q: string };
/** Por omissão: quem participou e ainda não pagou. */
export const DEFAULT_CALL_FILTERS: CallFilters = { attended: "yes", paid: "no", goal: "all", q: "" };

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

/** Dia (em Lisboa) da última sessão que já começou: hoje depois das 20:30, senão ontem. */
export function lastHeldSession(now: Date = new Date()): string {
  const today = lisbonToday(now);
  return now.toISOString() >= lisbonDateTimeToUtc(today, WORKSHOP_SESSION_TIME) ? today : addDays(today, -1);
}

/** As últimas sessões já realizadas, da mais recente para a mais antiga. */
export function recentSessions(now: Date = new Date(), count = 5): string[] {
  const last = lastHeldSession(now);
  return Array.from({ length: count }, (_, i) => addDays(last, -i));
}

const tri = (f: Tri, value: boolean) => f === "all" || (f === "yes") === value;
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filterCalls(rows: WorkshopCall[], f: CallFilters): WorkshopCall[] {
  const q = plain(f.q.trim());
  const digits = f.q.replace(/\D/g, "");
  return rows.filter(r => tri(f.attended, Boolean(r.attendedAt)) && tri(f.paid, r.paid)
    && (f.goal === "all" || (r.goal ?? "") === f.goal)
    && (!q || plain(`${r.name} ${r.email}`).includes(q) || (digits.length >= 3 && r.phone.replace(/\D/g, "").includes(digits))));
}

export function callTotals(rows: WorkshopCall[]) {
  const attended = rows.filter(r => r.attendedAt).length;
  const paid = rows.filter(r => r.paid).length;
  return { total: rows.length, attended, paid, toCall: rows.filter(r => r.attendedAt && !r.paid).length };
}
