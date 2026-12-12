/**
 * Regras puras do endpoint do agente de voz (CloudTalk) que reenvia o acesso ao MM Club
 * durante a chamada (pedido do victor, 12/12/2026). Sem dependências do servidor, para testes.
 */

export type VoiceStatus =
  | "reenviado"
  | "acesso_inativo"
  | "nao_encontrado"
  | "conta_equipa"
  | "email_invalido"
  | "nao_autorizado"
  | "limite"
  | "erro";

/** Máximo de pedidos por email, por hora. */
export const VOICE_PER_EMAIL_PER_HOUR = 5;
/** Máximo de pedidos por IP, por hora. */
export const VOICE_PER_IP_PER_HOUR = 30;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** trim + minúsculas; null se não for um email válido. */
export function normalizeVoiceEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 6 || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

/** Lê "Authorization: Bearer <token>". */
export function bearerFrom(header: string | null): string | null {
  const m = header?.match(/^\s*Bearer\s+(\S+)\s*$/i);
  return m ? m[1] : null;
}

/** Comparação em tempo constante (não revela quantos caracteres batem certo). */
export function tokenMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 16) return false;
  const enc = new TextEncoder();
  const a = enc.encode(given);
  const b = enc.encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}

/** IP de quem chama, atrás da Vercel. */
export function clientIpFrom(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || headers.get("x-real-ip")?.trim() || "desconhecido").slice(0, 64);
}

/** Estado do acesso a partir das concessões academy.access não revogadas. */
export function hasActiveAccess(grants: { expires_at: string | null }[], now = Date.now()): boolean {
  return grants.some((g) => !g.expires_at || Date.parse(g.expires_at) > now);
}

export const HTTP_STATUS: Record<VoiceStatus, number> = {
  reenviado: 200,
  acesso_inativo: 200,
  nao_encontrado: 200,
  conta_equipa: 200,
  email_invalido: 400,
  nao_autorizado: 401,
  limite: 429,
  erro: 500,
};

export function voiceBody(status: VoiceStatus): { ok: boolean; status: VoiceStatus } {
  return { ok: status === "reenviado", status };
}
