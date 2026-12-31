/**
 * Sinal vs. venda com acesso (victor, 21/12/2026): só vendas a partir de 197 € dão acesso ao MM Club.
 * Um pagamento abaixo disso é um sinal (reserva) e não dá acesso, até o cliente completar os 197 €.
 * Módulo puro: seguro para importar no cliente e no servidor.
 */
export const MIN_ACCESS_SALE_CENTS = 19_700;

/**
 * Links com a adesão completa abaixo dos 197 € (teste de preços do workshop, victor, 25/12/2026: "começa a 149").
 * Quem paga por um destes links recebe acesso; qualquer outro pagamento do mesmo valor continua a ser um sinal.
 */
const FULL_ACCESS_LINK_CODES: readonly string[] = ["wk149mm7"];

export type AccessPayment = { id: string; amountCents: number; paidAt: string | null };
export type AccessLink = {
  billingType: string | null;
  /** Valor total da venda quando é paga em prestações. */
  totalCents: number | null;
  /** Link de um extra (ex.: outro clube): desbloqueia só esse extra, não o MM Club. */
  unlocksFeature: string | null;
  /** Código do link (mmclub.pt/pagar/<código>). */
  code?: string | null;
  /** Tipo escolhido ao criar o link (link-kind.ts). */
  kind?: string | null;
} | null;

/** O que o próprio pagamento decide, sem olhar para outros: extras, prestações e valor. */
export function saleGivesAccess(amountCents: number, link: AccessLink): boolean {
  // Um link de sinal nunca dá acesso, seja qual for o valor (victor, 31/12/2026).
  if (link?.kind === "sinal") return false;
  if (amountCents >= MIN_ACCESS_SALE_CENTS) return true;
  if (link?.unlocksFeature) return true;
  if (link?.code && FULL_ACCESS_LINK_CODES.includes(link.code)) return true;
  // Prestações (ex.: 3x 99 €) contam pelo total da venda; assinaturas sem total definido ficam como estavam.
  if (link?.billingType === "subscription") return link.totalCents == null || link.totalCents >= MIN_ACCESS_SALE_CENTS;
  return false;
}

/**
 * Sinal + resto: soma os pagamentos do mesmo cliente feitos até este, desde o último que deu acesso
 * (uma compra antiga já usada não transforma um sinal novo em acesso).
 */
export function depositsComplete(payment: AccessPayment, others: AccessPayment[], grantedIds: ReadonlySet<string>): boolean {
  const time = (p: AccessPayment) => (p.paidAt ? Date.parse(p.paidAt) : 0);
  const now = time(payment);
  const before = others.filter((p) => p.id !== payment.id && time(p) <= now);
  const lastGranted = Math.max(-1, ...before.filter((p) => grantedIds.has(p.id)).map(time));
  const open = before.filter((p) => !grantedIds.has(p.id) && time(p) > lastGranted);
  return open.reduce((sum, p) => sum + p.amountCents, payment.amountCents) >= MIN_ACCESS_SALE_CENTS;
}
