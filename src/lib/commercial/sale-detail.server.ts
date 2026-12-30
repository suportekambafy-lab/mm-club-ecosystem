/** Lê a venda por trás de cada linha de comissão: produto, tipo, método e pagamentos. Quem chama confirma a permissão. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { soldProduct } from "@/lib/mmpay/order-bump";
import { loadManualSaleDetails } from "./commercial-sales.server";
import { leadOfManualCode, manualLeadCode } from "./register-sale-rules";
import { saleDetail, saleRefOf, type SaleDetail, type SalePayment } from "./sale-detail-rules";

const db = supabaseAdmin as any;
const SUB_COLS =
  "id, viva_initial_order_code, amount_cents, total_amount_cents, total_cycles, installment_schedule_cents, next_charge_at, status, product_title";
const PAYMENT_COLS =
  "id, amount_cents, paid_at, payment_method, stripe_session_id, bump_title, mmpay_links(title)";
const LEAD_COLS = "id, sale_amount_cents, sale_closed_at, sale_payment_id";

async function byIds(table: string, cols: string, column: string, values: string[]) {
  const ids = [...new Set(values)];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const parts = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await db.from(table).select(cols).in(column, chunk);
      if (error) throw new Error("Não foi possível carregar o detalhe das vendas.");
      return data as any[];
    }),
  );
  return parts.flat();
}
const codeOf = (payment: any): string | null =>
  payment?.stripe_session_id?.startsWith("vvo_") ? payment.stripe_session_id.slice(4) : null;

/** Prestações pagas, da segunda em diante, de cada assinatura. */
async function loadLater(subIds: string[]) {
  const out = new Map<string, SalePayment[]>();
  for (let offset = 0; subIds.length; offset += 500) {
    const { data, error } = await db
      .from("mmpay_subscription_charges")
      .select("id, subscription_id, cycle_number, amount_cents, finished_at")
      .eq("status", "paid")
      .gt("cycle_number", 1)
      .in("subscription_id", subIds)
      .order("id")
      .range(offset, offset + 499);
    if (error) throw new Error("Não foi possível carregar o detalhe das vendas.");
    for (const c of data as any[])
      out.set(c.subscription_id, [
        ...(out.get(c.subscription_id) ?? []),
        { cycle: c.cycle_number, at: c.finished_at, cents: c.amount_cents },
      ]);
    if (data.length < 500) break;
  }
  return out;
}

export async function loadSaleDetails(keys: string[]): Promise<Record<string, SaleDetail>> {
  const refs = keys.flatMap((key) => {
    const ref = saleRefOf(key);
    return ref ? [{ key, ...ref }] : [];
  });
  const ids = (type: string) => refs.filter((r) => r.type === type).map((r) => r.id);

  const [directLeads, charges] = await Promise.all([
    byIds("leads", LEAD_COLS, "id", ids("lead")),
    byIds("mmpay_subscription_charges", "id, cycle_number, subscription_id", "id", ids("charge")),
  ]);
  const chargeSubs = await byIds(
    "mmpay_subscriptions",
    SUB_COLS,
    "id",
    charges.map((c) => c.subscription_id),
  );
  // O primeiro pagamento de cada prestação: um pagamento MMpay ou uma venda registada à mão num lead.
  const firstCodes = chargeSubs
    .map((s) => s.viva_initial_order_code as string | null)
    .filter((c): c is string => Boolean(c));
  const [payments, firstPayments, firstLeads] = await Promise.all([
    byIds("mmpay_payments", PAYMENT_COLS, "id", [
      ...ids("payment"),
      ...directLeads.map((l) => l.sale_payment_id).filter(Boolean),
    ]),
    byIds(
      "mmpay_payments",
      PAYMENT_COLS,
      "stripe_session_id",
      firstCodes.filter((c) => !leadOfManualCode(c)).map((c) => `vvo_${c}`),
    ),
    byIds(
      "leads",
      LEAD_COLS,
      "id",
      firstCodes.map(leadOfManualCode).filter((v): v is string => Boolean(v)),
    ),
  ]);
  const manualLeads = [...directLeads.filter((l) => !l.sale_payment_id), ...firstLeads];
  const [saleSubs, manual] = await Promise.all([
    byIds("mmpay_subscriptions", SUB_COLS, "viva_initial_order_code", [
      ...payments.map(codeOf).filter((c): c is string => Boolean(c)),
      ...manualLeads.map((l) => manualLeadCode(l.id)),
    ]),
    loadManualSaleDetails(manualLeads.map((l) => l.id)),
  ]);
  const subs = [...chargeSubs, ...saleSubs];
  const later = await loadLater([...new Set(subs.map((s) => s.id as string))]);

  const subById = new Map(subs.map((s) => [s.id, s]));
  const subByCode = new Map(subs.map((s) => [s.viva_initial_order_code, s]));
  const paymentById = new Map(payments.map((p) => [p.id, p]));
  const paymentByCode = new Map(firstPayments.map((p) => [codeOf(p), p]));
  const leadById = new Map([...directLeads, ...firstLeads].map((l) => [l.id, l]));

  const fromPayment = (p: any, sub: any, cycle: number) =>
    saleDetail({
      first: { at: p.paid_at, cents: p.amount_cents },
      product: soldProduct(p.mmpay_links?.title, p.bump_title),
      method: p.payment_method,
      sub,
      later: later.get(sub?.id) ?? [],
      cycle,
    });
  const fromManualLead = (l: any, sub: any, cycle: number) =>
    saleDetail({
      first: { at: l.sale_closed_at, cents: l.sale_amount_cents ?? 0 },
      product: manual.get(l.id)?.product ?? null,
      method: manual.get(l.id)?.method ?? null,
      sub,
      later: later.get(sub?.id) ?? [],
      cycle,
    });

  const chargeById = new Map(charges.map((c) => [c.id, c]));
  const out: Record<string, SaleDetail> = {};
  for (const ref of refs) {
    if (ref.type === "charge") {
      const charge = chargeById.get(ref.id);
      const sub = subById.get(charge?.subscription_id);
      if (!sub) continue;
      const code = sub.viva_initial_order_code;
      const payment = paymentByCode.get(code);
      const lead = leadById.get(leadOfManualCode(code) ?? "");
      out[ref.key] = payment
        ? fromPayment(payment, sub, charge.cycle_number)
        : lead
          ? fromManualLead(lead, sub, charge.cycle_number)
          : saleDetail({
              first: null,
              product: null,
              method: null,
              sub,
              later: later.get(sub.id) ?? [],
              cycle: charge.cycle_number,
            });
      continue;
    }
    const lead = ref.type === "lead" ? leadById.get(ref.id) : null;
    const payment = paymentById.get(ref.type === "lead" ? lead?.sale_payment_id : ref.id);
    if (payment) out[ref.key] = fromPayment(payment, subByCode.get(codeOf(payment)) ?? null, 1);
    else if (lead)
      out[ref.key] = fromManualLead(lead, subByCode.get(manualLeadCode(lead.id)) ?? null, 1);
  }
  return out;
}
