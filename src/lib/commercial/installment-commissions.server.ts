/** Comissão das prestações: leitura das cobranças pagas e de quem é cada assinatura. Só para o servidor. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { stopwatch } from "@/lib/perf.server";
import { isManualSubscription } from "@/lib/mmpay/subscription-rules";
import type { CommissionRule } from "./commission-rules";
import { hasFixedTotal, normalizeEmail, saleCountsAt } from "./commercial-scope-rules";
import { subscriptionOwners, type InstallmentCharge } from "./installment-commission-rules";

type SubRef = { id: string; viva_initial_order_code: string | null; customer_email: string | null };
/** `byLead`: a venda foi fechada num lead (o responsável é quem fechou); `hasPayment`: há um primeiro pagamento MMpay a que ligar o responsável. */
export type SubscriptionOwners = { commercial: boolean; closerId: string | null; sdrId: string | null; byLead: boolean; hasPayment: boolean; /** Dia em que a venda conta (saleCountsAt); null = não se sabe. */ countsAt?: string | null };

async function byChunks<T>(values: string[], fetch: (chunk: string[]) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < values.length; i += 150) {
    const { data, error } = await fetch(values.slice(i, i + 150));
    if (error) throw new Error("Não foi possível consultar as comissões das prestações.");
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/** Closer e SDR de cada assinatura, pela venda que lhe deu origem. */
export async function resolveSubscriptionOwners(subs: SubRef[], opts: { withSdr?: boolean } = {}): Promise<Map<string, SubscriptionOwners>> {
  const db = supabaseAdmin as any;
  const out = new Map<string, SubscriptionOwners>();
  if (!subs.length) return out;
  const sw = stopwatch(`subscriptionOwners(${subs.length})`);
  const codeOf = (s: SubRef) => (s.viva_initial_order_code && !isManualSubscription(s.viva_initial_order_code) ? s.viva_initial_order_code : null);
  const codes = [...new Set(subs.map(codeOf).filter((v): v is string => Boolean(v)))];
  const payments = await sw.time("payments", byChunks<any>(codes.map(c => `vvo_${c}`), chunk => db.from("mmpay_payments").select("id, sale_channel, seller_id, stripe_session_id, paid_at").in("stripe_session_id", chunk)));
  const paymentByCode = new Map<string, any>(payments.map(p => [String(p.stripe_session_id).slice(4), p]));
  const { loadSdrOverrides } = await import("./commercial-sales.server");
  const { isWebinarSaleCode, leadOfManualCode } = await import("./register-sale-rules");
  // Lead com o mesmo email: fechado primeiro, senão o mais recente.
  const emails = [...new Set(subs.map(s => normalizeEmail(s.customer_email).replace(/[,()%*]/g, "")).filter(Boolean))];
  const emailBatches: string[][] = [];
  for (let i = 0; i < emails.length; i += 40) emailBatches.push(emails.slice(i, i + 40));
  // Assinatura criada por uma venda registada à mão (manual-lead-<lead>): o dono é quem fechou esse lead.
  const saleLeadIds = [...new Set(subs.map(s => leadOfManualCode(s.viva_initial_order_code)).filter((v): v is string => Boolean(v)))];
  // Nenhuma destas consultas depende das outras: correm ao mesmo tempo (antes era uma depois da outra).
  const [pickedSdr, closedLeads, emailRows, saleLeadRows] = await Promise.all([
    // O SDR escolhido à mão só interessa às comissões; os totais de faturamento dispensam esta leitura.
    opts.withSdr === false ? Promise.resolve(new Map<string, string | null>()) : sw.time("sdrOverrides", loadSdrOverrides(payments.map(p => p.id as string))),
    sw.time("closedLeads", byChunks<any>(payments.map(p => p.id), chunk => db.from("leads").select("sale_payment_id, status, sale_closed_by, sale_closed_at, call_scheduled_by").eq("status", "fechou").in("sale_payment_id", chunk))),
    sw.time(`emailLeads(${emailBatches.length})`, Promise.all(emailBatches.map(async batch => {
      const { data, error } = await db.from("leads").select("email, status, sale_closed_by, call_scheduled_by, created_at").neq("status", "incompleto")
        .or(batch.map(e => `email.ilike.${e}`).join(",")).order("created_at", { ascending: false }).limit(1000);
      if (error) throw new Error("Não foi possível consultar as comissões das prestações.");
      return (data ?? []) as any[];
    }))),
    sw.time("saleLeads", byChunks<any>(saleLeadIds, chunk => db.from("leads").select("id, status, sale_closed_by, sale_closed_at, call_scheduled_by").in("id", chunk))),
  ]);
  const closedByPayment = new Map<string, any>(closedLeads.map(l => [l.sale_payment_id, l]));
  const emailLeads = new Map<string, any>();
  // Cada lote vem do mais recente para o mais antigo; fica o fechado, senão o mais recente (como antes).
  for (const l of emailRows.flat().sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)))) {
    const e = normalizeEmail(l.email);
    const have = emailLeads.get(e);
    if (!have || (have.status !== "fechou" && l.status === "fechou")) emailLeads.set(e, l);
  }
  const saleLeads = new Map<string, any>(saleLeadRows.map(l => [l.id, l]));
  for (const s of subs) {
    const code = codeOf(s);
    // Registada no /webinar: nunca é do Comercial, mesmo que haja um lead com o mesmo email.
    if (isWebinarSaleCode(s.viva_initial_order_code)) { out.set(s.id, { commercial: false, closerId: null, sdrId: null, byLead: false, hasPayment: false }); continue; }
    const saleLead = saleLeads.get(leadOfManualCode(s.viva_initial_order_code) ?? "") ?? null;
    if (saleLead) {
      const owners = subscriptionOwners({ payment: null, closedLead: null, emailLead: saleLead });
      out.set(s.id, { ...owners, byLead: owners.commercial, hasPayment: false, countsAt: saleLead.sale_closed_at ?? null });
      continue;
    }
    const payment = code ? paymentByCode.get(code) ?? null : null;
    // Assinatura MMpay cujo primeiro pagamento não se encontra: não se adivinha de quem é.
    if (code && !payment) { out.set(s.id, { commercial: false, closerId: null, sdrId: null, byLead: false, hasPayment: false }); continue; }
    const closedLead = payment ? closedByPayment.get(payment.id) ?? null : null;
    const emailLead = emailLeads.get(normalizeEmail(s.customer_email)) ?? null;
    const owners = subscriptionOwners({ payment, closedLead, emailLead });
    // Sem lead, o SDR é o que foi escolhido à mão na venda (se houver).
    const sdrId = !closedLead && !emailLead && payment && owners.commercial && pickedSdr.has(payment.id) ? pickedSdr.get(payment.id) ?? null : owners.sdrId;
    out.set(s.id, { ...owners, sdrId, byLead: Boolean(closedLead), hasPayment: Boolean(payment), countsAt: payment?.paid_at ? saleCountsAt(payment.paid_at, closedLead?.sale_closed_at) : null });
  }
  sw.done(`emails=${emails.length}`);
  return out;
}

/** Prestações pagas no intervalo (da segunda em diante) das assinaturas do Comercial, com o closer e o SDR. */
export async function loadInstallmentCharges(from: string, to: string, opts: { withSdr?: boolean } = {}): Promise<InstallmentCharge[]> {
  const db = supabaseAdmin as any;
  const rows: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db.from("mmpay_subscription_charges")
      .select("id, amount_cents, finished_at, cycle_number, subscription_id, mmpay_subscriptions(id, customer_name, customer_email, product_title, viva_initial_order_code, started_at, total_cycles, total_amount_cents, installment_schedule_cents)")
      .eq("status", "paid").gt("cycle_number", 1).gte("finished_at", from).lt("finished_at", to).order("id").range(offset, offset + 499);
    if (error) throw new Error("Não foi possível consultar as prestações pagas.");
    rows.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  const subs = new Map<string, SubRef>();
  for (const r of rows) if (r.mmpay_subscriptions) subs.set(r.subscription_id, r.mmpay_subscriptions);
  const owners = await resolveSubscriptionOwners([...subs.values()], opts);
  return rows.flatMap((r): InstallmentCharge[] => {
    const who = owners.get(r.subscription_id);
    if (!who?.commercial) return [];
    return [{ id: r.id, subscriptionId: r.subscription_id, at: r.finished_at, soldAt: r.mmpay_subscriptions?.started_at ?? null, renewal: !hasFixedTotal(r.mmpay_subscriptions), cents: r.amount_cents, cycle: r.cycle_number, buyer: r.mmpay_subscriptions?.customer_name ?? null, product: r.mmpay_subscriptions?.product_title ?? null, closerId: who.closerId, sdrId: who.sdrId }];
  });
}

/** Regras de comissão de cada pessoa e o câmbio, como estão hoje. */
export async function loadCommissionRules(): Promise<{ rules: Record<string, CommissionRule>; eurBrlRate: number }> {
  const db = supabaseAdmin as any;
  const [{ data: rows, error }, { data: settings }] = await Promise.all([
    db.from("commercial_commissions").select("user_id, kind, percent_bp, fixed_cents, currency"),
    db.from("commercial_settings").select("eur_brl_rate").eq("id", 1).maybeSingle(),
  ]);
  if (error) throw new Error("Não foi possível carregar as comissões.");
  const rules: Record<string, CommissionRule> = {};
  for (const r of rows ?? []) rules[r.user_id] = { kind: r.kind, percentBp: r.percent_bp, fixedCents: r.fixed_cents, currency: r.currency };
  return { rules, eurBrlRate: Number(settings?.eur_brl_rate ?? 6) };
}
