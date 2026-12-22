/**
 * Filtragem dos inscritos do workshop pelo que querem investir (pedido do victor, 22/12/2026).
 * A pergunta aparece logo depois da inscrição; a resposta decide o link da live e do grupo.
 * Regras puras (browser e servidor). A base de dados está em segments.server.ts.
 */
import { sessionDayMonth } from "./session";
import { WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL } from "./whatsapp-rules";

export const WORKSHOP_INVESTMENTS = [
  { id: "nada", label: "Neste momento não posso investir", segment: "a" },
  { id: "ate_300", label: "Até 300 €", segment: "a" },
  { id: "300_1000", label: "De 300 € a 1000 €", segment: "b" },
  { id: "1000_3000", label: "De 1000 € a 3000 €", segment: "c" },
  { id: "mais_3000", label: "Mais de 3000 €", segment: "c" },
] as const;

export type WorkshopInvestmentId = (typeof WORKSHOP_INVESTMENTS)[number]["id"];
export type WorkshopSegment = "a" | "b" | "c";

/** Nomes só para a equipa: nunca aparecem ao inscrito. */
export const WORKSHOP_SEGMENTS: { id: WorkshopSegment; label: string; range: string }[] = [
  { id: "a", label: "Inicial", range: "não pode investir ou até 300 €" },
  { id: "b", label: "Intermédio", range: "300 € a 1000 €" },
  { id: "c", label: "Avançado", range: "mais de 1000 €" },
];

export const INVESTMENT_IDS = WORKSHOP_INVESTMENTS.map((i) => i.id) as [WorkshopInvestmentId, ...WorkshopInvestmentId[]];

export function segmentOf(investment: string | null | undefined): WorkshopSegment | null {
  return WORKSHOP_INVESTMENTS.find((i) => i.id === investment)?.segment ?? null;
}

/** Vale para todas as sessões. */
export const ALL_SESSIONS = "*";

export type SegmentLinkRow = { segment: WorkshopSegment; session_tag: string; room_url: string | null; group_url: string | null };

export type ResolvedLinks = {
  roomUrl: string;
  replayUrl: string;
  /** Link do grupo próprio deste grupo de investimento; null = usa-se o Grupo VIP normal da sessão. */
  groupUrl: string | null;
};

/** A gravação da NovaWebinar é a própria sala com ?teste=1&replay=1; noutros sites fica a gravação normal. */
export function replayUrlFor(roomUrl: string): string {
  try {
    const u = new URL(roomUrl);
    if (!/(^|\.)globalstream\.live$/.test(u.hostname)) return WORKSHOP_REPLAY_URL;
    return `${u.origin}${u.pathname}?teste=1&replay=1`;
  } catch {
    return WORKSHOP_REPLAY_URL;
  }
}

/** Primeiro o link dessa data, depois o de todas as sessões, por fim o normal. */
export function resolveLinks(rows: SegmentLinkRow[], segment: WorkshopSegment | null, sessionDate: string): ResolvedLinks {
  const find = (tag: string) => rows.find((r) => r.segment === segment && r.session_tag === tag);
  const day = segment ? find(sessionDayMonth(sessionDate)) : undefined;
  const all = segment ? find(ALL_SESSIONS) : undefined;
  const room = day?.room_url || all?.room_url || null;
  return {
    roomUrl: room ?? WORKSHOP_ROOM_URL,
    replayUrl: room ? replayUrlFor(room) : WORKSHOP_REPLAY_URL,
    groupUrl: day?.group_url || all?.group_url || null,
  };
}

/** Há algum grupo de WhatsApp próprio nesta sessão? Se sim, vale a pena esperar pela resposta antes das boas-vindas. */
export function hasSegmentGroups(rows: SegmentLinkRow[], sessionDate: string): boolean {
  const tag = sessionDayMonth(sessionDate);
  return rows.some((r) => r.group_url && (r.session_tag === ALL_SESSIONS || r.session_tag === tag));
}

/** Quanto tempo as boas-vindas esperam pela resposta. Sem resposta, seguem com o link normal. */
export const ANSWER_WAIT_MS = 3 * 60_000;

/** Link da live válido: https e curto o suficiente para caber num SMS. */
export function parseRoomUrl(input: string): string | null {
  const t = input.trim();
  if (t.length > 100 || /\s/.test(t)) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" && u.hostname.includes(".") ? t : null;
  } catch {
    return null;
  }
}
