/** MMpay — encontra a prestação em atraso que bloqueia o acesso de um aluno e abre o pagamento com cartão novo. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { overdueBlockSince, type OverdueCandidate } from "@/lib/mmpay/overdue";
import { createCardToken, getCardLink, startCardUpdate } from "./mmpay-card-link.server";

export type OverdueBlock = { product: string; firstName: string | null; cycle: number; totalCycles: number | null; amountCents: number; currency: string; dueSince: string; alsoOverdue: number[] };

async function findOverdue(email: string): Promise<{ id: string; since: string } | null> {
  const pattern = email.trim().replace(/[\\%_]/g, "\\$&");
  if (!pattern) return null;
  const { data: subs, error } = await supabaseAdmin.from("mmpay_subscriptions")
    .select("id,status,next_charge_at,last_charge_at,billing_interval,billing_interval_count,charges_count,total_cycles,viva_initial_order_code")
    .ilike("customer_email", pattern).in("status", ["active", "past_due"]);
  if (error) throw new Error(error.message);
  let worst: { id: string; since: string } | null = null;
  for (const sub of (subs ?? []) as (OverdueCandidate & { id: string })[]) {
    const { data: fails, error: failErr } = await supabaseAdmin.from("mmpay_subscription_charges")
      .select("created_at").eq("subscription_id", sub.id).eq("cycle_number", sub.charges_count + 1).eq("status", "failed");
    if (failErr) throw new Error(failErr.message);
    const since = overdueBlockSince(sub, (fails ?? []).map((f) => f.created_at));
    if (since && (!worst || since < worst.since)) worst = { id: sub.id, since };
  }
  return worst;
}

export async function getOverdueBlock(email: string): Promise<OverdueBlock | null> {
  const found = await findOverdue(email);
  if (!found) return null;
  const link = await getCardLink(createCardToken(found.id));
  if (!link.found || link.mode !== "pay") return null;
  const { product, firstName, cycle, totalCycles, amountCents, currency, alsoOverdue } = link;
  return { product, firstName, cycle, totalCycles, amountCents, currency, alsoOverdue, dueSince: found.since };
}

/** Abre a Viva para pagar a prestação em atraso; o cartão usado fica guardado para as seguintes. */
export async function startOverduePayment(email: string, amountCents: number): Promise<{ checkoutUrl: string }> {
  const found = await findOverdue(email);
  if (!found) throw new Error("Já não tens nenhuma prestação em atraso. Atualiza a página.");
  return startCardUpdate(createCardToken(found.id), { mode: "pay", amountCents });
}
