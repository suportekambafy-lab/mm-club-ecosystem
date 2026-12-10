import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizeEmail, paymentOrigin, recoveryFor, type RecoveryContact, type SaleOrigin } from "./commercial-scope-rules";

/** Uma venda paga, com a origem que decide se conta para o Comercial. */
export type SaleRow = {
  id: string;
  kind: "mmpay" | "lead" | "charge";
  at: string;
  cents: number;
  origin: SaleOrigin;
  buyer: string | null;
  email: string | null;
  product: string | null;
  /** Quem vendeu: o closer do pagamento ou quem fechou o lead à mão. */
  sellerId: string | null;
  /** Pista: quem falou com o cliente em "Recuperar checkouts" antes de ele pagar. Não muda a origem. */
  contactedBy: string | null;
  leadId: string | null;
};

const BATCH = 500;

async function collect<T>(fetch: (offset: number, limit: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += BATCH) {
    const { data, error } = await fetch(offset, BATCH);
    if (error) throw new Error("Não foi possível consultar as vendas.");
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < BATCH) break;
  }
  return rows;
}

/**
 * Todas as vendas pagas no intervalo, cada uma uma só vez: pagamentos MMpay, leads fechados
 * à mão (sem pagamento ligado) e prestações seguintes de assinaturas. Só para o super admin:
 * quem chama confirma a permissão antes.
 */
export async function loadSales(from: string, to: string): Promise<SaleRow[]> {
  const db = supabaseAdmin as any;
  const [payments, closed, charges] = await Promise.all([
    collect<any>((o, l) => db.from("mmpay_payments")
      .select("id, amount_cents, paid_at, name, email, sale_channel, seller_id, lead_id, mmpay_links(title)").eq("status", "paid")
      .gte("paid_at", from).lt("paid_at", to).order("id").range(o, o + l - 1)),
    collect<any>((o, l) => db.from("leads")
      .select("id, nome, email, sale_amount_cents, sale_closed_at, sale_closed_by").eq("status", "fechou").is("sale_payment_id", null)
      .gte("sale_closed_at", from).lt("sale_closed_at", to).order("id").range(o, o + l - 1)),
    collect<any>((o, l) => db.from("mmpay_subscription_charges")
      .select("id, amount_cents, finished_at, cycle_number, mmpay_subscriptions(customer_name, customer_email, product_title)").eq("status", "paid").gt("cycle_number", 1)
      .gte("finished_at", from).lt("finished_at", to).order("id").range(o, o + l - 1)),
  ]);

  // Contactos de recuperação: só como pista ao lado de cada pagamento.
  const emails = [...new Set(payments.map(p => normalizeEmail(p.email)).filter(Boolean))];
  const contacts = new Map<string, RecoveryContact>();
  for (let i = 0; i < emails.length; i += 200) {
    const { data, error } = await db.from("checkout_recovery").select("email, outcome, contacted_by, contacted_at").in("email", emails.slice(i, i + 200));
    if (error) throw new Error("Não foi possível consultar as recuperações.");
    for (const c of data ?? []) contacts.set(c.email, c);
  }

  return [
    ...payments.map((p): SaleRow => ({
      id: p.id, kind: "mmpay", at: p.paid_at, cents: p.amount_cents, origin: paymentOrigin(p),
      buyer: p.name ?? null, email: p.email ?? null, product: p.mmpay_links?.title ?? null,
      sellerId: p.seller_id ?? null, contactedBy: recoveryFor(p, contacts)?.contacted_by ?? null,
      leadId: p.lead_id ?? null,
    })),
    ...closed.map((l): SaleRow => ({
      id: l.id, kind: "lead", at: l.sale_closed_at, cents: l.sale_amount_cents ?? 0, origin: "manual",
      buyer: l.nome ?? null, email: l.email ?? null, product: null, sellerId: l.sale_closed_by ?? null, contactedBy: null, leadId: l.id,
    })),
    ...charges.map((c): SaleRow => ({
      id: c.id, kind: "charge", at: c.finished_at, cents: c.amount_cents, origin: "prestacao",
      buyer: c.mmpay_subscriptions?.customer_name ?? null, email: c.mmpay_subscriptions?.customer_email ?? null,
      product: `${c.mmpay_subscriptions?.product_title ?? "Assinatura"} · prestação ${c.cycle_number}`, sellerId: null, contactedBy: null, leadId: null,
    })),
  ];
}
