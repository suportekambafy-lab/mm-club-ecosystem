/**
 * Disparos de SMS do Workshop Marca Milionária (IntegraX), pedido do victor, 20/12/2026.
 * Regras puras: textos curtos, contagem de partes e leitura da resposta da IntegraX.
 * A agenda (quando sai cada mensagem) é a mesma do WhatsApp: planWorkshopMessages em whatsapp-rules.ts.
 */
import {
  WORKSHOP_CHECKOUT_URL, WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL, firstName, planWorkshopMessages,
  type MessageContext, type ScheduleInput, type ScheduledMessage, type WaKind,
} from "./whatsapp-rules";

export const SMS_MAX_RETRIES = 4;

/** SMS_KINDS="welcome,live" → só estes tipos saem por SMS. Vazio = todos. */
export function parseSmsKinds(raw: string | undefined): Set<WaKind> {
  const all: WaKind[] = ["welcome", "grupo_lembrete", "prep_3h", "live", "recovery_d0", "recovery_d1"];
  const list = (raw ?? "").split(",").map((x) => x.trim()).filter((x): x is WaKind => (all as string[]).includes(x));
  return new Set(list.length ? list : all);
}

/**
 * Agenda dos SMS: a mesma do WhatsApp, mas as boas-vindas saem logo na inscrição e sempre
 * (no SMS vão com o link do grupo, mesmo quando a sessão tem Grupo VIP). Só os tipos ligados.
 */
export function planSmsMessages(r: ScheduleInput, hasGroup: boolean, kinds: Set<WaKind>): ScheduledMessage[] {
  const rest = planWorkshopMessages(r, hasGroup).filter((m) => m.kind !== "welcome");
  const all: ScheduledMessage[] = [{ kind: "welcome", scheduledFor: new Date(r.createdAt).toISOString() }, ...rest];
  return all.filter((m) => kinds.has(m.kind));
}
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
    // Só ASCII: alguns operadores tratam é/à como Unicode e cobram por partes de 70 (victor, 20/12).
    if (ch.charCodeAt(0) < 128 && (GSM7.includes(ch) || GSM7_EXT.includes(ch))) { out += ch; continue; }
    const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (plain.length === 1 && plain.charCodeAt(0) < 128 && (GSM7.includes(plain) || GSM7_EXT.includes(plain))) { out += plain; continue; }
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

/** Máximo de caracteres por SMS (victor, 20/12: cada SMS só uma parte, 160 caracteres). */
export const SMS_MAX_CHARS = 160;

function gsmLength(text: string): number {
  let n = 0;
  for (const ch of text) n += GSM7_EXT.includes(ch) ? 2 : 1;
  return n;
}

/** Link curto no mmclub.pt que redireciona para o grupo da sessão (a operadora bloqueava chat.whatsapp.com nos SMS). */
export function groupRedirectUrl(sessionAt: string, segment?: "a" | "b" | "c" | null): string {
  return `https://mmclub.pt/api/public/g/${dayMonth(sessionAt).replace("/", "")}${segment ?? ""}`;
}

/** Link do grupo sem "?mode=…" e afins (o convite funciona só com o código). */
export function shortGroupUrl(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})/);
  return m ? `https://chat.whatsapp.com/${m[1]}` : url.split("?")[0]!;
}

/** Primeira versão que cabe em 160 caracteres (da mais completa para a mais curta). */
function fit(variants: string[]): string {
  const clean = variants.map(toGsm7);
  return clean.find((t) => gsmLength(t) <= SMS_MAX_CHARS) ?? clean[clean.length - 1]!.slice(0, SMS_MAX_CHARS);
}

/**
 * Texto do SMS de cada tipo: no máximo 160 caracteres (uma parte), sem acentos fora do GSM-7.
 * Devolve { error } quando falta o link do grupo.
 */
export function smsText(kind: WaKind, c: MessageContext): string | { error: string } {
  const nome = firstName(c.fullName).slice(0, 14);
  const n = nome ? `${nome}, ` : "";
  const lisboa = hourIn(c.sessionAt, "Europe/Lisbon");
  const brasilia = hourIn(c.sessionAt, "America/Sao_Paulo");
  const dia = dayMonth(c.sessionAt);
  const room = c.roomUrl ?? WORKSHOP_ROOM_URL;
  const replay = c.replayUrl ?? WORKSHOP_REPLAY_URL;
  const checkout = c.checkoutUrl ?? WORKSHOP_CHECKOUT_URL;
  switch (kind) {
    case "welcome": {
      // Texto pedido pelo victor (20/12 20:41): boas-vindas, dia e hora da sessão e link do grupo.
      const link = c.groupUrl ? groupRedirectUrl(c.sessionAt, c.groupSegment) : null;
      const g = link ? ` Entra no grupo: ${link}` : ` Sala: ${room}`;
      return fit([
        `MM Club: Bem-vindo(a) ao Workshop Marca Milionária! A tua sessão é dia ${dia} às ${lisboa} (Lisboa).${g}`,
        `MM Club: Bem-vindo(a) ao Workshop Marca Milionária! Sessão: ${dia} às ${lisboa}.${g}`,
        `Bem-vindo(a) ao Workshop Marca Milionária! ${dia} às ${lisboa}.${g}`,
        `Workshop ${dia} ${lisboa}.${g}`,
      ]);
    }
    case "grupo_lembrete":
      if (!c.groupUrl) return { error: "Sem link do Grupo VIP para esta sessão" };
      return fit([
        `MM Club: ${n}já entraste no Grupo VIP do workshop? O link da aula sai lá primeiro: ${groupRedirectUrl(c.sessionAt, c.groupSegment)}`,
        `MM Club: entra no Grupo VIP do workshop: ${groupRedirectUrl(c.sessionAt, c.groupSegment)}`,
      ]);
    case "prep_3h":
      return fit([
        `MM Club: ${n}faltam 3 horas! O Workshop Marca Milionária começa hoje às ${lisboa} (Lisboa) / ${brasilia} (Brasília). Reserva 90 minutos.`,
        `MM Club: ${n}faltam 3 horas! O workshop começa hoje às ${lisboa} (Lisboa) / ${brasilia} (Brasília).`,
      ]);
    case "live":
      return fit([
        `MM Club: ${n}estamos AO VIVO! Entra agora no Workshop Marca Milionária: ${room}`,
        `MM Club: estamos AO VIVO! Entra agora: ${room}`,
      ]);
    case "recovery_d0":
      return fit([
        `MM Club: ${n}a gravação do workshop: ${replay} Vagas abertas: ${checkout}`,
        `MM Club: gravação: ${replay} Vagas: ${checkout}`,
        `MM Club: gravação: ${replay}`,
      ]);
    case "recovery_d1":
      return fit([
        `MM Club: ${n}ontem mostrei como criar a tua loja do zero. Garante a tua vaga com as condições do workshop: ${checkout}`,
        `MM Club: ${n}garante a tua vaga com as condições do workshop: ${checkout}`,
      ]);
  }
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

/** Link de pagamento normal do SMS manual "Vagas abertas". */
export const SMS_VAGAS_CHECKOUT_URL = "https://mmclub.pt/pagar/m8syez5b";

/** Textos prontos do disparo manual (victor, 20/12/2026). {nome} = primeiro nome. */
export const SMS_MANUAL_PRESETS = [
  { id: "comecamos", label: "Começamos em breve", text: `MM Club: {nome}, bem-vindo ao Workshop Marca Milionária! Começamos em poucos minutos. Entra a tempo: ${WORKSHOP_ROOM_URL}` },
  { id: "ao_vivo", label: "Estamos ao vivo", text: `MM Club: {nome}, estamos AO VIVO! O Workshop Marca Milionária já começou. Entra agora: ${WORKSHOP_ROOM_URL}` },
  { id: "vagas", label: "Vagas abertas", text: `MM Club: {nome}, as vagas do Workshop Marca Milionária estão abertas! Garante já a tua: ${SMS_VAGAS_CHECKOUT_URL}` },
] as const;

/** Troca {nome} e deixa o texto em GSM-7 e em 160 caracteres (sem o nome se não couber). */
export function manualSmsText(template: string, fullName: string, roomUrl: string = WORKSHOP_ROOM_URL, checkoutUrl: string | null = null): string {
  // Só troca os dois links normais da oferta: outro link escrito à mão fica como está.
  if (checkoutUrl) template = template.replaceAll(SMS_VAGAS_CHECKOUT_URL, checkoutUrl).replaceAll(WORKSHOP_CHECKOUT_URL, checkoutUrl);
  if (roomUrl !== WORKSHOP_ROOM_URL && template.includes(WORKSHOP_ROOM_URL)) {
    const own = template.replaceAll(WORKSHOP_ROOM_URL, roomUrl);
    const text = manualSmsText(own, fullName);
    // Uma sala com link comprido pode passar dos 160: antes duas partes do que um link cortado.
    return text.includes(roomUrl) ? text : toGsm7(own.replace(/\{nome\},?\s*/g, ""));
  }
  const nome = firstName(fullName).slice(0, 14);
  const withName = toGsm7(template.replace(/\{nome\},?\s*/g, nome ? `${nome}, ` : ""));
  if (gsmLength(withName) <= SMS_MAX_CHARS) return withName;
  const noName = toGsm7(template.replace(/\{nome\},?\s*/g, ""));
  return gsmLength(noName) <= SMS_MAX_CHARS ? noName : noName.slice(0, SMS_MAX_CHARS);
}
