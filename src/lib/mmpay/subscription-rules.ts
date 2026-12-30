/**
 * MMpay — regras das assinaturas (pagamentos recorrentes). Módulo puro.
 * Não há valores, periodicidades nem durações predefinidas: o comercial define tudo.
 */
import { z } from "zod";

export const BILLING_INTERVALS = ["week", "month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];
export const SUBSCRIPTION_STATUSES = ["pending", "active", "past_due", "cancelled", "completed"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Uma cobrança falhada volta a ser tentada até este número de vezes, com 1 dia de intervalo. */
export const MAX_CHARGE_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 24 * 3600_000;

export const subscriptionTermsSchema = z
  .object({
    interval: z.enum(BILLING_INTERVALS),
    intervalCount: z.number().int().min(1).max(24),
    /** null = tempo indeterminado */
    totalCycles: z.number().int().min(1).max(600).nullable(),
  })
  .strict();
export type SubscriptionTerms = z.infer<typeof subscriptionTermsSchema>;

export function addBillingInterval(from: Date, interval: BillingInterval, count: number): Date {
  const d = new Date(from);
  if (interval === "week") d.setUTCDate(d.getUTCDate() + 7 * count);
  else if (interval === "month") {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + count);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  } else d.setUTCFullYear(d.getUTCFullYear() + count);
  return d;
}

/**
 * Divide um valor total em `n` prestações inteiras (cêntimos). Os cêntimos que
 * sobram da divisão ficam nas primeiras prestações: 10 000 em 3 → [3334, 3333, 3333].
 * A soma das prestações é sempre exatamente o total.
 */
export function splitInstallments(totalCents: number, installments: number): number[] {
  const n = Math.max(1, Math.floor(installments));
  const base = Math.floor(totalCents / n);
  const extra = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Valores de cada prestação: usa o plano personalizado (`schedule`) quando é válido
 * (mesmo número de prestações e soma igual ao total); senão divide em partes iguais.
 */
export function installmentAmounts(totalCents: number, cycles: number, schedule?: number[] | null): number[] {
  if (schedule && isValidSchedule(schedule, totalCents, cycles)) return [...schedule];
  return splitInstallments(totalCents, cycles);
}

export function isValidSchedule(schedule: number[], totalCents: number, cycles: number): boolean {
  return (
    schedule.length === cycles &&
    schedule.every((c) => Number.isInteger(c) && c >= 100) &&
    schedule.reduce((a, b) => a + b, 0) === totalCents
  );
}

/** 1.ª prestação fixa; o resto do total é dividido em partes iguais pelas restantes. */
export function firstThenSplit(totalCents: number, cycles: number, firstCents: number): number[] {
  if (cycles <= 1) return [totalCents];
  return [firstCents, ...splitInstallments(totalCents - firstCents, cycles - 1)];
}

export const MAX_REPLAN_INSTALLMENTS = 36;

/**
 * Alterar o plano a meio: o que já foi pago fica como está e só o que falta é dividido de novo.
 * 997 € com 166 € pagos, o resto em 3x → [166, 277, 277, 277]. O total do plano nunca muda.
 */
export function replanInstallments(totalCents: number, paidCents: number[], installments: number): { schedule: number[]; rest: number[] } {
  const left = totalCents - paidCents.reduce((a, b) => a + b, 0);
  if (left <= 0) throw new Error("Este plano já não tem nada por pagar.");
  if (!Number.isInteger(installments) || installments < 1 || installments > MAX_REPLAN_INSTALLMENTS) throw new Error(`O número de prestações tem de ser entre 1 e ${MAX_REPLAN_INSTALLMENTS}.`);
  const rest = splitInstallments(left, installments);
  if (rest.some((c) => c < 100)) throw new Error("Cada prestação tem de ser pelo menos 1 €.");
  return { schedule: [...paidCents, ...rest], rest };
}

/** "3x de 277,00 €"; quando os cêntimos não dividem certo, diz que é aproximado. */
export function installmentsLabel(cents: number[], money: (c: number) => string): string {
  const same = cents.every((c) => c === cents[0]);
  return cents.length === 1 ? `1x de ${money(cents[0])}` : `${cents.length}x de ${same ? "" : "cerca de "}${money(cents[0])}`;
}

/** Depois de `chargesDone` cobranças pagas, a assinatura terminou? */
export function isSubscriptionComplete(chargesDone: number, totalCycles: number | null): boolean {
  return totalCycles != null && chargesDone >= totalCycles;
}

/** Estado e próxima data após uma cobrança paga. */
export function afterPaidCharge(input: {
  chargesDone: number;
  totalCycles: number | null;
  interval: BillingInterval;
  intervalCount: number;
  anchor: Date;
}): { status: "active" | "completed"; nextChargeAt: Date | null } {
  if (isSubscriptionComplete(input.chargesDone, input.totalCycles)) return { status: "completed", nextChargeAt: null };
  return { status: "active", nextChargeAt: addBillingInterval(input.anchor, input.interval, input.intervalCount) };
}

/** Após uma falha: tenta de novo amanhã, ou para de tentar ao fim de MAX_CHARGE_ATTEMPTS. */
export function afterFailedCharge(attempt: number, now: Date): { nextChargeAt: Date | null } {
  return { nextChargeAt: attempt >= MAX_CHARGE_ATTEMPTS ? null : new Date(now.getTime() + RETRY_DELAY_MS) };
}

export function intervalLabel(interval: BillingInterval, count: number): string {
  const one = { week: "semana", month: "mês", year: "ano" }[interval];
  const many = { week: "semanas", month: "meses", year: "anos" }[interval];
  return count === 1 ? `por ${one}` : `a cada ${count} ${many}`;
}

/** Assinaturas adicionadas à mão (sem cartão guardado) levam este prefixo no código do pedido inicial. */
export const MANUAL_SUBSCRIPTION_PREFIX = "manual-";
export const isManualSubscription = (initialOrderCode: string | null | undefined) =>
  Boolean(initialOrderCode?.startsWith(MANUAL_SUBSCRIPTION_PREFIX));

/** Data em que vence a prestação `cycle` (1 = a primeira), contada sempre a partir do início. */
export function cycleDueDate(startedAt: Date, interval: BillingInterval, intervalCount: number, cycle: number): Date {
  return addBillingInterval(startedAt, interval, intervalCount * Math.max(0, cycle - 1));
}

/**
 * Estado de uma assinatura adicionada à mão, com `paidCycles` prestações já pagas.
 * Cada prestação paga fica datada no dia em que vencia (nunca no futuro). Sem cartão guardado o MMpay
 * não cobra sozinho: se a prestação seguinte já venceu, a assinatura nasce "em atraso".
 */
export function manualSubscriptionPlan(input: {
  startedAt: Date;
  interval: BillingInterval;
  intervalCount: number;
  totalCycles: number | null;
  paidCycles: number;
  amountCents: number;
  now: Date;
}): {
  status: "active" | "past_due" | "completed";
  paidDates: Date[];
  nextDueAt: Date | null;
  nextChargeAt: Date | null;
  lastChargeAt: Date | null;
  totalAmountCents: number | null;
  leftCents: number | null;
} {
  const { startedAt, interval, intervalCount, totalCycles, amountCents, now } = input;
  const paid = Math.max(0, totalCycles == null ? input.paidCycles : Math.min(input.paidCycles, totalCycles));
  const paidDates = Array.from({ length: paid }, (_, i) => {
    const due = cycleDueDate(startedAt, interval, intervalCount, i + 1);
    return due.getTime() > now.getTime() ? now : due;
  });
  const totalAmountCents = totalCycles == null ? null : amountCents * totalCycles;
  const base = { paidDates, lastChargeAt: paidDates[paidDates.length - 1] ?? null, totalAmountCents };
  if (isSubscriptionComplete(paid, totalCycles)) return { ...base, status: "completed", nextDueAt: null, nextChargeAt: null, leftCents: 0 };
  const nextDueAt = cycleDueDate(startedAt, interval, intervalCount, paid + 1);
  const overdue = nextDueAt.getTime() <= now.getTime();
  return {
    ...base,
    status: overdue ? "past_due" : "active",
    nextDueAt,
    nextChargeAt: overdue ? null : nextDueAt,
    leftCents: totalAmountCents == null ? null : totalAmountCents - amountCents * paid,
  };
}

/** Dias (de calendário, em Lisboa) até uma data: 0 = hoje, negativo = já passou. */
export function daysUntil(iso: string, now = new Date()): number {
  const day = (d: Date) => Date.parse(`${d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" })}T12:00:00Z`);
  return Math.round((day(new Date(iso)) - day(now)) / 86_400_000);
}

/** "hoje", "amanhã", "em 12 dias", "ontem", "há 3 dias". */
export function dueInLabel(iso: string, now = new Date()): string {
  const d = daysUntil(iso, now);
  if (d === 0) return "hoje";
  if (d === 1) return "amanhã";
  if (d === -1) return "ontem";
  return d > 0 ? `em ${d} dias` : `há ${-d} dias`;
}

