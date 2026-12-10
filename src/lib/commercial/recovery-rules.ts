/** Checkouts MMpay abandonados: tentativas sem pagamento, agrupadas por email. */
export type Attempt = { email: string | null; name: string | null; phone: string | null; amount_cents: number; created_at: string; status: string; title: string | null };
/** Quem já comprou (MMpay, Viva, Klarna, Stripe, checkout do site ou venda fechada no Comercial). */
export type Paid = { email?: string | null; phone?: string | null };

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

const norm = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();
/** Telefone comparável: só dígitos, últimos 9 (ignora o indicativo, +351 / 00351 / 351). */
export const phoneKey = (p: string | null | undefined) => { const d = (p ?? "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : ""; };

/**
 * Agrupa tentativas não pagas por email. Fica de fora quem já comprou (pedido do victor, 10/12/2026:
 * "quem já comprou tem que sair da lista"), seja com o mesmo email ou o mesmo telefone, por qualquer
 * link ou meio de pagamento, antes ou depois de abandonar. Ficam também de fora as tentativas com
 * menos de `minAgeMs` (a pessoa ainda pode estar a pagar).
 */
export function groupAbandoned(attempts: Attempt[], paid: Paid[], now: Date, minAgeMs = 30 * 60_000): AbandonedContact[] {
  const paidEmails = new Set<string>(), paidPhones = new Set<string>();
  for (const p of paid) { const e = norm(p.email), ph = phoneKey(p.phone); if (e) paidEmails.add(e); if (ph) paidPhones.add(ph); }
  const phones = new Map<string, Set<string>>();
  const map = new Map<string, AbandonedContact>();
  for (const a of attempts) {
    const email = norm(a.email);
    if (!email || a.status === "paid" || now.getTime() - Date.parse(a.created_at) < minAgeMs) continue;
    const c = map.get(email) ?? { email, name: null, phone: null, attempts: 0, lastAttemptAt: a.created_at, maxAmountCents: 0, products: [] };
    c.attempts += 1;
    const ph = phoneKey(a.phone); if (ph) { const set = phones.get(email) ?? new Set<string>(); set.add(ph); phones.set(email, set); }
    if (a.created_at >= c.lastAttemptAt) { c.lastAttemptAt = a.created_at; c.name = a.name || c.name; c.phone = a.phone || c.phone; }
    else { c.name ||= a.name; c.phone ||= a.phone; }
    c.maxAmountCents = Math.max(c.maxAmountCents, a.amount_cents);
    if (a.title && !c.products.includes(a.title)) c.products.push(a.title);
    map.set(email, c);
  }
  return [...map.values()].filter(c => !paidEmails.has(c.email) && ![...(phones.get(c.email) ?? [])].some(ph => paidPhones.has(ph))).sort((a, b) => b.lastAttemptAt.localeCompare(a.lastAttemptAt));
}
