/**
 * MMpay — trocar o cartão de uma assinatura através de um link enviado ao cliente.
 * Sem prestações vencidas: a Viva só verifica o cartão novo (0 €). Com uma prestação vencida:
 * o cliente paga-a com o cartão novo. Nos dois casos as cobranças seguintes passam a usar
 * a transação nova. O cartão antigo só é substituído depois de a Viva confirmar.
 */
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CARD_LINK_DAYS, cardLinkMessage, cardLinkMode, cardOrderReference, cardTokenSchema, otherOverdueCount, subscriptionOfCardOrder } from "@/lib/mmpay/card-link";
import { afterPaidCharge, installmentAmounts, isManualSubscription, type BillingInterval } from "@/lib/mmpay/subscription-rules";
import { formatMoney } from "./types";

const ORDER_ACTION = "mmpay.card_order";
const UPDATED_ACTION = "mmpay.card_updated";
const LOCK_MS = 30 * 60_000; // o mesmo tempo que a ordem Viva fica aberta

type Sub = {
  id: string; product_title: string; customer_email: string; customer_name: string | null; customer_phone: string | null;
  amount_cents: number; currency: string; billing_interval: string; billing_interval_count: number; total_cycles: number | null;
  total_amount_cents: number | null; installment_schedule_cents: number[] | null; charges_count: number; status: string;
  next_charge_at: string | null; viva_initial_order_code: string; viva_initial_transaction_id: string | null;
};
const COLS = "id,product_title,customer_email,customer_name,customer_phone,amount_cents,currency,billing_interval,billing_interval_count,total_cycles,total_amount_cents,installment_schedule_cents,charges_count,status,next_charge_at,viva_initial_order_code,viva_initial_transaction_id";

function sign(body: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Os links de cartão não estão configurados neste endereço.");
  return createHmac("sha256", key).update(`mmpay-card-link:${body}`).digest("hex").slice(0, 40);
}

export function createCardToken(subscriptionId: string, now = Date.now()): string {
  const body = `${subscriptionId.replace(/-/g, "").toLowerCase()}.${Math.floor(now / 1000 + CARD_LINK_DAYS * 86_400).toString(36)}`;
  return `${body}.${sign(body)}`;
}

/** Id da assinatura, ou null se o link foi alterado ou já passou a validade. */
export function readCardToken(token: string, now = Date.now()): string | null {
  if (!cardTokenSchema.safeParse(token).success) return null;
  const [id, exp, mac] = token.split(".");
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(sign(`${id}.${exp}`)))) return null;
  if (parseInt(exp, 36) * 1000 <= now) return null;
  return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

async function loadSub(id: string): Promise<Sub | null> {
  const { data, error } = await supabaseAdmin.from("mmpay_subscriptions").select(COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Sub | null;
}

/** Valor da próxima prestação: a mesma conta das cobranças automáticas. */
function dueCents(sub: Sub): number {
  if (!sub.total_amount_cents || !sub.total_cycles) return sub.amount_cents;
  return installmentAmounts(sub.total_amount_cents, sub.total_cycles, sub.installment_schedule_cents)[sub.charges_count] ?? sub.amount_cents;
}

/** As prestações que ficam por cobrar depois da próxima (vazio se não houver fim definido). */
function laterCents(sub: Sub): number[] {
  if (!sub.total_cycles) return [];
  return installmentAmounts(sub.total_amount_cents ?? sub.amount_cents * sub.total_cycles, sub.total_cycles, sub.installment_schedule_cents).slice(sub.charges_count + 1);
}

/** Valores das outras prestações já vencidas, cobradas no cartão novo logo a seguir. */
function otherOverdueCents(sub: Sub): number[] {
  const count = otherOverdueCount(sub);
  return sub.total_cycles ? laterCents(sub).slice(0, count) : Array.from({ length: count }, () => sub.amount_cents);
}

const modeOf = (sub: Sub) => (isManualSubscription(sub.viva_initial_order_code) ? null : cardLinkMode(sub));

/** Para a equipa: cria o link e a mensagem pronta a enviar. */
export async function createCardLink(subscriptionId: string) {
  const sub = await loadSub(subscriptionId);
  if (!sub) throw new Error("Assinatura não encontrada.");
  if (isManualSubscription(sub.viva_initial_order_code)) throw new Error("Esta assinatura foi adicionada à mão e não tem cartão guardado.");
  const mode = modeOf(sub);
  if (!mode) throw new Error("Esta assinatura já não tem cobranças por fazer.");
  const { vivaCardVerificationReady } = await import("./viva.server");
  if (mode === "verify" && !vivaCardVerificationReady()) {
    throw new Error("Falta ligar a verificação de cartão da Viva (Client ID e Client Secret). Por agora o link só funciona em assinaturas com uma prestação vencida.");
  }
  const site = (process.env.PUBLIC_SITE_URL || "https://mmclub.pt").replace(/\/+$/, "");
  const url = `${site}/cartao/${createCardToken(sub.id)}`;
  return { url, mode, message: cardLinkMessage({ name: sub.customer_name, product: sub.product_title, url, mode, amount: formatMoney(dueCents(sub), sub.currency) }) };
}

/** Página pública: só o necessário para o cliente reconhecer a assinatura (sem email nem telefone). */
export async function getCardLink(token: string) {
  const id = readCardToken(token);
  const sub = id ? await loadSub(id) : null;
  const mode = sub ? modeOf(sub) : null;
  if (!sub || !mode) return { found: false as const };
  return {
    found: true as const, mode, product: sub.product_title, firstName: sub.customer_name?.trim().split(/\s+/)[0] ?? null,
    cycle: sub.charges_count + 1, totalCycles: sub.total_cycles, amountCents: dueCents(sub), currency: sub.currency, nextChargeAt: sub.next_charge_at, later: laterCents(sub), alsoOverdue: otherOverdueCents(sub),
  };
}

/** Abre a Viva para o cliente pôr o cartão novo. `expected` é o que ele viu na página. */
export async function startCardUpdate(token: string, expected: { mode: "pay" | "verify"; amountCents: number }): Promise<{ checkoutUrl: string }> {
  const id = readCardToken(token);
  const sub = id ? await loadSub(id) : null;
  const mode = sub ? modeOf(sub) : null;
  if (!sub || !mode) throw new Error("Este link já não está disponível. Pede um novo à equipa MM Club.");
  const cents = dueCents(sub);
  // A prestação venceu, foi paga ou mudou enquanto a página estava aberta: nunca cobrar algo que o cliente não viu.
  if (mode !== expected.mode || (mode === "pay" && cents !== expected.amountCents)) throw new Error("A tua assinatura mudou entretanto. Atualiza a página e tenta de novo.");

  if (mode === "pay") {
    const { data: running, error } = await supabaseAdmin.from("mmpay_subscription_charges").select("id").eq("subscription_id", sub.id).eq("status", "processing").limit(1);
    if (error) throw new Error(error.message);
    if (running?.length) throw new Error("Esta prestação está a ser cobrada neste momento. Tenta daqui a uns minutos.");
    // Enquanto o cliente paga, o cartão antigo não é cobrado pela mesma prestação.
    const { error: lockErr } = await supabaseAdmin.from("mmpay_subscriptions").update({ locked_until: new Date(Date.now() + LOCK_MS).toISOString() } as never).eq("id", sub.id);
    if (lockErr) throw new Error(lockErr.message);
  }

  const { createVivaOrder, createVivaCardVerification } = await import("./viva.server");
  const customer = { email: sub.customer_email, name: sub.customer_name, phone: sub.customer_phone, reference: cardOrderReference(sub.id) };
  const order = mode === "pay"
    ? await createVivaOrder({ ...customer, amountCents: cents, title: `${sub.product_title} — prestação ${sub.charges_count + 1}`, allowRecurring: true })
    : await createVivaCardVerification({ ...customer, title: `${sub.product_title} — trocar cartão` });
  await supabaseAdmin.from("admin_action_log").insert({
    actor_id: null, action: ORDER_ACTION, entity_type: "viva_order", entity_id: order.orderCode,
    after: { subscription_id: sub.id, mode, amount_cents: mode === "pay" ? cents : 0, also_overdue: otherOverdueCount(sub) },
  } as never);
  return { checkoutUrl: order.checkoutUrl };
}

/** De que assinatura é esta ordem? Pela referência da Viva ou, se não vier, pelo registo feito ao abrir a ordem. */
export async function cardOrderSubscription(orderCode: string, reference: string | null): Promise<string | null> {
  const direct = subscriptionOfCardOrder(reference);
  if (direct) return direct;
  const { data, error } = await supabaseAdmin.from("admin_action_log").select("after").eq("action", ORDER_ACTION).eq("entity_id", orderCode).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.after as { subscription_id?: string } | null)?.subscription_id ?? null;
}

/**
 * Regista a prestação paga com o cartão novo. Repetir (webhook + regresso do cliente) não duplica:
 * a cobrança fica ligada à ordem Viva e só há uma cobrança paga por ciclo.
 */
async function recordPaidCycle(subId: string, orderCode: string, transactionId: string, amountCents: number): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const sub = await loadSub(subId);
    if (!sub) throw new Error("Assinatura não encontrada.");
    const { data: rows, error } = await supabaseAdmin.from("mmpay_subscription_charges").select("cycle_number,attempt,status,viva_order_code").eq("subscription_id", subId);
    if (error) throw new Error(error.message);
    const charges = rows ?? [];
    const now = new Date();
    let cycle = charges.find((c) => c.viva_order_code === orderCode)?.cycle_number;
    if (cycle == null) {
      // Se a prestação foi marcada como paga entretanto, este pagamento conta para a seguinte: nunca se perde.
      const taken = charges.filter((c) => c.status !== "failed").map((c) => c.cycle_number);
      cycle = Math.max(sub.charges_count, ...taken) + 1;
      const attempt = Math.max(0, ...charges.filter((c) => c.cycle_number === cycle).map((c) => c.attempt)) + 1;
      const { error: insertErr } = await supabaseAdmin.from("mmpay_subscription_charges").insert({
        subscription_id: subId, cycle_number: cycle, attempt, amount_cents: amountCents, status: "paid",
        viva_transaction_id: transactionId, viva_order_code: orderCode, finished_at: now.toISOString(),
      });
      if (insertErr?.code === "23505") continue; // outra confirmação chegou primeiro: volta a ler
      if (insertErr) throw new Error(insertErr.message);
    }
    if (sub.charges_count >= cycle) return;
    const live = sub.status === "active" || sub.status === "past_due";
    const next = afterPaidCharge({
      chargesDone: cycle, totalCycles: sub.total_cycles, interval: sub.billing_interval as BillingInterval,
      intervalCount: sub.billing_interval_count, anchor: sub.next_charge_at ? new Date(sub.next_charge_at) : now,
    });
    const { error: upErr } = await supabaseAdmin.from("mmpay_subscriptions").update({
      charges_count: cycle, failed_attempts: 0, last_charge_at: now.toISOString(), locked_until: null, updated_at: now.toISOString(),
      // Cancelada entretanto: fica o registo do dinheiro, mas a assinatura não volta a cobrar.
      ...(live ? { status: next.status, next_charge_at: next.nextChargeAt?.toISOString() ?? null, completed_at: next.status === "completed" ? now.toISOString() : null } : {}),
    } as never).eq("id", subId).lt("charges_count", cycle);
    if (upErr) throw new Error(upErr.message);
    return;
  }
  throw new Error("Não foi possível registar a prestação paga com o cartão novo.");
}

/** Depois de a Viva confirmar a ordem: regista a prestação (se foi paga) e passa a usar o cartão novo. Idempotente. */
export async function settleCardOrder(input: { subscriptionId: string; orderCode: string; transactionId: string | null; amountCents: number }): Promise<void> {
  const { subscriptionId, orderCode, transactionId, amountCents } = input;
  if (!transactionId) throw new Error("A Viva não devolveu a transação do cartão novo.");
  // Um aviso antigo repetido nunca pode repor um cartão que o cliente já trocou outra vez.
  const { data: seen, error } = await supabaseAdmin.from("admin_action_log").select("after").eq("action", UPDATED_ACTION).eq("entity_id", subscriptionId);
  if (error) throw new Error(error.message);
  if ((seen ?? []).some((r) => (r.after as { order_code?: string } | null)?.order_code === orderCode)) return;

  if (amountCents > 0) await recordPaidCycle(subscriptionId, orderCode, transactionId, amountCents);
  const { error: cardErr } = await supabaseAdmin.from("mmpay_subscriptions")
    .update({ viva_initial_transaction_id: transactionId, failed_attempts: 0, updated_at: new Date().toISOString() } as never).eq("id", subscriptionId);
  if (cardErr) throw new Error(cardErr.message);
  const { error: logErr } = await supabaseAdmin.from("admin_action_log").insert({
    actor_id: null, action: UPDATED_ACTION, entity_type: "mmpay_subscription", entity_id: subscriptionId, after: { order_code: orderCode, amount_cents: amountCents },
  } as never);
  if (logErr) throw new Error(logErr.message);
  if (amountCents > 0) await chargeOtherOverdue(subscriptionId, orderCode);
}

/**
 * Cobra já no cartão novo as outras prestações vencidas, só as que o cliente viu ao pagar. Se uma for recusada, para:
 * o pagamento já feito fica registado e a recusa aparece no histórico.
 */
async function chargeOtherOverdue(subscriptionId: string, orderCode: string): Promise<void> {
  try {
    const { data, error } = await supabaseAdmin.from("admin_action_log").select("after").eq("action", ORDER_ACTION).eq("entity_id", orderCode).limit(1);
    if (error) throw new Error(error.message);
    const agreed = (data?.[0]?.after as { also_overdue?: number } | null)?.also_overdue ?? 0;
    const { chargeSubscriptionNow } = await import("./mmpay-subscriptions.server");
    for (let i = 0; i < agreed; i++) {
      const sub = await loadSub(subscriptionId);
      if (!sub || modeOf(sub) !== "pay") return;
      await chargeSubscriptionNow(subscriptionId);
    }
  } catch (e) {
    console.error("[mmpay card link] outras prestações em atraso", subscriptionId, e);
  }
}
