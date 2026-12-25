/**
 * Lista de inscritos do workshop no Comercial (/comercial/workshop), pedido do victor a 23/12/2026.
 * Períodos e filtros. Puro (browser e servidor).
 */
import { phoneDigits, samePhone } from "./attendance";
import { segmentOf, type WorkshopSegment } from "./segments";

export type WorkshopListRow = {
  id: string; full_name: string; email: string; phone: string; session_date: string; session_time: string;
  goal: string | null; utm_source: string | null; utm_campaign: string | null; created_at: string;
  attended_at: string | null; investment: string | null; paid_at: string | null;
};

export const WORKSHOP_PERIODS = [
  { id: "hoje", label: "Hoje" },
  { id: "ontem", label: "Ontem" },
  { id: "amanha", label: "Amanhã" },
  { id: "7dias", label: "Últimos 7 dias" },
  { id: "mes", label: "Este mês" },
  { id: "todas", label: "Todas as sessões" },
  { id: "dia", label: "Escolher dia" },
] as const;
export type WorkshopPeriod = (typeof WORKSHOP_PERIODS)[number]["id"];

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

/** Datas da sessão (AAAA-MM-DD, incluídas); null = sem limite. `today` é a data de Lisboa. */
export function periodRange(period: WorkshopPeriod, today: string, day: string): { from: string | null; to: string | null } {
  switch (period) {
    case "hoje": return { from: today, to: today };
    case "ontem": { const d = addDays(today, -1); return { from: d, to: d }; }
    case "amanha": { const d = addDays(today, 1); return { from: d, to: d }; }
    case "7dias": return { from: addDays(today, -6), to: today };
    case "mes": {
      const [y, m] = today.split("-").map(Number);
      return { from: `${today.slice(0, 7)}-01`, to: new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10) };
    }
    case "dia": return { from: day || today, to: day || today };
    case "todas": return { from: null, to: null };
  }
}

export type YesNo = "all" | "yes" | "no";
export type WorkshopListFilters = {
  search: string;
  room: "all" | WorkshopSegment;
  answered: YesNo;
  attended: YesNo;
  paid: YesNo;
  /** "all", "" (sem objetivo) ou o id. */
  goal: string;
  /** "all", "" (sem origem) ou a origem em minúsculas. */
  source: string;
};
export const NO_FILTERS: WorkshopListFilters = { search: "", room: "all", answered: "all", attended: "all", paid: "all", goal: "all", source: "all" };

export const sourceKey = (s: string | null) => (s ?? "").trim().toLowerCase();
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const yesNo = (f: YesNo, v: unknown) => f === "all" || (f === "yes") === Boolean(v);

export function filterWorkshopRows(rows: WorkshopListRow[], f: WorkshopListFilters): WorkshopListRow[] {
  const text = fold(f.search.trim());
  // Só conta como telefone se não houver letras: "ana 2" não deve procurar "2" nos números.
  const digits = /^[\d\s+().-]+$/.test(text) ? text.replace(/\D/g, "").replace(/^00/, "") : "";
  return rows.filter((r) =>
    (f.room === "all" || segmentOf(r.investment) === f.room) &&
    yesNo(f.answered, r.investment) && yesNo(f.attended, r.attended_at) && yesNo(f.paid, r.paid_at) &&
    (f.goal === "all" || (r.goal ?? "") === f.goal) &&
    (f.source === "all" || sourceKey(r.utm_source) === f.source) &&
    (!text || fold(`${r.full_name} ${r.email}`).includes(text) || (digits.length > 0 && r.phone.replace(/\D/g, "").includes(digits))));
}

export type PaidRow = { email: string | null; phone: string | null; paid_at: string | null; created_at: string };

/** Reserva → data do primeiro pagamento feito depois da inscrição, pelo email ou telefone. `pays` por ordem de data. */
export function matchPayments(rows: { id: string; email: string; phone: string; created_at: string }[], pays: PaidRow[]): Map<string, string> {
  const byEmail = new Map<string, PaidRow[]>();
  const byTail = new Map<string, PaidRow[]>();
  const push = (m: Map<string, PaidRow[]>, k: string, p: PaidRow) => { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); };
  for (const p of pays) {
    if (p.email) push(byEmail, p.email.trim().toLowerCase(), p);
    const d = phoneDigits(p.phone);
    if (d) push(byTail, d.slice(-8), p);
  }
  const out = new Map<string, string>();
  for (const r of rows) {
    const since = Date.parse(r.created_at);
    const d = phoneDigits(r.phone);
    const hits = [
      ...(byEmail.get(r.email.trim().toLowerCase()) ?? []),
      ...(d ? (byTail.get(d.slice(-8)) ?? []).filter((p) => samePhone(p.phone, r.phone)) : []),
    ].map((p) => p.paid_at ?? p.created_at).filter((at) => Date.parse(at) >= since).sort((a, b) => Date.parse(a) - Date.parse(b));
    if (hits[0]) out.set(r.id, hits[0]);
  }
  return out;
}
