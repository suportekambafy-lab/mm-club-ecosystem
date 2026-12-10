import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertCommercialSuperAdmin } from "./super-admin";

export type CommercialTransaction = {
  id: string; source: "MMpay" | "Prestação MMpay" | "Assinatura"; amountCents: number; currency: string; status: string; date: string; buyer: string | null; email: string | null; method: string | null; product: string | null;
  /** Detalhes mostrados ao abrir a transação. */
  phone: string | null; country: string | null; city: string | null; createdAt: string; paidAt: string | null; channel: string | null; seller: string | null; reference: string | null; linkCode: string | null; installment: string | null;
  /** Lead do pipeline com o mesmo email, para ver se o lead comprou ou só tentou. */
  leadId: string | null; leadStatus: string | null;
};

export const listCommercialTransactions = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertCommercialSuperAdmin(context);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [mm, charges, billing] = await Promise.all([
    (async () => {
      const base = "id, amount_cents, currency, status, created_at, paid_at, name, email, phone, payment_method, sale_channel, seller_id, stripe_session_id, mmpay_links(title, code)";
      const q = (cols: string) => db.from("mmpay_payments").select(cols).order("created_at", { ascending: false }).limit(1000);
      const withGeo: any = await q(`${base}, buyer_city, buyer_country`);
      return withGeo.error ? ((await q(base)) as any) : withGeo; // base ainda sem as colunas da cidade
    })(),
    db.from("mmpay_subscription_charges").select("id, amount_cents, status, created_at, finished_at, cycle_number, mmpay_subscriptions(customer_name, customer_email, customer_phone, product_title, total_cycles, viva_initial_order_code)").gt("cycle_number", 1).order("created_at", { ascending: false }).limit(1000),
    db.from("billing_payments").select("id, amount_cents, currency, status, created_at, paid_at, method, gateway, user_id").order("created_at", { ascending: false }).limit(1000),
  ]);
  if (mm.error || charges.error || billing.error) throw new Error("Não foi possível carregar as transações.");
  const sellerIds = ((mm.data ?? []) as any[]).map(r => r.seller_id).filter(Boolean) as string[];
  const userIds = [...new Set([...(billing.data ?? []).map(b => b.user_id), ...sellerIds])];
  const { data: profiles } = userIds.length ? await db.from("profiles").select("id, display_name").in("id", userIds) : { data: [] };
  const nameOf = (id: string | null) => (id ? profiles?.find(p => p.id === id)?.display_name ?? null : null);
  const { data: customers } = userIds.length ? await db.from("billing_customers").select("user_id, email").in("user_id", userIds) : { data: [] };
  const rows: CommercialTransaction[] = [
    ...((mm.data ?? []) as any[]).map(r => ({ id: `mmpay:${r.id}`, source: "MMpay" as const, amountCents: r.amount_cents, currency: r.currency, status: r.status, date: r.paid_at ?? r.created_at, buyer: r.name, email: r.email, method: r.payment_method, product: r.mmpay_links?.title ?? null, phone: r.phone ?? null, country: r.buyer_country ?? null, city: r.buyer_city ?? null, createdAt: r.created_at, paidAt: r.paid_at ?? null, channel: r.sale_channel ?? null, seller: nameOf(r.seller_id), reference: r.stripe_session_id ?? null, linkCode: r.mmpay_links?.code ?? null, installment: null, leadId: null, leadStatus: null })),
    ...(charges.data ?? []).map((r: any) => ({ id: `charge:${r.id}`, source: "Prestação MMpay" as const, amountCents: r.amount_cents, currency: "EUR", status: r.status, date: r.finished_at ?? r.created_at, buyer: r.mmpay_subscriptions?.customer_name ?? null, email: r.mmpay_subscriptions?.customer_email ?? null, method: null, product: `${r.mmpay_subscriptions?.product_title ?? "Assinatura"} · prestação ${r.cycle_number}`, phone: r.mmpay_subscriptions?.customer_phone ?? null, country: null, city: null, createdAt: r.created_at, paidAt: r.finished_at ?? null, channel: null, seller: null, reference: r.mmpay_subscriptions?.viva_initial_order_code ?? null, linkCode: null, installment: `${r.cycle_number}${r.mmpay_subscriptions?.total_cycles ? ` de ${r.mmpay_subscriptions.total_cycles}` : ""}`, leadId: null, leadStatus: null })),
    ...(billing.data ?? []).map(r => ({ id: `billing:${r.id}`, source: "Assinatura" as const, amountCents: r.amount_cents, currency: r.currency, status: String(r.status), date: r.paid_at ?? r.created_at, buyer: nameOf(r.user_id), email: customers?.find(c => c.user_id === r.user_id)?.email ?? null, method: r.method ?? r.gateway, product: null, phone: null, country: null, city: null, createdAt: r.created_at, paidAt: r.paid_at ?? null, channel: null, seller: null, reference: null, linkCode: null, installment: null, leadId: null, leadStatus: null })),
  ];
  // Liga cada transação ao lead com o mesmo email (prefere o lead completo).
  const { data: leads } = await db.from("leads").select("id, email, status").not("email", "is", null).limit(10000);
  const byEmail = new Map<string, { id: string; status: string }>();
  for (const l of (leads ?? []) as { id: string; email: string | null; status: string }[]) {
    const e = (l.email ?? "").trim().toLowerCase();
    if (e && (!byEmail.has(e) || byEmail.get(e)!.status === "incompleto")) byEmail.set(e, { id: l.id, status: l.status });
  }
  for (const r of rows) {
    const lead = byEmail.get((r.email ?? "").trim().toLowerCase());
    r.leadId = lead?.id ?? null; r.leadStatus = lead?.status ?? null;
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
});

/** Quem foi para a página de pagamento (Viva ou Klarna) nos últimos 5 minutos: o checkout sai do site, por isso conta-se pelo servidor. */
export type PayingNow = { id: string; status: string; at: string; amountCents: number; currency: string; product: string; city: string | null; country: string | null; lat: number | null; lng: number | null };

export type LiveSale = { id: string; amountCents: number; currency: string; at: string; product: string; buyer: string | null; city: string | null; country: string | null; lat: number | null; lng: number | null };

/** Live View: vendas pagas do mês (MMpay e prestações), mais recentes primeiro, com a cidade quando existe. */
export const listLiveSales = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertCommercialSuperAdmin(context);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { monthlyWindow } = await import("./goal-rules");
  const w = monthlyWindow(new Date());
  const base = "id, amount_cents, currency, paid_at, name, mmpay_links(title)";
  const query = (cols: string) => db.from("mmpay_payments").select(cols).eq("status", "paid").gte("paid_at", w.startIso).lt("paid_at", w.endIso).order("paid_at", { ascending: false }).limit(500);
  let mm: any = await query(`${base}, buyer_city, buyer_country, buyer_lat, buyer_lng`);
  if (mm.error) mm = await query(base); // a base ainda sem as colunas da cidade
  const charges = await db.from("mmpay_subscription_charges").select("id, amount_cents, finished_at, cycle_number, mmpay_subscriptions(customer_name, product_title)").eq("status", "paid").gt("cycle_number", 1).gte("finished_at", w.startIso).lt("finished_at", w.endIso).order("finished_at", { ascending: false }).limit(500);
  if (mm.error || charges.error) throw new Error("Não foi possível carregar as vendas.");
  const sales: LiveSale[] = [
    ...((mm.data ?? []) as any[]).map(r => ({ id: `mmpay:${r.id}`, amountCents: r.amount_cents, currency: r.currency ?? "eur", at: r.paid_at, product: r.mmpay_links?.title ?? "MMpay", buyer: r.name ?? null, city: r.buyer_city ?? null, country: r.buyer_country ?? null, lat: r.buyer_lat ?? null, lng: r.buyer_lng ?? null })),
    ...((charges.data ?? []) as any[]).map(r => ({ id: `charge:${r.id}`, amountCents: r.amount_cents, currency: "eur", at: r.finished_at, product: `${r.mmpay_subscriptions?.product_title ?? "Assinatura"} · prestação ${r.cycle_number}`, buyer: r.mmpay_subscriptions?.customer_name ?? null, city: null, country: null, lat: null, lng: null })),
  ];
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const payBase = "id, status, created_at, amount_cents, currency, mmpay_links(title)";
  const payQuery = (cols: string) => db.from("mmpay_payments").select(cols).gte("created_at", since).order("created_at", { ascending: false }).limit(50);
  let pay: any = await payQuery(`${payBase}, buyer_city, buyer_country, buyer_lat, buyer_lng`);
  if (pay.error) pay = await payQuery(payBase);
  const payingNow: PayingNow[] = ((pay.data ?? []) as any[]).map(r => ({ id: r.id, status: String(r.status), at: r.created_at, amountCents: r.amount_cents, currency: r.currency ?? "eur", product: r.mmpay_links?.title ?? "MMpay", city: r.buyer_city ?? null, country: r.buyer_country ?? null, lat: r.buyer_lat ?? null, lng: r.buyer_lng ?? null }));
  return { sales: sales.sort((a, b) => b.at.localeCompare(a.at)), payingNow, monthStartIso: w.startIso, monthEndIso: w.endIso };
});
