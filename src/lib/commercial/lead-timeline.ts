/**
 * Histórico de um lead, montado a partir dos campos que já existem
 * (aplicação, contactos, call, resultado, fecho, perda), das notas e dos links enviados.
 */
import { CALL_OUTCOME_LABEL, formatSaleAmount } from "@/lib/aplicacao/sale-rules";

export type TimelineKind = "aplicacao" | "contacto" | "call" | "resultado" | "link" | "nota" | "fecho" | "perda";
export type TimelineEvent = { kind: TimelineKind; at: string; title: string; detail?: string };

type Lead = {
  created_at: string;
  classificacao?: string | null;
  status?: string | null;
  last_contact_at?: string | null;
  contact_outcome?: string | null;
  call_booked_at?: string | null;
  call_scheduled_at?: string | null;
  call_outcome?: string | null;
  call_outcome_at?: string | null;
  sale_closed_at?: string | null;
  sale_amount_cents?: number | null;
  lost_reason?: string | null;
  updated_at?: string | null;
  responsavel?: string | null;
};

const CONTACT: Record<string, string> = { contactei: "Contacto feito", atendeu: "Contacto · atendeu", nao_atendeu: "Contacto · não atendeu" };
const WHEN = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function buildLeadTimeline(
  lead: Lead,
  notes: { body: string; created_at: string; author?: string }[] = [],
  links: { title: string; amountCents: number | null; createdAt: string }[] = [],
): TimelineEvent[] {
  const ev: TimelineEvent[] = [];
  ev.push({ kind: "aplicacao", at: lead.created_at, title: `Aplicação recebida${lead.classificacao ? ` · Perfil ${lead.classificacao}` : ""}` });
  if (lead.last_contact_at && lead.contact_outcome) ev.push({ kind: "contacto", at: lead.last_contact_at, title: `Último ${(CONTACT[lead.contact_outcome] ?? "contacto").toLowerCase()}` });
  if (lead.call_booked_at) ev.push({ kind: "call", at: lead.call_booked_at, title: "Call marcada", detail: lead.call_scheduled_at ? `Para ${WHEN.format(new Date(lead.call_scheduled_at))}${lead.responsavel ? ` · com ${lead.responsavel}` : ""}` : undefined });
  if (lead.call_outcome && lead.call_outcome_at) ev.push({ kind: "resultado", at: lead.call_outcome_at, title: `Resultado da call: ${CALL_OUTCOME_LABEL[lead.call_outcome as keyof typeof CALL_OUTCOME_LABEL] ?? lead.call_outcome}` });
  for (const l of links) ev.push({ kind: "link", at: l.createdAt, title: "Link de pagamento enviado", detail: `${l.title}${l.amountCents != null ? ` · ${formatSaleAmount(l.amountCents)}` : ""}` });
  for (const n of notes) ev.push({ kind: "nota", at: n.created_at, title: n.body, detail: n.author });
  if (lead.status === "fechou" && lead.sale_closed_at) ev.push({ kind: "fecho", at: lead.sale_closed_at, title: `Venda fechada${lead.sale_amount_cents != null ? ` · ${formatSaleAmount(lead.sale_amount_cents)}` : ""}` });
  if (lead.status === "perdido") ev.push({ kind: "perda", at: lead.updated_at ?? lead.created_at, title: "Lead perdido", detail: lead.lost_reason ?? undefined });
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

export function formatTimelineWhen(at: string): string {
  return WHEN.format(new Date(at));
}
