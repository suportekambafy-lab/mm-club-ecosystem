/**
 * Leitura dos avisos de presença da NovaWebinar (pedido do victor, 13/12/2026).
 * O formato exato do webhook de saída não está documentado, por isso procuramos
 * email, telefone e tipo de evento em qualquer nível do JSON. Puro (sem servidor).
 */

export type AttendancePerson = { email: string | null; phone: string | null; name: string | null };
export type ParsedAttendance = { event: string | null; people: AttendancePerson[]; at: string | null };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_KEYS = /^(e-?mail|email_?address|lead_?email|user_?email|attendee_?email)$/i;
const PHONE_KEYS = /^(phone|phone_?number|telefone|telemovel|telem[oó]vel|celular|whatsapp|mobile|tel)$/i;
const NAME_KEYS = /^(name|nome|full_?name|first_?name)$/i;
const EVENT_KEYS = /^(event|event_?type|evento|type|tipo|action|acao|trigger|topic)$/i;
const TIME_KEYS = /^(joined_?at|entered_?at|timestamp|occurred_?at|created_?at|date|data|time)$/i;
const LIST_KEYS = /^(participants|participantes|attendees|leads|data|items|registrants|inscritos|users)$/i;

/** Eventos que claramente NÃO são presença (inscrição, venda, clique). */
const NOT_ATTENDANCE = /(regist|inscri|signup|sign_up|subscribe|lead_?created|sale|purchase|compra|venda|order|checkout|click|clique|refund|reembolso|cancel)/i;

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return EMAIL_RE.test(e) && e.length <= 320 ? e : null;
}

/** Só dígitos; null se tiver menos de 8. */
export function phoneDigits(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const d = String(v).replace(/\D/g, "").replace(/^00/, "");
  return d.length >= 8 && d.length <= 16 ? d : null;
}

/** Dois telefones são a mesma pessoa se os últimos 9 dígitos coincidirem (com ou sem indicativo). */
export function samePhone(a: string | null, b: string | null): boolean {
  const x = phoneDigits(a); const y = phoneDigits(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const n = Math.min(9, x.length, y.length);
  return n >= 8 && x.slice(-n) === y.slice(-n);
}

function personFrom(obj: Record<string, unknown>): AttendancePerson | null {
  let email: string | null = null; let phone: string | null = null; let name: string | null = null;
  const visit = (o: Record<string, unknown>, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      if (!email && EMAIL_KEYS.test(k)) email = normalizeEmail(v);
      else if (!phone && PHONE_KEYS.test(k)) phone = phoneDigits(v) ? String(v).trim().slice(0, 40) : null;
      else if (!name && NAME_KEYS.test(k) && typeof v === "string") name = v.trim().slice(0, 120) || null;
      else if (v && typeof v === "object" && !Array.isArray(v) && depth < 3) visit(v as Record<string, unknown>, depth + 1);
    }
  };
  visit(obj, 0);
  return email || phone ? { email, phone, name } : null;
}

function findString(obj: unknown, keys: RegExp, depth = 0): string | null {
  if (!obj || typeof obj !== "object" || Array.isArray(obj) || depth > 3) return null;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (keys.test(k) && (typeof v === "string" || typeof v === "number")) return String(v).slice(0, 120);
  }
  for (const v of Object.values(obj as Record<string, unknown>)) {
    const r = findString(v, keys, depth + 1);
    if (r) return r;
  }
  return null;
}

export function parseAttendancePayload(body: unknown): ParsedAttendance {
  const event = findString(body, EVENT_KEYS);
  const rawAt = findString(body, TIME_KEYS);
  const at = rawAt && !Number.isNaN(Date.parse(rawAt)) ? new Date(rawAt).toISOString() : null;
  const people: AttendancePerson[] = [];
  const pushFrom = (o: unknown) => {
    if (o && typeof o === "object" && !Array.isArray(o)) {
      const p = personFrom(o as Record<string, unknown>);
      if (p) people.push(p);
    }
  };
  if (Array.isArray(body)) body.slice(0, 2000).forEach(pushFrom);
  else if (body && typeof body === "object") {
    const lists = Object.entries(body as Record<string, unknown>).filter(([k, v]) => LIST_KEYS.test(k) && Array.isArray(v));
    if (lists.length) lists.forEach(([, v]) => (v as unknown[]).slice(0, 2000).forEach(pushFrom));
    else pushFrom(body);
  }
  // Sem duplicados dentro do mesmo aviso.
  const seen = new Set<string>();
  const unique = people.filter((p) => {
    const key = `${p.email ?? ""}|${phoneDigits(p.phone) ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  return { event, people: unique, at };
}

/** Conta como presença, a não ser que o evento seja claramente outra coisa (inscrição, venda…). */
export function isAttendanceEvent(event: string | null): boolean {
  if (!event) return true;
  return !NOT_ATTENDANCE.test(event);
}

/**
 * Regra do victor (23/12/2026): as "vagas abertas" (ou qualquer link de pagamento) nunca vão para quem não participou.
 * Participar = ter estado na live da própria sessão: de 1 h antes do início até 2 h depois (quando sai a gravação).
 * Quem só viu a gravação não conta. Sem registo de presença, não conta.
 */
export function attendedLive(attendedAt: string | null | undefined, sessionAt: string): boolean {
  if (!attendedAt) return false;
  const at = new Date(attendedAt).getTime();
  const start = new Date(sessionAt).getTime();
  return at >= start - 3600_000 && at <= start + 2 * 3600_000;
}

/** O texto de um disparo manual fala das vagas ou leva um link de pagamento? */
export function isOfferText(text: string): boolean {
  return /\/pagar\/|\bvagas\b|checkout/i.test(text);
}
