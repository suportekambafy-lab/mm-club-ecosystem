/** Checkouts MMpay abandonados: tentativas sem pagamento, agrupadas por email. */
export type Attempt = { email: string | null; name: string | null; phone: string | null; amount_cents: number; created_at: string; status: string; title: string | null };
export type Paid = { email: string | null; created_at: string };

export type AbandonedContact = {
  email: string;
  name: string | null;
  phone: string | null;
  attempts: number;
  lastAttemptAt: string;
  maxAmountCents: number;
  products: string[];
};

export const RECOVERY_OUTCOMES = { contactado: "Falei com a pessoa", nao_atendeu: "Não atendeu", vai_comprar: "Vai comprar", sem_interesse: "Sem interesse" } as const;
export type RecoveryOutcome = keyof typeof RECOVERY_OUTCOMES;

const norm = (e: string | null) => (e ?? "").trim().toLowerCase();

/**
 * Agrupa tentativas não pagas por email. Fica de fora quem pagou depois da última tentativa
 * e as tentativas com menos de `minAgeMs` (a pessoa ainda pode estar a pagar).
 */
export function groupAbandoned(attempts: Attempt[], paid: Paid[], now: Date, minAgeMs = 30 * 60_000): AbandonedContact[] {
  const lastPaid = new Map<string, string>();
  for (const p of paid) { const e = norm(p.email); if (e && (!lastPaid.has(e) || p.created_at > lastPaid.get(e)!)) lastPaid.set(e, p.created_at); }
  const map = new Map<string, AbandonedContact>();
  for (const a of attempts) {
    const email = norm(a.email);
    if (!email || a.status === "paid" || now.getTime() - Date.parse(a.created_at) < minAgeMs) continue;
    const c = map.get(email) ?? { email, name: null, phone: null, attempts: 0, lastAttemptAt: a.created_at, maxAmountCents: 0, products: [] };
    c.attempts += 1;
    if (a.created_at >= c.lastAttemptAt) { c.lastAttemptAt = a.created_at; c.name = a.name || c.name; c.phone = a.phone || c.phone; }
    else { c.name ||= a.name; c.phone ||= a.phone; }
    c.maxAmountCents = Math.max(c.maxAmountCents, a.amount_cents);
    if (a.title && !c.products.includes(a.title)) c.products.push(a.title);
    map.set(email, c);
  }
  return [...map.values()].filter(c => { const p = lastPaid.get(c.email); return !p || p < c.lastAttemptAt; }).sort((a, b) => b.lastAttemptAt.localeCompare(a.lastAttemptAt));
}
