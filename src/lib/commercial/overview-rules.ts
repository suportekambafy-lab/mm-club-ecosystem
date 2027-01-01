/**
 * Visão geral do Comercial, no formato do CRM de referência (Victor, 22/12/2026): funil do período, fecho
 * (closers), pré-venda (SDRs), closers e SDRs lado a lado, dia a dia por semana e ranking.
 * Tudo aqui são contas puras sobre cinco listas já carregadas (calls, leads, contactos, vendas e prestações),
 * para os números baterem entre secções e poderem ser testados.
 */
import { callResult } from "./performance-rules";
import { answeredOutcome } from "./day-close-rules";

/** Call pela data da call. */
export type OvCall = { id: string; name: string | null; sdrId: string | null; closerId: string | null; outcome: string | null; status: string; at: string };
/** Lead que entrou no período. */
export type OvLead = { id: string; createdAt: string; sdrId: string | null; closerId: string | null; hasCall: boolean; grade: string | null };
/** Contacto registado num lead (Contactei, Atendeu, Não atendeu). */
export type OvContact = { actorId: string | null; leadId: string | null; at: string; outcome: string | null };
/** Venda do Comercial (as mesmas da página Vendas). */
export type OvSale = { at: string; grossCents: number; cents: number; firstCents: number; closerId: string | null; sdrId: string | null };
/** Prestação (da segunda em diante) paga no período. */
export type OvInstallment = { at: string; cents: number; /** Cobrança de uma assinatura sem fim definido: soma também no bruto. */ renewal?: boolean; closerId: string | null; sdrId: string | null };
export type OvData = { calls: OvCall[]; leads: OvLead[]; contacts: OvContact[]; sales: OvSale[]; installments: OvInstallment[] };

export const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const sum = <T>(rows: T[], pick: (r: T) => number) => rows.reduce((t, r) => t + pick(r), 0);
const distinct = (values: (string | null)[]) => new Set(values.filter((v): v is string => Boolean(v))).size;

/** Só o que é de uma pessoa: as calls e vendas em que foi closer ou SDR, e os contactos que ela registou. */
export function forPerson(d: OvData, id: string | null): OvData {
  if (!id) return d;
  const mine = (r: { closerId: string | null; sdrId: string | null }) => r.closerId === id || r.sdrId === id;
  return { calls: d.calls.filter(mine), leads: d.leads.filter(mine), contacts: d.contacts.filter(c => c.actorId === id), sales: d.sales.filter(mine), installments: d.installments.filter(mine) };
}

export type CallCounts = { booked: number; held: number; noShow: number; rescheduled: number; pending: number; upcoming: number };
/** Agendadas = realizadas + não compareceu + remarcadas + sem resultado + por acontecer (regra do callResult). */
export function callCounts(calls: OvCall[], now = Date.now()): CallCounts {
  const t: CallCounts = { booked: calls.length, held: 0, noShow: 0, rescheduled: 0, pending: 0, upcoming: 0 };
  for (const c of calls) t[callResult({ call_outcome: c.outcome, status: c.status, call_scheduled_at: c.at }, now)] += 1;
  return t;
}

/** Contactos: leads com quem se falou, leads que responderam, e ligações (Atendeu e Não atendeu são chamadas). */
export function contactCounts(contacts: OvContact[]) {
  const phone = contacts.filter(c => c.outcome === "atendeu" || c.outcome === "nao_atendeu");
  return {
    talks: distinct(contacts.map(c => c.leadId)),
    answered: distinct(contacts.filter(c => answeredOutcome(c.outcome)).map(c => c.leadId)),
    phoneCalls: phone.length,
    phoneAnswered: phone.filter(c => c.outcome === "atendeu").length,
  };
}

/** Dinheiro: bruto = valor contratado das vendas do período (as prestações seguintes não somam); líquido = entradas dessas vendas + prestações pagas no período. */
export function money(d: Pick<OvData, "sales" | "installments">) {
  const contractCents = sum(d.sales, s => s.grossCents);
  const grossCents = contractCents + sum(d.installments, i => (i.renewal ? i.cents : 0));
  const cashCents = sum(d.sales, s => s.firstCents) + sum(d.installments, i => i.cents);
  const partial = d.sales.filter(s => s.cents < s.grossCents);
  return { sales: d.sales.length, grossCents, cashCents, ticketCents: d.sales.length ? Math.round(contractCents / d.sales.length) : null, signals: partial.length, signalsCents: sum(partial, s => s.cents) };
}

export type FunnelStep = { label: string; n: number; rate: number | null };
/** Funil do período: cada passo com a taxa em relação ao anterior. As conversas não têm taxa (podem ser de leads antigos). */
export function funnel(d: OvData, now = Date.now()): FunnelStep[] {
  const c = callCounts(d.calls, now), k = contactCounts(d.contacts);
  return [
    { label: "Leads novos", n: d.leads.length, rate: null },
    { label: "Conversas iniciadas", n: k.talks, rate: null },
    { label: "Responderam", n: k.answered, rate: ratio(k.answered, k.talks) },
    { label: "Calls marcadas", n: c.booked, rate: ratio(c.booked, k.answered) },
    { label: "Calls realizadas", n: c.held, rate: ratio(c.held, c.booked) },
    { label: "Vendas", n: d.sales.length, rate: ratio(d.sales.length, c.held) },
  ];
}

export type CloserRow = CallCounts & { id: string | null; perDay: number | null; showRate: number | null; sales: number; closeRate: number | null; grossCents: number; cashCents: number };
/** Um closer por linha: as calls atribuídas a ele e as vendas que fechou. `days` = dias úteis já passados no período. */
export function closerRows(d: OvData, days: number, now = Date.now()): CloserRow[] {
  const ids = new Set<string | null>([...d.calls.map(c => c.closerId), ...d.sales.map(s => s.closerId), ...d.installments.map(i => i.closerId)]);
  return [...ids].map(id => {
    const one: OvData = { calls: d.calls.filter(c => c.closerId === id), leads: [], contacts: [], sales: d.sales.filter(s => s.closerId === id), installments: d.installments.filter(i => i.closerId === id) };
    const c = callCounts(one.calls, now), m = money(one);
    return { id, ...c, perDay: days > 0 ? c.held / days : null, showRate: ratio(c.held, c.held + c.noShow), sales: m.sales, closeRate: ratio(m.sales, c.held), grossCents: m.grossCents, cashCents: m.cashCents };
  }).filter(r => r.id !== null || r.booked > 0 || r.sales > 0 || r.cashCents > 0).sort((a, b) => b.grossCents - a.grossCents || b.held - a.held || b.booked - a.booked);
}

export type SdrRow = { id: string | null; talks: number; answerRate: number | null; phoneCalls: number; booked: number; bookRate: number | null; perPhoneCall: number | null; held: number; noShow: number; noShowRate: number | null; sales: number; conversion: number | null; grossCents: number; cashCents: number };
/** Um SDR por linha: os contactos que registou, as calls que marcou e as vendas dos leads que passou. */
export function sdrRows(d: OvData, now = Date.now()): SdrRow[] {
  const ids = new Set<string | null>([...d.calls.map(c => c.sdrId), ...d.sales.map(s => s.sdrId), ...d.contacts.map(c => c.actorId)]);
  return [...ids].map(id => {
    const calls = d.calls.filter(c => c.sdrId === id), sales = d.sales.filter(s => s.sdrId === id);
    const c = callCounts(calls, now), k = contactCounts(id ? d.contacts.filter(x => x.actorId === id) : []);
    const m = money({ sales, installments: d.installments.filter(i => i.sdrId === id) });
    return { id, talks: k.talks, answerRate: ratio(k.answered, k.talks), phoneCalls: k.phoneCalls, booked: c.booked, bookRate: ratio(c.booked, k.answered), perPhoneCall: ratio(c.booked, k.phoneCalls), held: c.held, noShow: c.noShow, noShowRate: ratio(c.noShow, c.held + c.noShow), sales: m.sales, conversion: ratio(m.sales, c.held), grossCents: m.grossCents, cashCents: m.cashCents };
  }).filter(r => r.id !== null ? r.talks + r.booked + r.sales > 0 : r.booked > 0).sort((a, b) => b.booked - a.booked || b.talks - a.talks);
}

const lisbonDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export type DayRow = { day: string; label: string; booked: number; held: number; noShow: number; rescheduled: number; sales: number; cashCents: number; grossCents: number };
export type WeekBlock = { key: string; label: string; days: DayRow[]; total: Omit<DayRow, "day" | "label"> };
const blankDay = () => ({ booked: 0, held: 0, noShow: 0, rescheduled: 0, sales: 0, cashCents: 0, grossCents: 0 });

/**
 * Dia a dia, por semana do mês (1–7, 8–14, 15–21, 22–28, 29–fim), do mais recente para o mais antigo.
 * Só aparecem os dias em que houve alguma coisa. As calls contam no dia da call; o caixa no dia em que entrou.
 */
export function dayByDay(d: OvData, now = Date.now()): WeekBlock[] {
  const days = new Map<string, ReturnType<typeof blankDay>>();
  const at = (iso: string) => { const k = lisbonDay(iso); let r = days.get(k); if (!r) { r = blankDay(); days.set(k, r); } return r; };
  for (const c of d.calls) {
    const r = at(c.at), result = callResult({ call_outcome: c.outcome, status: c.status, call_scheduled_at: c.at }, now);
    r.booked += 1;
    if (result === "held") r.held += 1; else if (result === "noShow") r.noShow += 1; else if (result === "rescheduled") r.rescheduled += 1;
  }
  for (const s of d.sales) { const r = at(s.at); r.sales += 1; r.grossCents += s.grossCents; r.cashCents += s.firstCents; }
  for (const i of d.installments) { const r = at(i.at); r.cashCents += i.cents; if (i.renewal) r.grossCents += i.cents; }
  const weeks = new Map<string, WeekBlock>();
  for (const day of [...days.keys()].sort().reverse()) {
    const [y, m, dd] = day.split("-").map(Number);
    const n = Math.ceil(dd / 7), first = (n - 1) * 7 + 1, last = Math.min(n * 7, new Date(Date.UTC(y, m, 0)).getUTCDate());
    const key = `${day.slice(0, 7)}-${n}`;
    let w = weeks.get(key);
    if (!w) { w = { key, label: `Semana ${n} · ${first}–${last} ${MONTHS[m - 1]}`, days: [], total: blankDay() }; weeks.set(key, w); }
    const r = days.get(day)!;
    w.days.push({ day, label: `${WEEKDAYS[new Date(Date.UTC(y, m - 1, dd, 12)).getUTCDay()]}, ${String(dd).padStart(2, "0")}/${String(m).padStart(2, "0")}`, ...r });
    for (const k of Object.keys(r) as (keyof typeof r)[]) w.total[k] += r[k];
  }
  return [...weeks.values()];
}

/** Dias úteis (segunda a sábado) do período que já passaram, para o "por dia". */
export function workedDays(fromIso: string, toIso: string, now = Date.now()): number {
  const end = Math.min(Date.parse(toIso), now);
  let n = 0;
  for (let t = Date.parse(fromIso); t < end; t += 864e5) if (new Date(t + 432e5).toLocaleDateString("en-US", { timeZone: "Europe/Lisbon", weekday: "short" }) !== "Sun") n++;
  return n;
}

/** Marca um valor como acima ou abaixo da média da coluna (só quando há pelo menos duas pessoas com valor). */
export function againstAverage(values: (number | null)[]): ("up" | "down" | null)[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return values.map(() => null);
  const avg = known.reduce((t, v) => t + v, 0) / known.length;
  return values.map(v => (v === null || v === avg ? null : v > avg ? "up" : "down"));
}

export type OverviewPeriod = "today" | "week" | "lastWeek" | "month" | "lastMonth" | "30" | "custom";
/**
 * Dias (AAAA-MM-DD, Lisboa) de cada período. Ao contrário do Início, "Esta semana" e "Este mês" vão até ao
 * fim da semana e do mês, para as calls por acontecer também aparecerem (como no CRM de referência).
 */
export function periodDays(p: OverviewPeriod, from: string, to: string, now = new Date()): { from: string; to: string } | null {
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
  const [y, m] = today.split("-").map(Number);
  const noon = Date.parse(`${today}T12:00:00Z`);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const ymd = (yy: number, mm: number, dd: number) => iso(Date.UTC(yy, mm - 1, dd, 12));
  if (p === "today") return { from: today, to: today };
  if (p === "week" || p === "lastWeek") {
    const monday = noon - ((new Date(noon).getUTCDay() + 6) % 7) * 864e5 - (p === "lastWeek" ? 7 * 864e5 : 0);
    return { from: iso(monday), to: iso(monday + 6 * 864e5) };
  }
  if (p === "month") return { from: ymd(y, m, 1), to: ymd(y, m + 1, 0) };
  if (p === "lastMonth") return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
  if (p === "30") return { from: iso(noon - 29 * 864e5), to: today };
  return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to ? { from, to } : null;
}

