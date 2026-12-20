/**
 * Disparos de SMS do Workshop Marca Milionária (IntegraX), pedido do victor, 20/12/2026.
 * Regras puras: textos curtos, contagem de partes e leitura da resposta da IntegraX.
 * A agenda (quando sai cada mensagem) é a mesma do WhatsApp: planWorkshopMessages em whatsapp-rules.ts.
 */
import {
  WORKSHOP_CHECKOUT_URL, WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL, firstName, type MessageContext, type WaKind,
} from "./whatsapp-rules";

export const SMS_MAX_RETRIES = 4;
/** Máximo por pedido ao /send-sms/batch (limite da IntegraX: 500). */
export const SMS_BATCH_MAX = 500;

// Caracteres do alfabeto GSM-7 (SMS "normal", 160 por parte). Fora disto o SMS passa a 70 por parte.
const GSM7 = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM7_EXT = "^{}\\[~]|€";

/**
 * Tira acentos que não existem no SMS normal (á, ã, ç, õ…), para cada mensagem caber em menos partes.
 * Mantém os que existem (é, à). Emojis e outros símbolos saem.
 */
export function toGsm7(text: string): string {
  let out = "";
  for (const ch of text) {
    if (GSM7.includes(ch) || GSM7_EXT.includes(ch)) { out += ch; continue; }
    const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (plain.length === 1 && (GSM7.includes(plain) || GSM7_EXT.includes(plain))) { out += plain; continue; }
    if (ch === "–" || ch === "—") { out += "-"; continue; }
    if (ch === "“" || ch === "”") { out += "\""; continue; }
    if (ch === "‘" || ch === "’") { out += "'"; continue; }
  }
  return out.replace(/ {2,}/g, " ").trim();
}

/** Quantas partes de SMS custa um texto (GSM-7: 160 / 153; com outros caracteres: 70 / 67). */
export function smsSegments(text: string): number {
  let gsm = true;
  let units = 0;
  for (const ch of text) {
    if (GSM7.includes(ch)) units += 1;
    else if (GSM7_EXT.includes(ch)) units += 2;
    else { gsm = false; break; }
  }
  if (!gsm) {
    const n = [...text].length;
    return n <= 70 ? 1 : Math.ceil(n / 67);
  }
  return units <= 160 ? 1 : Math.ceil(units / 153);
}

function hourIn(sessionAt: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(sessionAt));
}

function dayMonth(sessionAt: string): string {
  return new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", timeZone: "Europe/Lisbon" }).format(new Date(sessionAt));
}

/** Texto do SMS de cada tipo, já sem acentos fora do GSM-7. Devolve { error } quando falta o link do grupo. */
export function smsText(kind: WaKind, c: MessageContext): string | { error: string } {
  const nome = firstName(c.fullName);
  const ola = nome ? `Olá ${nome}` : "Olá";
  const lisboa = hourIn(c.sessionAt, "Europe/Lisbon");
  const brasilia = hourIn(c.sessionAt, "America/Sao_Paulo");
  let t: string;
  switch (kind) {
    case "welcome":
      t = `MM Club: ${ola}, a tua vaga no Workshop Marca Milionária está confirmada: ${dayMonth(c.sessionAt)} às ${lisboa} (Lisboa) / ${brasilia} (Brasília).${c.groupUrl ? ` Grupo VIP: ${c.groupUrl}` : ""}`;
      break;
    case "grupo_lembrete":
      if (!c.groupUrl) return { error: "Sem link do Grupo VIP para esta sessão" };
      t = `MM Club: ${nome ? `${nome}, j` : "J"}á entraste no Grupo VIP do workshop? O link da aula sai lá primeiro: ${c.groupUrl}`;
      break;
    case "prep_3h":
      t = `MM Club: ${nome ? `${nome}, f` : "F"}altam 3 horas! O Workshop Marca Milionária começa hoje às ${lisboa} (Lisboa) / ${brasilia} (Brasília). Reserva 90 minutos.`;
      break;
    case "live":
      t = `MM Club: ${nome ? `${nome}, e` : "E"}stamos AO VIVO! Entra agora no Workshop Marca Milionária: ${WORKSHOP_ROOM_URL}`;
      break;
    case "recovery_d0":
      t = `MM Club: ${ola}! Se não viste tudo, a gravação do workshop está aqui: ${WORKSHOP_REPLAY_URL} Vagas abertas: ${WORKSHOP_CHECKOUT_URL}`;
      break;
    case "recovery_d1":
      t = `MM Club: ${ola}! Ontem mostrei como criar a tua loja do zero. Garante a tua vaga com as condições do workshop: ${WORKSHOP_CHECKOUT_URL}`;
      break;
  }
  return toGsm7(t);
}

/** Telefone para a IntegraX: E.164 sem "+" (ex.: 351912345678). Devolve null se não parecer um número internacional. */
export function smsPhone(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export type SmsErrorAction = "retry" | "fail";

export function classifySmsError(httpStatus: number): SmsErrorAction {
  if (httpStatus === 0 || httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) return "retry";
  return "fail";
}

/**
 * Ids devolvidos pelo /send-sms/batch, na ordem enviada. A documentação só diz "um messageId por item":
 * aceita as formas mais prováveis ({ data: [...] }, { messages: [...] }, { results: [...] }, [...]).
 */
export function parseBatchIds(json: unknown, count: number): Array<string | null> {
  const pick = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : null);
  const o = (json ?? {}) as Record<string, unknown>;
  const inner = (o.data && typeof o.data === "object" && !Array.isArray(o.data) ? o.data : {}) as Record<string, unknown>;
  const list = pick(json) ?? pick(o.data) ?? pick(o.messages) ?? pick(o.results) ?? pick(o.items) ?? pick(inner.messages) ?? pick(inner.results) ?? pick(o.messageIds) ?? pick(inner.messageIds) ?? [];
  return Array.from({ length: count }, (_, i) => {
    const it = list[i];
    if (typeof it === "string" || typeof it === "number") return String(it);
    if (it && typeof it === "object") {
      const r = it as Record<string, unknown>;
      const id = r.messageId ?? r.message_id ?? r.id ?? r.messageID;
      return id === undefined || id === null ? null : String(id);
    }
    return null;
  });
}

/** Posições recusadas num lote (campo "invalid_indexes" da IntegraX). */
export function parseInvalidIndexes(json: unknown): number[] {
  const o = (json ?? {}) as Record<string, unknown>;
  const raw = o.invalid_indexes ?? (o.data as Record<string, unknown> | undefined)?.invalid_indexes;
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => (typeof x === "object" && x ? Number((x as Record<string, unknown>).index) : Number(x))).filter((n) => Number.isInteger(n) && n >= 0);
}

/** Mensagem de erro legível da resposta da IntegraX. */
export function integraxError(json: unknown, status: number): string {
  const o = (json ?? {}) as Record<string, unknown>;
  const m = o.message ?? o.error_message ?? (typeof o.error === "string" ? o.error : null);
  return (typeof m === "string" && m ? m : `HTTP ${status}`).slice(0, 600);
}
