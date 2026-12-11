/** Desempenho comercial: calls marcadas num período e o que aconteceu a cada uma. */
export type BookedLead = {
  call_scheduled_by: string | null;
  responsavel_id: string | null;
  call_outcome: string | null;
  status: string;
  sale_amount_cents: number | null;
  /** Data e hora da call. Sem ela, uma call sem resultado conta como "sem resultado". */
  call_scheduled_at?: string | null;
};
export type CreatedLead = { utm_campaign: string | null; utm_source: string | null; call_booked_at: string | null; status: string; sale_amount_cents: number | null };

export type PersonStats = {
  id: string | null;
  calls: number;
  held: number;
  noShow: number;
  rescheduled: number;
  /** Sem resultado: a call já passou e ninguém registou o que aconteceu. */
  pending: number;
  /** Por acontecer: a call ainda não chegou. */
  upcoming: number;
  sales: number;
  revenueCents: number;
  showRate: number | null;
  closeRate: number | null;
};
export type CampaignStats = { campaign: string; leads: number; calls: number; sales: number; revenueCents: number; callRate: number | null; saleRate: number | null };

const rate = (a: number, b: number) => (b > 0 ? a / b : null);

function blank(id: string | null): PersonStats {
  return { id, calls: 0, held: 0, noShow: 0, rescheduled: 0, pending: 0, upcoming: 0, sales: 0, revenueCents: 0, showRate: null, closeRate: null };
}

export type CallResult = "held" | "noShow" | "rescheduled" | "pending" | "upcoming";
/**
 * O que aconteceu a uma call, com a mesma regra em todo o Comercial (Início, Números da equipa, Agenda):
 * realizada (ou o lead fechou venda), faltou, remarcada, por acontecer (ainda não chegou a hora) ou sem resultado.
 */
export function callResult(l: Pick<BookedLead, "call_outcome" | "status" | "call_scheduled_at">, now = Date.now()): CallResult {
  if (l.call_outcome === "realizada" || l.status === "fechou") return "held";
  if (l.call_outcome === "faltou") return "noShow";
  if (l.call_outcome === "remarcada") return "rescheduled";
  return l.call_scheduled_at && Date.parse(l.call_scheduled_at) > now ? "upcoming" : "pending";
}

/** Totais das calls: agendadas = realizadas + faltas + remarcadas + sem resultado + por acontecer. */
export function callTotals(leads: Pick<BookedLead, "call_outcome" | "status" | "call_scheduled_at">[], now = Date.now()) {
  const t = { calls: leads.length, held: 0, noShow: 0, rescheduled: 0, pending: 0, upcoming: 0 };
  for (const l of leads) t[callResult(l, now)] += 1;
  return t;
}

/**
 * Troca as vendas contadas pelos leads pelas vendas do Comercial (as mesmas da página Vendas),
 * para o faturamento por pessoa bater com o resto. Quem vendeu sem ter calls no período também aparece.
 */
export function withCommercialSales(stats: PersonStats[], sales: { personId: string | null; cents: number }[], includeUnassigned: boolean): PersonStats[] {
  const map = new Map<string | null, PersonStats>(stats.map(s => [s.id, { ...s, sales: 0, revenueCents: 0 }]));
  for (const sale of sales) {
    if (!sale.personId && !includeUnassigned) continue;
    const s = map.get(sale.personId) ?? blank(sale.personId);
    s.sales += 1; s.revenueCents += sale.cents;
    map.set(sale.personId, s);
  }
  return [...map.values()].map(s => ({ ...s, closeRate: rate(s.sales, s.held) })).sort((a, b) => b.revenueCents - a.revenueCents || b.calls - a.calls);
}

/** Uma venda conta como call realizada mesmo sem resultado registado. */
export function personStats(leads: BookedLead[], key: "call_scheduled_by" | "responsavel_id", now = Date.now()): PersonStats[] {
  const map = new Map<string | null, PersonStats>();
  for (const l of leads) {
    const id = l[key];
    const s = map.get(id) ?? blank(id);
    s.calls += 1;
    const sold = l.status === "fechou";
    if (sold) { s.sales += 1; s.revenueCents += l.sale_amount_cents ?? 0; }
    s[callResult(l, now)] += 1;
    map.set(id, s);
  }
  return [...map.values()].map(s => ({ ...s, showRate: rate(s.held, s.held + s.noShow), closeRate: rate(s.sales, s.held) })).sort((a, b) => b.revenueCents - a.revenueCents || b.calls - a.calls);
}

export function campaignStats(leads: CreatedLead[]): CampaignStats[] {
  const map = new Map<string, CampaignStats>();
  for (const l of leads) {
    const campaign = l.utm_campaign?.trim() || (l.utm_source?.trim() ? `(${l.utm_source.trim()})` : "Sem campanha");
    const s = map.get(campaign) ?? { campaign, leads: 0, calls: 0, sales: 0, revenueCents: 0, callRate: null, saleRate: null };
    s.leads += 1;
    if (l.call_booked_at) s.calls += 1;
    if (l.status === "fechou") { s.sales += 1; s.revenueCents += l.sale_amount_cents ?? 0; }
    map.set(campaign, s);
  }
  return [...map.values()].map(s => ({ ...s, callRate: rate(s.calls, s.leads), saleRate: rate(s.sales, s.leads) })).sort((a, b) => b.revenueCents - a.revenueCents || b.leads - a.leads);
}

export function lostReasons(rows: { lost_reason: string | null }[]): { reason: string; count: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) { const k = r.lost_reason?.trim() || "Sem motivo registado"; map.set(k, (map.get(k) ?? 0) + 1); }
  return [...map.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

export const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

/** CSV que o Excel em português abre bem: separador ";" e BOM UTF-8. */
export function toExcelCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + rows.map(r => r.map(cell).join(";")).join("\r\n");
}
