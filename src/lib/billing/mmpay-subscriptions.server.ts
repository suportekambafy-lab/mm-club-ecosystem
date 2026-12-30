/**
 * MMpay — motor de assinaturas. O MM Club gere o ciclo; a Viva só processa as cobranças.
 * Garantias contra duplicação:
 *  - ativação: UNIQUE(viva_initial_order_code) → repetir o webhook/retorno não cria 2 assinaturas;
 *  - cobranças: claim atómico (locked_until + SKIP LOCKED) e índice único de 1 cobrança
 *    "processing|paid" por ciclo → dois jobs nunca cobram o mesmo ciclo.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  afterFailedCharge,
  afterPaidCharge,
  cycleDueDate,
  installmentAmounts,
  isManualSubscription,
  manualSubscriptionPlan,
  replanInstallments,
  MANUAL_SUBSCRIPTION_PREFIX,
  type BillingInterval,
} from "@/lib/mmpay/subscription-rules";
import type { MmpayLinkRow } from "./mmpay.server";

export async function activateSubscriptionFromFirstPayment(input: {
  link: MmpayLinkRow;
  orderCode: string;
  transactionId: string | null;
  email: string;
  name: string | null;
  phone: string | null;
  amountCents: number;
}): Promise<void> {
  const { link } = input;
  const interval = link.billing_interval as BillingInterval;
  const count = link.billing_interval_count ?? 1;
  const now = new Date();
  const next = afterPaidCharge({ chargesDone: 1, totalCycles: link.total_cycles, interval, intervalCount: count, anchor: now });
  const { data: sub, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .insert({
      link_id: link.id,
      product_title: link.title,
      customer_email: input.email,
      customer_name: input.name,
      customer_phone: input.phone,
      amount_cents: input.amountCents,
      billing_interval: interval,
      billing_interval_count: count,
      total_cycles: link.total_cycles,
      total_amount_cents: link.total_amount_cents,
      installment_schedule_cents: link.installment_schedule_cents ?? null,
      charges_count: 1,
      status: next.status,
      started_at: now.toISOString(),
      last_charge_at: now.toISOString(),
      next_charge_at: next.nextChargeAt?.toISOString() ?? null,
      completed_at: next.status === "completed" ? now.toISOString() : null,
      viva_initial_order_code: input.orderCode,
      viva_initial_transaction_id: input.transactionId,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return; // já ativada (webhook + retorno)
    throw new Error(error.message);
  }
  await supabaseAdmin.from("mmpay_subscription_charges").insert({
    subscription_id: sub.id,
    cycle_number: 1,
    attempt: 1,
    amount_cents: input.amountCents,
    status: "paid",
    viva_transaction_id: input.transactionId,
    viva_order_code: input.orderCode,
    finished_at: now.toISOString(),
  });
}

type SubRow = {
  id: string;
  product_title: string;
  amount_cents: number;
  billing_interval: string;
  billing_interval_count: number;
  total_cycles: number | null;
  total_amount_cents: number | null;
  installment_schedule_cents: number[] | null;
  charges_count: number;
  status: string;
  failed_attempts: number;
  next_charge_at: string | null;
  viva_initial_transaction_id: string | null;
  started_at?: string | null;
};

async function chargeOne(sub: SubRow, overrideCents?: number, manual = false): Promise<"paid" | "failed" | "skipped"> {
  const cycle = sub.charges_count + 1;
  const baseAttempt = sub.failed_attempts + 1;
  const release = (patch: Record<string, unknown>) =>
    supabaseAdmin
      .from("mmpay_subscriptions")
      .update({ ...patch, locked_until: null, updated_at: new Date().toISOString() } as never)
      .eq("id", sub.id);

  // Cancelada ou concluída entretanto? Nunca cobrar.
  if (sub.status !== "active" && sub.status !== "past_due") {
    await release({});
    return "skipped";
  }
  if (!sub.viva_initial_transaction_id) {
    await release({ status: "past_due", next_charge_at: null });
    return "failed";
  }

  // Valor deste ciclo: com total + prestações, cada ciclo cobra a sua fatia exata
  // (os cêntimos que sobram da divisão ficam nas primeiras prestações).
  const cycleCents = overrideCents ?? (
    sub.total_amount_cents && sub.total_cycles
      ? installmentAmounts(sub.total_amount_cents, sub.total_cycles, sub.installment_schedule_cents)[cycle - 1] ?? sub.amount_cents
      : sub.amount_cents);

  // Tentativas manuais falhadas não sobem failed_attempts: numera a partir da última tentativa registada do ciclo.
  const { data: prev } = await supabaseAdmin
    .from("mmpay_subscription_charges")
    .select("attempt")
    .eq("subscription_id", sub.id)
    .eq("cycle_number", cycle)
    .order("attempt", { ascending: false })
    .limit(1);
  const attempt = Math.max(baseAttempt, ((prev?.[0]?.attempt as number | undefined) ?? 0) + 1);

  // Reserva o ciclo antes de falar com a Viva. Se já há cobrança paga/em curso, não repete.
  const { data: charge, error: claimErr } = await supabaseAdmin
    .from("mmpay_subscription_charges")
    .insert({ subscription_id: sub.id, cycle_number: cycle, attempt, amount_cents: cycleCents, status: "processing" })
    .select("id")
    .single();
  if (claimErr) {
    await release({});
    return "skipped";
  }

  const { chargeVivaRecurring } = await import("./viva.server");
  const res = await chargeVivaRecurring({
    initialTransactionId: sub.viva_initial_transaction_id,
    amountCents: cycleCents,
    description: `${sub.product_title} — cobrança ${cycle}`,
  });
  const now = new Date();

  if (res.ok) {
    await supabaseAdmin
      .from("mmpay_subscription_charges")
      .update({ status: "paid", viva_transaction_id: res.transactionId, finished_at: now.toISOString() })
      .eq("id", charge.id);
    const next = afterPaidCharge({
      chargesDone: cycle,
      totalCycles: sub.total_cycles,
      interval: sub.billing_interval as BillingInterval,
      intervalCount: sub.billing_interval_count,
      anchor: sub.next_charge_at ? new Date(sub.next_charge_at) : now,
    });
    await release({
      charges_count: cycle,
      failed_attempts: 0,
      status: next.status,
      last_charge_at: now.toISOString(),
      next_charge_at: next.nextChargeAt?.toISOString() ?? null,
      completed_at: next.status === "completed" ? now.toISOString() : null,
    });
    return "paid";
  }

  await supabaseAdmin
    .from("mmpay_subscription_charges")
    .update({ status: "failed", error: res.error, finished_at: now.toISOString() })
    .eq("id", charge.id);
  // Cobrança manual recusada: não mexe no calendário nem no estado da assinatura.
  if (manual) {
    await release({});
    return "failed";
  }
  const retry = afterFailedCharge(attempt, now);
  await release({ status: "past_due", failed_attempts: attempt, next_charge_at: retry.nextChargeAt?.toISOString() ?? null });
  return "failed";
}

/** Executado pelo agendador: cobra as assinaturas vencidas. */
export async function runDueSubscriptionCharges(limit = 20) {
  const { data, error } = await supabaseAdmin.rpc("mmpay_claim_due_subscriptions", { _limit: limit });
  if (error) throw new Error(error.message);
  const out = { paid: 0, failed: 0, skipped: 0 };
  for (const sub of (data ?? []) as SubRow[]) out[await chargeOne(sub)]++;
  return out;
}

export async function listSubscriptions() {
  const { data, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .select("id,product_title,customer_email,customer_name,customer_phone,amount_cents,currency,billing_interval,billing_interval_count,total_cycles,total_amount_cents,installment_schedule_cents,charges_count,status,started_at,next_charge_at,last_charge_at,completed_at,cancelled_at,cancel_reason,viva_initial_order_code")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  // O que já entrou de cada assinatura: a soma das cobranças pagas (inclui valores manuais e marcadas à mão).
  const paidBySub = new Map<string, number>();
  const ids = (data ?? []).map(s => s.id);
  for (let i = 0; i < ids.length; i += 150) {
    const { data: paid, error: paidErr } = await supabaseAdmin.from("mmpay_subscription_charges").select("subscription_id, amount_cents").eq("status", "paid").in("subscription_id", ids.slice(i, i + 150)).limit(5000);
    if (paidErr) throw new Error(paidErr.message);
    for (const c of paid ?? []) paidBySub.set(c.subscription_id, (paidBySub.get(c.subscription_id) ?? 0) + c.amount_cents);
  }
  return (data ?? []).map(({ viva_initial_order_code, installment_schedule_cents, ...s }) => {
    const manual = isManualSubscription(viva_initial_order_code);
    const paid_cents = paidBySub.get(s.id) ?? 0;
    // Só se sabe o que falta nos planos com fim definido e ainda em curso.
    const total_cents = s.total_cycles ? s.total_amount_cents ?? s.amount_cents * s.total_cycles : null;
    const left_cents = total_cents != null && (s.status === "active" || s.status === "past_due") ? Math.max(0, total_cents - paid_cents) : total_cents != null ? 0 : null;
    // Adicionada à mão e em atraso: não há cobrança automática marcada, mostra-se a data em que a prestação vencia.
    const overdueSince = manual && s.status === "past_due" && !s.next_charge_at && s.started_at
      ? cycleDueDate(new Date(s.started_at), s.billing_interval as BillingInterval, s.billing_interval_count, s.charges_count + 1).toISOString()
      : null;
    // Planos com prestações diferentes entre si (1.ª à parte ou plano alterado a meio): o valor da próxima.
    const uneven_next_cents = installment_schedule_cents && total_cents != null && s.total_cycles
      ? installmentAmounts(total_cents, s.total_cycles, installment_schedule_cents)[s.charges_count] ?? s.amount_cents : null;
    return { ...s, manual, uneven: Boolean(installment_schedule_cents), uneven_next_cents, paid_cents, total_cents, left_cents, next_charge_at: s.next_charge_at ?? overdueSince };
  });
}

export async function listSubscriptionCharges(subscriptionId: string) {
  const { data, error } = await supabaseAdmin
    .from("mmpay_subscription_charges")
    .select("id,cycle_number,attempt,amount_cents,status,viva_transaction_id,error,created_at,finished_at")
    .eq("subscription_id", subscriptionId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * Cobrança manual antecipada (comercial): cobra já a próxima prestação, com o
 * valor previsto ou um valor manual. Reserva a assinatura com locked_until para
 * nunca correr em paralelo com o agendador; o calendário seguinte mantém-se.
 */
export async function chargeSubscriptionNow(id: string, overrideCents?: number) {
  const now = new Date();
  const { data, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .update({ locked_until: new Date(now.getTime() + 5 * 60_000).toISOString() } as never)
    .eq("id", id)
    .in("status", ["active", "past_due"])
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select("id,product_title,amount_cents,billing_interval,billing_interval_count,total_cycles,total_amount_cents,installment_schedule_cents,charges_count,status,failed_attempts,next_charge_at,viva_initial_transaction_id");
  if (error) throw new Error(error.message);
  const sub = data?.[0] as SubRow | undefined;
  if (!sub) throw new Error("Esta assinatura não está ativa ou já está a ser cobrada. Tenta daqui a uns minutos.");
  if (!sub.viva_initial_transaction_id) {
    await supabaseAdmin.from("mmpay_subscriptions").update({ locked_until: null } as never).eq("id", id);
    throw new Error("Esta assinatura foi adicionada à mão e não tem cartão guardado. Quando o cliente pagar, usa \"Marcar prestação como paga\".");
  }
  if (sub.total_cycles && sub.charges_count >= sub.total_cycles) {
    await supabaseAdmin.from("mmpay_subscriptions").update({ locked_until: null } as never).eq("id", id);
    throw new Error("Todas as prestações já foram cobradas.");
  }
  const result = await chargeOne(sub, overrideCents, true);
  if (result === "skipped") throw new Error("Esta prestação já foi cobrada ou está em curso.");
  if (result === "failed") throw new Error("O banco recusou a cobrança. Vê o motivo no histórico de cobranças.");
}

/**
 * Altera o plano a meio: divide só o que falta pagar em `installments` prestações, a partir de `firstDate`.
 * O total, o que já foi pago e o cartão ficam iguais; não cobra nada. `expected` é o que a equipa viu no
 * ecrã: se entretanto entrou um pagamento, não altera.
 */
export async function changeSubscriptionPlan(input: { id: string; installments: number; firstDate: string; expected: { chargesCount: number; leftCents: number } }) {
  const now = new Date();
  const lisbonToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(now);
  if (input.firstDate < lisbonToday) throw new Error("A data da próxima prestação não pode ser no passado.");
  // Hoje = já por pagar, para o link do cartão a cobrar logo.
  const nextAt = input.firstDate === lisbonToday ? now : new Date(`${input.firstDate}T12:00:00.000Z`);
  if (Number.isNaN(nextAt.getTime()) || nextAt.getTime() > now.getTime() + 366 * 86_400_000) throw new Error("A data da próxima prestação tem de ser dentro de um ano.");

  const { data, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .update({ locked_until: new Date(now.getTime() + 5 * 60_000).toISOString() } as never)
    .eq("id", input.id)
    .in("status", ["active", "past_due"])
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select("id,amount_cents,total_cycles,total_amount_cents,installment_schedule_cents,charges_count,status,next_charge_at");
  if (error) throw new Error(error.message);
  const sub = data?.[0] as SubRow | undefined;
  if (!sub) throw new Error("Esta assinatura não está ativa ou o cliente está a pagar neste momento. Tenta daqui a meia hora.");
  const save = async (patch: Record<string, unknown>) => {
    const { error: e } = await supabaseAdmin.from("mmpay_subscriptions").update({ ...patch, locked_until: null, updated_at: new Date().toISOString() } as never).eq("id", input.id).in("status", ["active", "past_due"]);
    if (e) throw new Error("Não foi possível guardar o plano novo.");
  };
  try {
    if (!sub.total_cycles) throw new Error("Esta assinatura não tem fim definido, por isso não há um valor em falta para dividir.");
    const { data: rows, error: chargesErr } = await supabaseAdmin.from("mmpay_subscription_charges").select("cycle_number,amount_cents,status").eq("subscription_id", input.id).in("status", ["paid", "processing"]).order("cycle_number");
    if (chargesErr) throw new Error(chargesErr.message);
    if (rows?.some((r) => r.status === "processing")) throw new Error("Há uma prestação a ser cobrada neste momento. Tenta daqui a uns minutos.");
    const paid = (rows ?? []).map((r) => r.amount_cents);
    if (paid.length !== sub.charges_count || (rows ?? []).some((r, i) => r.cycle_number !== i + 1)) throw new Error("O histórico de cobranças não bate certo com as prestações pagas. O plano não foi alterado.");
    const total = sub.total_amount_cents ?? sub.amount_cents * sub.total_cycles;
    const left = total - paid.reduce((a, b) => a + b, 0);
    if (sub.charges_count !== input.expected.chargesCount || left !== input.expected.leftCents) throw new Error("Entrou um pagamento entretanto. Atualiza a página e tenta de novo.");
    const { schedule, rest } = replanInstallments(total, paid, input.installments);
    await save({
      total_amount_cents: total, total_cycles: schedule.length, installment_schedule_cents: schedule, amount_cents: rest[0],
      status: "active", failed_attempts: 0, next_charge_at: nextAt.toISOString(),
    });
    return {
      rest, nextChargeAt: nextAt.toISOString(),
      before: { total_cycles: sub.total_cycles, total_amount_cents: sub.total_amount_cents, installment_schedule_cents: sub.installment_schedule_cents, amount_cents: sub.amount_cents, status: sub.status, next_charge_at: sub.next_charge_at },
      after: { total_cycles: schedule.length, total_amount_cents: total, installment_schedule_cents: schedule, amount_cents: rest[0], next_charge_at: nextAt.toISOString() },
    };
  } catch (e) {
    await save({});
    throw e;
  }
}

/** Cancela: sem cobranças futuras; o histórico financeiro fica intacto. */
export async function cancelSubscription(id: string, reason: string | null) {
  const { data, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: reason, next_charge_at: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "active", "past_due"])
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Esta assinatura já não está ativa.");
}

/**
 * Marca a próxima prestação como paga fora do MMpay (ex.: transferência ou dinheiro): regista a
 * cobrança como paga, sem falar com a Viva, e avança o calendário como numa cobrança normal.
 * Usa o mesmo bloqueio (locked_until) do agendador e a regra de uma cobrança paga por ciclo,
 * por isso o cartão nunca é cobrado pela prestação que foi marcada à mão.
 */
export async function markNextChargePaid(id: string, overrideCents?: number) {
  const now = new Date();
  const { data, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .update({ locked_until: new Date(now.getTime() + 5 * 60_000).toISOString() } as never)
    .eq("id", id)
    .in("status", ["active", "past_due"])
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select("id,product_title,amount_cents,billing_interval,billing_interval_count,total_cycles,total_amount_cents,installment_schedule_cents,charges_count,status,failed_attempts,next_charge_at,viva_initial_transaction_id,started_at");
  if (error) throw new Error(error.message);
  const sub = data?.[0] as SubRow | undefined;
  if (!sub) throw new Error("Esta assinatura não está ativa ou está a ser cobrada neste momento. Tenta daqui a uns minutos.");
  const release = (patch: Record<string, unknown>) =>
    supabaseAdmin.from("mmpay_subscriptions").update({ ...patch, locked_until: null, updated_at: new Date().toISOString() } as never).eq("id", id);
  if (sub.total_cycles && sub.charges_count >= sub.total_cycles) {
    await release({});
    throw new Error("Todas as prestações já estão pagas.");
  }
  const cycle = sub.charges_count + 1;
  const cycleCents = overrideCents ?? (
    sub.total_amount_cents && sub.total_cycles
      ? installmentAmounts(sub.total_amount_cents, sub.total_cycles, sub.installment_schedule_cents)[cycle - 1] ?? sub.amount_cents
      : sub.amount_cents);
  const { data: prev } = await supabaseAdmin
    .from("mmpay_subscription_charges").select("attempt").eq("subscription_id", id).eq("cycle_number", cycle)
    .order("attempt", { ascending: false }).limit(1);
  const attempt = ((prev?.[0]?.attempt as number | undefined) ?? 0) + 1;
  // Uma só cobrança paga/em curso por ciclo: se já existir, a base recusa e nada muda.
  const { error: insertErr } = await supabaseAdmin
    .from("mmpay_subscription_charges")
    .insert({ subscription_id: id, cycle_number: cycle, attempt, amount_cents: cycleCents, status: "paid", finished_at: now.toISOString() });
  if (insertErr) {
    await release({});
    throw new Error("Esta prestação já está paga ou em cobrança.");
  }
  const next = afterPaidCharge({
    chargesDone: cycle,
    totalCycles: sub.total_cycles,
    interval: sub.billing_interval as BillingInterval,
    intervalCount: sub.billing_interval_count,
    // Sem cartão (adicionada à mão) e já vencida não há data marcada: a seguinte conta-se a partir do início.
    anchor: sub.next_charge_at ? new Date(sub.next_charge_at)
      : !sub.viva_initial_transaction_id && sub.started_at ? cycleDueDate(new Date(sub.started_at), sub.billing_interval as BillingInterval, sub.billing_interval_count, cycle)
      : now,
  });
  // Sem cartão, uma data já passada não é cobrança automática: fica "em atraso" até ser marcada como paga.
  const stillOverdue = next.status === "active" && !sub.viva_initial_transaction_id && next.nextChargeAt != null && next.nextChargeAt.getTime() <= now.getTime();
  const status = stillOverdue ? "past_due" : next.status;
  await release({
    charges_count: cycle,
    failed_attempts: 0,
    status,
    last_charge_at: now.toISOString(),
    next_charge_at: stillOverdue ? null : next.nextChargeAt?.toISOString() ?? null,
    completed_at: next.status === "completed" ? now.toISOString() : null,
  });
  return { cycle, amountCents: cycleCents, status };
}

/**
 * Apaga uma assinatura que já não está ativa (concluída ou cancelada), com o histórico de cobranças.
 * Serve para limpar testes. Uma assinatura ativa tem de ser cancelada primeiro, para ninguém apagar
 * por engano um plano que ainda está a cobrar.
 */
export async function deleteSubscription(id: string) {
  const { data: sub, error } = await supabaseAdmin.from("mmpay_subscriptions").select("id,status,product_title,customer_email,charges_count").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!sub) throw new Error("Assinatura não encontrada.");
  if (!["completed", "cancelled"].includes(sub.status)) throw new Error("Cancela a assinatura antes de a apagar.");
  const { error: chargesErr } = await supabaseAdmin.from("mmpay_subscription_charges").delete().eq("subscription_id", id);
  if (chargesErr) throw new Error("Não foi possível apagar as cobranças desta assinatura.");
  const { error: subErr } = await supabaseAdmin.from("mmpay_subscriptions").delete().eq("id", id).in("status", ["completed", "cancelled"]);
  if (subErr) throw new Error("Não foi possível apagar a assinatura.");
  return sub;
}

/**
 * Adiciona à mão uma assinatura que não nasceu de um pagamento MMpay (planos antigos, pagos por fora).
 * Não tem cartão guardado, por isso o MMpay nunca a cobra: cada prestação é marcada como paga à mão.
 * As prestações já pagas ficam no histórico, cada uma datada no dia em que vencia.
 */
export async function createManualSubscription(input: {
  name: string;
  email: string;
  phone: string | null;
  productTitle: string;
  amountCents: number;
  interval: BillingInterval;
  totalCycles: number | null;
  paidCycles: number;
  startedAt: Date;
  /** Código próprio (tem de começar por "manual-"); usado pelas vendas registadas à mão para ligar a assinatura ao lead. */
  code?: string;
}) {
  const now = new Date();
  const plan = manualSubscriptionPlan({ startedAt: input.startedAt, interval: input.interval, intervalCount: 1, totalCycles: input.totalCycles, paidCycles: input.paidCycles, amountCents: input.amountCents, now });
  const { data: sub, error } = await supabaseAdmin
    .from("mmpay_subscriptions")
    .insert({
      link_id: null,
      product_title: input.productTitle,
      customer_email: input.email,
      customer_name: input.name,
      customer_phone: input.phone,
      amount_cents: input.amountCents,
      billing_interval: input.interval,
      billing_interval_count: 1,
      total_cycles: input.totalCycles,
      total_amount_cents: plan.totalAmountCents,
      charges_count: plan.paidDates.length,
      status: plan.status,
      started_at: input.startedAt.toISOString(),
      last_charge_at: plan.lastChargeAt?.toISOString() ?? null,
      next_charge_at: plan.nextChargeAt?.toISOString() ?? null,
      completed_at: plan.status === "completed" ? (plan.lastChargeAt ?? now).toISOString() : null,
      viva_initial_order_code: input.code?.startsWith(MANUAL_SUBSCRIPTION_PREFIX) ? input.code : `${MANUAL_SUBSCRIPTION_PREFIX}${crypto.randomUUID()}`,
      viva_initial_transaction_id: null,
    } as never)
    .select("id")
    .single();
  if (error || !sub) throw new Error("Não foi possível guardar a assinatura.");
  if (plan.paidDates.length) {
    const { error: chargesErr } = await supabaseAdmin.from("mmpay_subscription_charges").insert(
      plan.paidDates.map((paidAt, i) => ({ subscription_id: sub.id, cycle_number: i + 1, attempt: 1, amount_cents: input.amountCents, status: "paid", created_at: paidAt.toISOString(), finished_at: paidAt.toISOString() })) as never,
    );
    if (chargesErr) {
      // Sem histórico a assinatura ficava a dizer "pagas" sem prova: desfaz e avisa.
      await supabaseAdmin.from("mmpay_subscriptions").delete().eq("id", sub.id);
      throw new Error("Não foi possível guardar as prestações pagas. Nada foi criado.");
    }
  }
  return { id: sub.id as string, status: plan.status, paidCycles: plan.paidDates.length, nextDueAt: plan.nextDueAt?.toISOString() ?? null };
}
