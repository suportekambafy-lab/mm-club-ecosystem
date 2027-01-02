/** MMpay — envia os emails de prestação em atraso. Corre de hora a hora; cada email sai uma só vez por prestação (email_log). */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendEmail } from "@/lib/email.server";
import { nextOverdueEmail, refusedDueAt, type OverdueCandidate, type OverdueEmailKind } from "@/lib/mmpay/overdue";
import { overdueEmail } from "@/lib/mmpay/overdue-email";
import { daysUntil } from "@/lib/mmpay/subscription-rules";
import { createCardToken, getCardLink } from "./mmpay-card-link.server";

const KIND = "installment_overdue" as const;
/** Travão: mais do que isto numa volta é sinal de erro, não se envia nada. */
const MAX_PER_TICK = 30;
type Sub = OverdueCandidate & { id: string; customer_email: string; customer_name: string | null; locked_until: string | null };

export async function sendOverdueEmails(opts: { dry?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", hourCycle: "h23" }).format(now));
  if (!opts.dry && (hour < 9 || hour >= 20)) return { due: 0, sent: 0, failed: 0 };

  const subs: Sub[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from("mmpay_subscriptions")
      .select("id,customer_email,customer_name,status,next_charge_at,last_charge_at,billing_interval,billing_interval_count,charges_count,total_cycles,viva_initial_order_code,locked_until")
      .in("status", ["active", "past_due"]).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    subs.push(...((data ?? []) as Sub[]));
    if ((data ?? []).length < 1000) break;
  }

  const queue: { sub: Sub; kind: OverdueEmailKind; dueSince: string; prefix: string }[] = [];
  for (const sub of subs) {
    // O cliente está a pagar neste momento.
    if (sub.locked_until && Date.parse(sub.locked_until) > now.getTime()) continue;
    const { data: fails, error } = await supabaseAdmin.from("mmpay_subscription_charges")
      .select("created_at").eq("subscription_id", sub.id).eq("cycle_number", sub.charges_count + 1).eq("status", "failed");
    if (error) throw new Error(error.message);
    const dueSince = refusedDueAt(sub, (fails ?? []).map((f) => f.created_at));
    if (!dueSince) continue;
    const daysLate = -daysUntil(dueSince, now);
    if (daysLate < 1) continue;
    // Um plano alterado (outra data) conta como atraso novo.
    const prefix = `${sub.id}|${sub.charges_count + 1}|${dueSince.slice(0, 10)}|`;
    const { data: log, error: logErr } = await supabaseAdmin.from("email_log")
      .select("ref,sent_at").eq("kind", KIND).eq("status", "sent").like("ref", `${prefix}%`);
    if (logErr) throw new Error(logErr.message);
    const sent = (log ?? []).map((e) => ({ kind: (e.ref as string).split("|")[3] as OverdueEmailKind, daysLate: -daysUntil(dueSince, new Date(e.sent_at)) }));
    const kind = nextOverdueEmail(daysLate, sent);
    if (kind) queue.push({ sub, kind, dueSince, prefix });
  }
  if (opts.dry) return { due: queue.length, sent: 0, failed: 0, preview: queue.map((q) => ({ subscription: q.sub.id, kind: q.kind })) };
  if (queue.length > MAX_PER_TICK) throw new Error(`${queue.length} emails de atraso numa só volta: nada foi enviado.`);

  const out = { due: queue.length, sent: 0, failed: 0 };
  const site = (process.env.PUBLIC_SITE_URL || "https://mmclub.pt").replace(/\/+$/, "");
  for (const { sub, kind, dueSince, prefix } of queue) {
    const token = createCardToken(sub.id);
    const link = await getCardLink(token);
    if (!link.found || link.mode !== "pay") continue; // pagou entretanto
    const res = await sendEmail({
      to: sub.customer_email,
      ...overdueEmail({ kind, name: sub.customer_name, product: link.product, cycle: link.cycle, totalCycles: link.totalCycles, amountCents: link.amountCents, currency: link.currency, dueSince, url: `${site}/cartao/${token}` }),
      kind: KIND,
      ref: `${prefix}${kind}|${crypto.randomUUID().slice(0, 8)}`,
      replyTo: "geral@mmclub.pt",
      // Pedido do victor (02/01/2027): estes emails saem sozinhos, só para quem tem a prestação recusada.
      deliverInSafeMode: true,
    });
    if (res.sent) out.sent++; else out.failed++;
  }
  return out;
}
