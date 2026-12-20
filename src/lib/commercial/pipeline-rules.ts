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
  utm_medium?: string | null;
};

/** Link de pagamento enviado a partir do lead (o mais recente). */
export type LeadProposal = { amountCents: number | null; title: string; createdAt: string };

export const PIPELINE_STAGES = ["novo", "em_contato", "call_marcada", "fechou", "perdido"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const STAGE_LABEL: Record<PipelineStage, string> = {
  novo: "Novo",
  em_contato: "Em contacto",
  call_marcada: "Call marcada",
  fechou: "Fechou",
  perdido: "Perdido",
};

const DAY = 86_400_000;
const LISBON_DATE = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit" });
const LISBON_TIME = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" });

/** Coluna do pipeline: o estado do lead (incompletos ficam de fora). */
export function pipelineStage(lead: PipelineLead): PipelineStage | null {
  return (PIPELINE_STAGES as readonly string[]).includes(lead.status) ? (lead.status as PipelineStage) : null;
}

/**
 * Colunas do Kanban no formato do CRM de referência (pedido do Victor, 11/12/2026):
 * Novo lead | Em contacto | Call marcada | Call realizada | Venda concluída | No-show | Sinal | Follow-up | Perdido.
 * O estado gravado do lead continua a ser um dos cinco de PIPELINE_STAGES; as colunas a mais saem do que
 * já existe: o resultado da call, um pagamento MMpay do cliente antes do fecho e um link de pagamento enviado.
 */
export const BOARD_STAGES = ["novo", "em_contato", "call_marcada", "call_realizada", "venda", "no_show", "sinal", "follow_up", "perdido"] as const;
export type BoardStage = (typeof BOARD_STAGES)[number];

export const BOARD_LABEL: Record<BoardStage, string> = {
  novo: "Novo lead",
  em_contato: "Em contacto",
  call_marcada: "Call marcada",
  call_realizada: "Call realizada",
  venda: "Venda concluída",
  no_show: "No-show",
  sinal: "Sinal",
  follow_up: "Follow-up",
  perdido: "Perdido",
};

/** Pagamento MMpay já feito por um lead que ainda não foi fechado. */
/** Pagamento MMpay do lead depois de entrar. `commercial`: veio de um link de closer ou foi marcado como venda do Comercial. */
export type LeadPayment = { amountCents: number; paidAt: string; commercial?: boolean };

/** Coluna do Kanban onde o lead aparece. */
export function boardStage(lead: PipelineLead, proposal?: LeadProposal | null, payment?: LeadPayment | null): BoardStage | null {
  const stage = pipelineStage(lead);
  if (!stage) return null;
  if (stage === "fechou") return "venda";
  if (stage === "perdido") return "perdido";
  // Já pagou ao Comercial e o lead ainda não foi fechado. Uma compra direta (lives) não mexe na coluna.
  if (payment?.commercial) return "sinal";
  if (stage === "call_marcada" && lead.call_outcome === "faltou") return "no_show";
  const held = stage === "call_marcada" && lead.call_outcome === "realizada";
  // Link de pagamento enviado e ainda por pagar, depois do contacto ou da call.
  if (proposal && !lead.sale_payment_id && (held || stage === "em_contato")) return "follow_up";
  if (held) return "call_realizada";
  return stage;
}

/** Há quanto tempo: "agora", "30 min", "4 h", "2 dias", "mais de 30 d". */
export function timeAgo(iso: string, now = Date.now()): string {
  const ms = Math.max(0, now - Date.parse(iso));
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  if (d > 30) return "mais de 30 d";
  return d === 1 ? "1 dia" : `${d} dias`;
}

/** Dia e hora em Lisboa: "11/12, 08:30". */
export function dayAndTime(iso: string): string {
  const at = new Date(iso);
  return `${LISBON_DATE.format(at)}, ${LISBON_TIME.format(at)}`;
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
  const stage = pipelineStage(lead);
  const idle = idleDays(lead, now);
  if (stage === "fechou") return { label: lead.sale_closed_at ? `Pago a ${LISBON_DATE.format(new Date(lead.sale_closed_at))}` : "Venda fechada", late: false };
  if (stage === "perdido") return { label: "Lead perdido", late: false };
  const callAhead = stage === "call_marcada" && lead.call_scheduled_at && Date.parse(lead.call_scheduled_at) > now;
  if (proposal && !lead.sale_payment_id && !callAhead) return idle >= 2 ? { label: `Link sem pagamento há ${idle} dias`, late: true } : { label: "Link enviado · aguarda pagamento", late: false };
  if (stage === "call_marcada" && lead.call_outcome === "faltou") return { label: "Faltou à call · remarcar", late: true };
  if (stage === "call_marcada" && lead.call_outcome === "realizada") return idle >= 2 ? { label: `Call feita há ${idle} dias · dar seguimento`, late: true } : { label: "Call feita · fechar venda ou enviar link", late: false };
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
      const stage = pipelineStage(lead);
      return (stage === "novo" || stage === "em_contato" || stage === "call_marcada") && nextAction(lead, proposal, now).late;
    }
  }
}

export function initials(name?: string | null): string {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "MM";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Origem legível do lead. */
/** De onde veio um lead registado à mão no Pipeline (guardado em leads.utm_medium, com utm_source = "manual"). */
export const MANUAL_LEAD_ORIGINS = [
  ["instagram", "Instagram (DM)"],
  ["whatsapp", "WhatsApp"],
  ["indicacao", "Indicação"],
  ["telefone", "Chamada"],
  ["evento", "Evento / presencial"],
  ["outro", "Outro"],
] as const;
export type ManualLeadOrigin = (typeof MANUAL_LEAD_ORIGINS)[number][0];

export function leadSource(lead: PipelineLead): string {
  const s = String(lead.utm_source ?? "").trim();
  if (!s) return "Aplicação";
  if (s.toLowerCase() === "manual") {
    const origin = MANUAL_LEAD_ORIGINS.find(([k]) => k === String(lead.utm_medium ?? "").trim())?.[1];
    return origin ? `Manual · ${origin}` : "Criado pela equipa";
  }
  const pretty: Record<string, string> = { ig: "Instagram", instagram: "Instagram", fb: "Facebook", facebook: "Facebook", yt: "YouTube", youtube: "YouTube", google: "Google", tiktok: "TikTok" };
  return `Aplicação · ${pretty[s.toLowerCase()] ?? s}`;
}

/** Dias que um lead perdido fica no Kanban. Depois sai do quadro, mas continua na Lista e nos números. */
export const LOST_VISIBLE_DAYS = 5;
/** Lead perdido há mais de 5 dias (pela última alteração): já não aparece na coluna Perdido do Kanban. */
export function lostLongAgo(lead: { status?: string | null; updated_at?: string | null; created_at?: string | null }, now = Date.now()): boolean {
  if (lead.status !== "perdido") return false;
  const at = Date.parse(String(lead.updated_at ?? lead.created_at ?? ""));
  return Number.isFinite(at) && now - at > LOST_VISIBLE_DAYS * 86_400_000;
}

