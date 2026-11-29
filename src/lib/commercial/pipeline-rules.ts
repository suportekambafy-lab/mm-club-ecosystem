/**
 * Regras do pipeline do CRM comercial: etapa visível de cada lead, próxima ação,
 * dias parado e vistas guardadas. Tudo calculado a partir dos dados que já existem.
 */

export type PipelineLead = {
  id: string;
  nome?: string | null;
  status: string;
  classificacao?: string | null;
  created_at: string;
  updated_at?: string | null;
  last_contact_at?: string | null;
  contact_outcome?: string | null;
  call_scheduled_at?: string | null;
  call_outcome?: string | null;
  sale_amount_cents?: number | null;
  sale_closed_at?: string | null;
  sale_payment_id?: string | null;
  responsavel_id?: string | null;
  utm_source?: string | null;
};

/** Link de pagamento enviado a partir do lead (o mais recente). */
export type LeadProposal = { amountCents: number | null; title: string; createdAt: string };

export const PIPELINE_STAGES = ["novo", "em_contato", "call_marcada", "proposta", "fechou", "perdido"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const STAGE_LABEL: Record<PipelineStage, string> = {
  novo: "Novo",
  em_contato: "Em contacto",
  call_marcada: "Call marcada",
  proposta: "Proposta enviada",
  fechou: "Fechou",
  perdido: "Perdido",
};

const DAY = 86_400_000;
const LISBON_DATE = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit" });
const LISBON_TIME = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" });

/** "Proposta enviada" = há um link MMpay do lead por pagar e o lead ainda está aberto. */
export function pipelineStage(lead: PipelineLead, proposal?: LeadProposal | null, now = Date.now()): PipelineStage | null {
  if (lead.status === "incompleto") return null;
  if (lead.status === "fechou" || lead.status === "perdido" || lead.status === "novo") return lead.status;
  if (proposal && !lead.sale_payment_id && (lead.status === "em_contato" || lead.status === "call_marcada")) {
    // Uma call ainda por acontecer continua a ser a etapa principal.
    if (lead.status === "call_marcada" && lead.call_scheduled_at && Date.parse(lead.call_scheduled_at) > now) return "call_marcada";
    return "proposta";
  }
  if (lead.status === "em_contato" || lead.status === "call_marcada") return lead.status;
  return null;
}

/** Última atividade conhecida do lead. */
export function lastActivityAt(lead: PipelineLead): string {
  return [lead.last_contact_at, lead.updated_at, lead.created_at].filter((v): v is string => Boolean(v)).sort().at(-1) ?? lead.created_at;
}

/** Dias inteiros sem atividade. */
export function idleDays(lead: PipelineLead, now = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(lastActivityAt(lead))) / DAY));
}

/** Valor do negócio: o fechado, senão o do link enviado. */
export function dealValueCents(lead: PipelineLead, proposal?: LeadProposal | null): number | null {
  if (lead.status === "fechou") return lead.sale_amount_cents ?? null;
  return proposal?.amountCents ?? null;
}

export type NextAction = { label: string; late: boolean };

/** O que a equipa deve fazer a seguir com este lead. */
export function nextAction(lead: PipelineLead, proposal: LeadProposal | null | undefined, now = Date.now()): NextAction {
  const stage = pipelineStage(lead, proposal, now);
  const idle = idleDays(lead, now);
  if (stage === "fechou") return { label: lead.sale_closed_at ? `Pago a ${LISBON_DATE.format(new Date(lead.sale_closed_at))}` : "Venda fechada", late: false };
  if (stage === "perdido") return { label: "Lead perdido", late: false };
  if (stage === "proposta") return idle >= 2 ? { label: `Link sem pagamento há ${idle} dias`, late: true } : { label: "Link enviado · aguarda pagamento", late: false };
  if (stage === "call_marcada" && lead.call_scheduled_at) {
    const at = new Date(lead.call_scheduled_at);
    if (at.getTime() < now && !lead.call_outcome) return { label: "Registar resultado da call", late: true };
    const sameDay = LISBON_DATE.format(at) === LISBON_DATE.format(new Date(now));
    return { label: `Call ${sameDay ? "hoje" : LISBON_DATE.format(at)} às ${LISBON_TIME.format(at)}`, late: false };
  }
  if (lead.contact_outcome === "nao_atendeu") return { label: "Não atendeu · tentar de novo", late: idle >= 1 };
  if (stage === "novo" && !lead.contact_outcome) return idle >= 1 ? { label: `Sem contacto há ${idle} ${idle === 1 ? "dia" : "dias"}`, late: true } : { label: "Fazer o primeiro contacto", late: false };
  if (stage === "em_contato" || stage === "novo") return idle >= 3 ? { label: `Parado há ${idle} dias · marcar call`, late: true } : { label: "Marcar call", late: false };
  return { label: "—", late: false };
}

export type SavedView = "todos" | "meus" | "perfil_a" | "calls_semana" | "parados";
export const SAVED_VIEWS: [SavedView, string][] = [
  ["todos", "Todos"],
  ["meus", "Os meus leads"],
  ["perfil_a", "Perfil A sem contacto"],
  ["calls_semana", "Calls desta semana"],
  ["parados", "Parados"],
];

export function matchesView(view: SavedView, lead: PipelineLead, me: string, proposal?: LeadProposal | null, now = Date.now()): boolean {
  switch (view) {
    case "todos": return true;
    case "meus": return lead.responsavel_id === me;
    case "perfil_a": return lead.classificacao === "A" && !lead.contact_outcome && lead.status === "novo";
    case "calls_semana": {
      if (lead.status !== "call_marcada" || !lead.call_scheduled_at) return false;
      const t = Date.parse(lead.call_scheduled_at);
      return t >= now - DAY && t <= now + 7 * DAY;
    }
    case "parados": {
      const stage = pipelineStage(lead, proposal, now);
      return (stage === "novo" || stage === "em_contato" || stage === "proposta") && nextAction(lead, proposal, now).late;
    }
  }
}

export function initials(name?: string | null): string {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "MM";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Origem legível do lead. */
export function leadSource(lead: PipelineLead): string {
  const s = String(lead.utm_source ?? "").trim();
  if (!s) return "Aplicação";
  const pretty: Record<string, string> = { ig: "Instagram", instagram: "Instagram", fb: "Facebook", facebook: "Facebook", yt: "YouTube", youtube: "YouTube", google: "Google", tiktok: "TikTok" };
  return `Aplicação · ${pretty[s.toLowerCase()] ?? s}`;
}
