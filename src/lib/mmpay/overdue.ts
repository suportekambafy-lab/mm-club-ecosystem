/**
 * MMpay — bloqueio do clube por prestação em atraso (pedido do victor, 02/01/2027). Módulo puro.
 * Só bloqueia quem tem a prestação vencida há 7 ou mais dias E o cartão recusado nessa prestação:
 * uma prestação que ninguém tentou cobrar não é culpa do aluno.
 */
import { addBillingInterval, daysUntil, isManualSubscription, type BillingInterval } from "./subscription-rules";

export const OVERDUE_BLOCK_DAYS = 7;

export type OverdueCandidate = {
  status: string;
  next_charge_at: string | null;
  last_charge_at: string | null;
  billing_interval: string;
  billing_interval_count: number;
  charges_count: number;
  total_cycles: number | null;
  viva_initial_order_code: string;
};

/** Data em que a prestação em falta venceu, ou null se não há motivo para bloquear. `failedAt`: recusas dessa prestação. */
export function overdueBlockSince(sub: OverdueCandidate, failedAt: string[], now = new Date()): string | null {
  if (sub.status !== "active" && sub.status !== "past_due") return null;
  if (isManualSubscription(sub.viva_initial_order_code)) return null;
  if (sub.total_cycles != null && sub.charges_count >= sub.total_cycles) return null;
  if (!failedAt.length) return null;
  let due = sub.next_charge_at;
  if (sub.status === "past_due") {
    // Depois de uma recusa automática, next_charge_at passa a ser a próxima tentativa: o vencimento conta-se do último pagamento.
    const firstFail = Math.min(...failedAt.map((d) => Date.parse(d)));
    const expected = sub.last_charge_at ? addBillingInterval(new Date(sub.last_charge_at), sub.billing_interval as BillingInterval, sub.billing_interval_count).getTime() : firstFail;
    due = new Date(Math.max(firstFail, expected)).toISOString();
  }
  return due && daysUntil(due, now) <= -OVERDUE_BLOCK_DAYS ? due : null;
}
