import { normEmail, normPhone } from "./duplicate-rules";

export type PaidSale = { id: string; amountCents: number; paidAt: string | null; title: string | null; sellerId: string | null };

/**
 * Venda MMpay já paga por este lead e ainda não ligada a nenhum lead.
 * Procura pelo próprio lead, pelo email ou pelos últimos 9 dígitos do telefone (últimos 120 dias).
 * Quando existe, o fecho usa este valor e liga o lead ao pagamento, para a venda não contar duas vezes.
 */
export async function findPaidSaleForLead(db: any, lead: { id: string; email?: string | null; whatsapp?: string | null }): Promise<PaidSale | null> {
  const since = new Date(Date.now() - 120 * 86400_000).toISOString();
  const email = normEmail(lead.email);
  const phone = normPhone(lead.whatsapp);
  const ors = [`lead_id.eq.${lead.id}`];
  if (email) ors.push(`email.ilike.${email.replace(/[,()%*]/g, "")}`);
  if (phone) ors.push(`phone.ilike.%${phone}`);
  const { data } = await db.from("mmpay_payments")
    .select("id, amount_cents, paid_at, created_at, seller_id, lead_id, email, phone, mmpay_links(title)")
    .eq("status", "paid").gte("created_at", since).or(ors.join(","))
    .order("paid_at", { ascending: false }).limit(20);
  const rows = ((data ?? []) as any[]).filter(r =>
    r.lead_id === lead.id || (email && normEmail(r.email) === email) || (phone && normPhone(r.phone) === phone));
  if (!rows.length) return null;
  const { data: taken } = await db.from("leads").select("id, sale_payment_id").in("sale_payment_id", rows.map(r => r.id));
  const takenIds = new Set(((taken ?? []) as any[]).filter(t => t.id !== lead.id).map(t => t.sale_payment_id));
  const r = rows.find(x => !takenIds.has(x.id));
  if (!r) return null;
  return { id: r.id, amountCents: r.amount_cents, paidAt: r.paid_at ?? r.created_at, title: r.mmpay_links?.title ?? null, sellerId: r.seller_id ?? null };
}
