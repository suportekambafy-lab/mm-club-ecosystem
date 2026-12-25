/**
 * Filtragem dos inscritos do workshop pelo que querem investir (pedido do victor, 22/12/2026).
 * A pergunta aparece logo depois da inscrição; a resposta decide o link da live e do grupo.
 * Regras puras (browser e servidor). A base de dados está em segments.server.ts.
 */
import { PRICE_TEST_ROOMS, testCheckoutFor, testPriceFor } from "./price-test";
import { sessionDayMonth } from "./session";
import { WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL } from "./whatsapp-rules";

/** Pela ordem em que aparecem na página. "Não posso" fica no fim, para não ser a primeira coisa em que se toca. */
export const WORKSHOP_INVESTMENTS = [
  { id: "ate_300", label: "Até 300 €", segment: "a" },
  { id: "300_1000", label: "De 300 € a 1000 €", segment: "b" },
  { id: "1000_3000", label: "De 1000 € a 3000 €", segment: "c" },
  { id: "mais_3000", label: "Mais de 3000 €", segment: "c" },
  { id: "nada", label: "Neste momento não posso investir", segment: "a" },
] as const;

export type WorkshopInvestmentId = (typeof WORKSHOP_INVESTMENTS)[number]["id"];
export type WorkshopSegment = "a" | "b" | "c";

/**
 * Nomes só para a equipa: nunca aparecem ao inscrito. Salas do victor (23/12/2026): A = maior orçamento, C = menor.
 * Atenção: o id interno é o contrário da letra da sala (c = Sala A). Não trocar os ids: estão guardados
 * nos links da base de dados e nos endereços /api/public/g/DDMMx já enviados por SMS.
 */
export const WORKSHOP_SEGMENTS: { id: WorkshopSegment; label: string; range: string }[] = [
  { id: "c", label: "Sala A", range: "Mais de 1000 €" },
  { id: "b", label: "Sala B", range: "De 300 € a 1000 €" },
  { id: "a", label: "Sala C", range: "Até 300 € ou sem orçamento" },
];

export const INVESTMENT_IDS = WORKSHOP_INVESTMENTS.map((i) => i.id) as [WorkshopInvestmentId, ...WorkshopInvestmentId[]];

export function segmentOf(investment: string | null | undefined): WorkshopSegment | null {
  return WORKSHOP_INVESTMENTS.find((i) => i.id === investment)?.segment ?? null;
}

/** Sala onde a pessoa fica: quem não respondeu recebe os links normais, que são os da Sala A. */
export function roomOf(investment: string | null | undefined): WorkshopSegment {
  return segmentOf(investment) ?? "c";
}

/** Vale para todas as sessões. */
export const ALL_SESSIONS = "*";

/** Linhas "price": a sala de cada preço do teste (session_tag = "149", "197"…), guardada em price-rooms.server.ts. */
export const PRICE_ROOM = "price";

export type SegmentLinkRow = { segment: WorkshopSegment | typeof PRICE_ROOM; session_tag: string; room_url: string | null; replay_url?: string | null; checkout_url?: string | null; group_url: string | null };

export type ResolvedLinks = {
  roomUrl: string;
  replayUrl: string;
  /** Link do grupo próprio deste grupo de investimento; null = usa-se o Grupo VIP normal da sessão. */
  groupUrl: string | null;
  /** Link de pagamento próprio ("vagas abertas"); null = o normal de cada mensagem. */
  checkoutUrl: string | null;
};

/** A gravação da NovaWebinar é a própria sala com ?teste=1&replay=1; noutros sites não se consegue adivinhar (null). */
export function replayUrlFor(roomUrl: string | null | undefined): string | null {
  if (!roomUrl) return null;
  try {
    const u = new URL(roomUrl);
    if (!/(^|\.)globalstream\.live$/.test(u.hostname)) return null;
    return `${u.origin}${u.pathname}?teste=1&replay=1`;
  } catch {
    return null;
  }
}

/** Gravação da sala de um preço: a própria sala com ?replay=1 (links do victor). */
export const priceReplayUrl = (room: string) => `${room}?replay=1`;

/** Sala do preço dessa sessão durante o teste (victor, 25/12/2026: cada preço tem a sua); null = regra normal. */
export function testRoomFor(rows: SegmentLinkRow[], sessionDate: string): string | null {
  const price = testPriceFor(sessionDate);
  if (!price) return null;
  return rows.find((r) => r.segment === PRICE_ROOM && r.session_tag === String(price))?.room_url || PRICE_TEST_ROOMS[price];
}

/** Nas datas do teste ganha a sala do preço, igual para todos. Senão: o link dessa data, o de todas as sessões, o normal. */
export function resolveLinks(rows: SegmentLinkRow[], segment: WorkshopSegment | null, sessionDate: string): ResolvedLinks {
  const find = (tag: string) => rows.find((r) => r.segment === segment && r.session_tag === tag);
  const day = segment ? find(sessionDayMonth(sessionDate)) : undefined;
  const all = segment ? find(ALL_SESSIONS) : undefined;
  const testRoom = testRoomFor(rows, sessionDate);
  const room = testRoom || day?.room_url || all?.room_url || null;
  return {
    roomUrl: room ?? WORKSHOP_ROOM_URL,
    // Salas do teste: a gravação da própria sala. Senão, o replay escrito ganha; sem ele, tenta-se a gravação da sala desse mesmo nível (data, depois todas).
    replayUrl: (testRoom && priceReplayUrl(testRoom)) || day?.replay_url || replayUrlFor(day?.room_url) || all?.replay_url || replayUrlFor(all?.room_url) || WORKSHOP_REPLAY_URL,
    groupUrl: day?.group_url || all?.group_url || null,
    // Nas datas do teste de preços o link é o do dia, igual para todos.
    checkoutUrl: testCheckoutFor(sessionDate) ?? (day?.checkout_url || all?.checkout_url || null),
  };
}

/** Quanto tempo as boas-vindas (SMS e email 1) esperam pela resposta ao orçamento (victor, 23/12/2026: 5 min). */
export const ANSWER_WAIT_MS = 5 * 60_000;

/** Quando saem as boas-vindas: com resposta, logo; sem resposta, 5 min depois da inscrição, com os links da Sala A. */
export function welcomeAt(createdAt: string, answered: boolean): number {
  return new Date(createdAt).getTime() + (answered ? 0 : ANSWER_WAIT_MS);
}

/** O replay pode ser um pouco mais comprido (leva ?teste=1&replay=1). */
export const REPLAY_MAX = 120;

/**
 * Link de pagamento do MMpay, sem ?ref= e afins. Só o MMpay: é assim que se sabe quem já pagou
 * (sai da oferta) e que preço escrever nos emails.
 */
export function parseCheckoutUrl(input: string): string | null {
  const code = checkoutCode(input);
  return code ? `https://mmclub.pt/pagar/${code}` : null;
}

export function checkoutCode(input: string | null | undefined): string | null {
  return input?.trim().match(/^https:\/\/(?:www\.)?mmclub\.pt\/pagar\/([a-z0-9]{4,20})\/?(?:[?#]\S*)?$/)?.[1] ?? null;
}

/** Sala da NovaWebinar (…/w/nome), sem o que vier depois do "?", para nunca enviar um link de teste. Só estas têm gravação previsível. */
export function parsePriceRoom(input: string): string | null {
  const t = input.trim();
  const room = parseRoomUrl(/^https?:\/\//i.test(t) ? t.replace(/^http:/i, "https:") : `https://${t}`, 300);
  if (!room) return null;
  const u = new URL(room);
  const url = `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  return /(^|\.)globalstream\.live$/.test(u.hostname) && /^\/w\/[\w-]+$/.test(new URL(url).pathname) && url.length <= 100 ? url : null;
}

/** Link da live válido: https e curto o suficiente para caber num SMS. */
export function parseRoomUrl(input: string, max = 100): string | null {
  const t = input.trim();
  if (t.length > max || /\s/.test(t)) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" && u.hostname.includes(".") ? t : null;
  } catch {
    return null;
  }
}
