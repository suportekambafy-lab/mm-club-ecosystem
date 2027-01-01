import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertWebinarAccess } from "./super-admin";
import { soldProduct } from "@/lib/mmpay/order-bump";
import { KLARNA_NO_ANSWER, KLARNA_REASONS_SINCE } from "@/lib/mmpay/klarna-failure";

export type CommercialTransaction = {
  id: string; source: "MMpay" | "Prestação MMpay" | "Assinatura"; amountCents: number; currency: string; status: string; date: string; buyer: string | null; email: string | null; method: string | null; product: string | null;
  /** Detalhes mostrados ao abrir a transação. */
  phone: string | null; country: string | null; city: string | null; createdAt: string; paidAt: string | null; channel: string | null; seller: string | null; reference: string | null; linkCode: string | null; installment: string | null;
  /** Lead do pipeline com o mesmo email, para ver se o lead comprou ou só tentou. */
  leadId: string | null; leadStatus: string | null;
  /** Venda (ou tentativa) do Comercial; false = webinar e outras vendas diretas. */
  commercial: boolean;
  /** Porque é que o pagamento não aconteceu (Klarna), em português; null quando não se sabe. */
  failureReason: string | null; failureCode: string | null;
};

/** Motivo de uma tentativa Klarna que não foi paga: o guardado, ou "sem resposta" quando ficou pendente mais de 30 min. */
function mmpayFailure(r: any): { failureReason: string | null; failureCode: string | null } {
  if (r.status === "paid" || r.payment_method !== "klarna") return { failureReason: null, failureCode: null };
  if (r.failure_reason) return { failureReason: r.failure_reason, failureCode: r.failure_code ?? null };
  // Antes de 15/12/2026 o site não guardava a resposta da Klarna: nessas tentativas não se sabe o motivo.
  if (r.status === "pending" && Date.parse(r.created_at) >= KLARNA_REASONS_SINCE && Date.now() - Date.parse(r.created_at) > 30 * 60_000) return { failureReason: KLARNA_NO_ANSWER, failureCode: "klarna_no_answer" };
  return { failureReason: null, failureCode: null };
}

/** Pagamentos ligados a um lead fechado no CRM. */
async function closedLeadPayments(db: any): Promise<Set<string>> {
  const out = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("leads").select("id, sale_payment_id").eq("status", "fechou").not("sale_payment_id", "is", null).order("id").range(from, from + 999);
    if (error) throw new Error("Não foi possível carregar as transações.");
    for (const l of data ?? []) out.add(l.sale_payment_id);
    if (!data || data.length < 1000) return out;
  }
}

/** O Supabase devolve no máximo 1000 linhas por pedido: com `all` lê as páginas todas, senão só a primeira. */
async function readPages(all: boolean, page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>): Promise<{ data: any[]; error: unknown }> {
  const data: any[] = [];
  for (let from = 0; ; from += 1000) {
    const res = await page(from, from + 999);
    if (res.error) return { data: [], error: res.error };
    data.push(...(res.data ?? []));
    if (!all || (res.data ?? []).length < 1000) return { data, error: null };
  }
}

/** Ecrã: as 1000 mais recentes de cada tipo. Exportar (`all`): todas. */
export const listCommercialTransactions = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ all: z.boolean().default(false) }).parse(d ?? {}))
  .handler(async ({ context, data: { all } }) => {
  await assertWebinarAccess(context);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [mm, charges, billing] = await Promise.all([
    (async () => {
      const base = "id, amount_cents, currency, status, created_at, paid_at, name, email, phone, payment_method, sale_channel, seller_id, lead_id, stripe_session_id, bump_title, mmpay_links(title, code)";
      const q = (cols: string) => readPages(all, (from, to) => db.from("mmpay_payments").select(cols).order("created_at", { ascending: false }).order("id").range(from, to) as any);
      // Tenta com as colunas mais recentes (motivo da falha, cidade) e cai para as antigas se a base ainda não as tiver.
      const full: any = await q(`${base}, buyer_city, buyer_country, failure_code, failure_reason`);
      if (!full.error) return full;
      const withGeo: any = await q(`${base}, buyer_city, buyer_country`);
      return withGeo.error ? ((await q(base)) as any) : withGeo;
    })(),
    readPages(all, (from, to) => db.from("mmpay_subscription_charges").select("id, amount_cents, status, created_at, finished_at, cycle_number, subscription_id, mmpay_subscriptions(id, customer_name, customer_email, customer_phone, product_title, total_cycles, viva_initial_order_code)").gt("cycle_number", 1).order("created_at", { ascending: false }).order("id").range(from, to)),
    readPages(all, (from, to) => db.from("billing_payments").select("id, amount_cents, currency, status, created_at, paid_at, method, gateway, user_id").order("created_at", { ascending: false }).order("id").range(from, to)),
  ]);
  if (mm.error || charges.error || billing.error) throw new Error("Não foi possível carregar as transações.");
  const sellerIds = ((mm.data ?? []) as any[]).map(r => r.seller_id).filter(Boolean) as string[];
  const userIds = [...new Set([...(billing.data ?? []).map(b => b.user_id), ...sellerIds])];
  const profiles: { id: string; display_name: string | null }[] = [], customers: { user_id: string; email: string | null }[] = [];
  for (let i = 0; i < userIds.length; i += 150) {
    const chunk = userIds.slice(i, i + 150);
    const [p, c] = await Promise.all([db.from("profiles").select("id, display_name").in("id", chunk), db.from("billing_customers").select("user_id, email").in("user_id", chunk)]);
    profiles.push(...(p.data ?? [])); customers.push(...(c.data ?? []));
  }
  const nameOf = (id: string | null) => (id ? profiles.find(p => p.id === id)?.display_name ?? null : null);
  // De quem é cada venda, com as mesmas regras do faturamento e das comissões do Comercial.
  const { isCommercialPayment } = await import("./commercial-scope-rules");
  const { resolveSubscriptionOwners } = await import("./installment-commissions.server");
  const subs = new Map(((charges.data ?? []) as any[]).filter(c => c.mmpay_subscriptions).map(c => [c.subscription_id as string, c.mmpay_subscriptions]));
  const [owners, closedLeads] = await Promise.all([
    resolveSubscriptionOwners([...subs.values()], { withSdr: false }),
    closedLeadPayments(db),
  ]);
  const rows: CommercialTransaction[] = [
    ...((mm.data ?? []) as any[]).map(r => ({ id: `mmpay:${r.id}`, source: "MMpay" as const, amountCents: r.amount_cents, currency: r.currency, status: r.status, date: r.paid_at ?? r.created_at, buyer: r.name, email: r.email, method: r.payment_method, product: soldProduct(r.mmpay_links?.title, r.bump_title), phone: r.phone ?? null, country: r.buyer_country ?? null, city: r.buyer_city ?? null, createdAt: r.created_at, paidAt: r.paid_at ?? null, channel: r.sale_channel ?? null, seller: nameOf(r.seller_id), reference: r.stripe_session_id ?? null, linkCode: r.mmpay_links?.code ?? null, installment: null, leadId: null, leadStatus: null, commercial: isCommercialPayment(r, closedLeads.has(r.id)), ...mmpayFailure(r) })),
    ...(charges.data ?? []).map((r: any) => ({ id: `charge:${r.id}`, source: "Prestação MMpay" as const, amountCents: r.amount_cents, currency: "EUR", status: r.status, date: r.finished_at ?? r.created_at, buyer: r.mmpay_subscriptions?.customer_name ?? null, email: r.mmpay_subscriptions?.customer_email ?? null, method: null, product: `${r.mmpay_subscriptions?.product_title ?? "Assinatura"} · prestação ${r.cycle_number}`, phone: r.mmpay_subscriptions?.customer_phone ?? null, country: null, city: null, createdAt: r.created_at, paidAt: r.finished_at ?? null, channel: null, seller: null, reference: r.mmpay_subscriptions?.viva_initial_order_code ?? null, linkCode: null, installment: `${r.cycle_number}${r.mmpay_subscriptions?.total_cycles ? ` de ${r.mmpay_subscriptions.total_cycles}` : ""}`, leadId: null, leadStatus: null, commercial: owners.get(r.subscription_id)?.commercial ?? false, failureReason: null, failureCode: null })),
    ...(billing.data ?? []).map(r => ({ id: `billing:${r.id}`, source: "Assinatura" as const, amountCents: r.amount_cents, currency: r.currency, status: String(r.status), date: r.paid_at ?? r.created_at, buyer: nameOf(r.user_id), email: customers.find(c => c.user_id === r.user_id)?.email ?? null, method: r.method ?? r.gateway, product: null, phone: null, country: null, city: null, createdAt: r.created_at, paidAt: r.paid_at ?? null, channel: null, seller: null, reference: null, linkCode: null, installment: null, leadId: null, leadStatus: null, commercial: false, failureReason: null, failureCode: null })),
  ];
  // Liga cada transação ao lead com o mesmo email (prefere o lead completo).
  const { data: leads } = await readPages(true, (from, to) => db.from("leads").select("id, email, status").not("email", "is", null).order("id").range(from, to));
  const byEmail = new Map<string, { id: string; status: string }>();
  for (const l of leads as { id: string; email: string | null; status: string }[]) {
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
/**
 * Live View do Comercial: só vendas do Comercial (pedido do victor, 10/12/2026), com as mesmas regras
 * do Início (lead fechado no CRM, pagamento de closer, fecho à mão). Com scope "all" (/webinar): todas as vendas.
 */
export const listLiveSales = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ scope: z.enum(["comercial", "all"]).default("comercial") }).parse(d ?? {}))
  .handler(async ({ context, data: { scope } }) => {
  await assertWebinarAccess(context);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { monthlyWindow } = await import("./goal-rules");
  const { loadAllSales } = await import("./commercial-month.server");
  const { isCommercial } = await import("./commercial-scope-rules");
  const w = monthlyWindow(new Date());
  const month = await loadAllSales(w.startIso, w.endIso, "full");
  // As prestações de um plano com total definido não são vendas novas: o valor total já contou no dia da venda.
  const rows = month.rows.filter(r => r.grossCents > 0 && (scope === "all" || isCommercial(r.origin)));
  // Cidade de quem pagou (para o globo), quando a base já tem essas colunas.
  const ids = rows.filter(r => r.kind === "mmpay").map(r => r.id);
  const geo = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await db.from("mmpay_payments").select("id, currency, buyer_city, buyer_country, buyer_lat, buyer_lng").in("id", ids.slice(i, i + 150));
    if (error) break; // a base ainda sem as colunas da cidade
    for (const r of (data ?? []) as any[]) geo.set(r.id, r);
  }
  const sales: LiveSale[] = rows.map(r => {
    const g = r.kind === "mmpay" ? geo.get(r.id) : null;
    return { id: `${r.kind}:${r.id}`, amountCents: r.grossCents, currency: g?.currency ?? "eur", at: r.at, product: r.product ?? "Fecho à mão", buyer: r.buyer, city: g?.buyer_city ?? null, country: g?.buyer_country ?? null, lat: g?.buyer_lat ?? null, lng: g?.buyer_lng ?? null };
  });
  if (scope === "all") for (const c of month.renewals) sales.push({ id: `charge:${c.id}`, amountCents: c.cents, currency: "eur", at: c.at, product: c.product ?? "Assinatura", buyer: c.buyer, city: null, country: null, lat: null, lng: null });
  // "A pagar" agora: só checkouts abertos por um link do Comercial (pagamento já com lead ou canal closer).
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const payBase = "id, status, created_at, amount_cents, currency, sale_channel, lead_id, bump_title, mmpay_links(title)";
  const payQuery = (cols: string) => db.from("mmpay_payments").select(cols).gte("created_at", since).order("created_at", { ascending: false }).limit(50);
  let pay: any = await payQuery(`${payBase}, buyer_city, buyer_country, buyer_lat, buyer_lng`);
  if (pay.error) pay = await payQuery(payBase);
  const payingNow: PayingNow[] = ((pay.data ?? []) as any[]).filter(r => scope === "all" || r.sale_channel === "closer" || r.lead_id).map(r => ({ id: r.id, status: String(r.status), at: r.created_at, amountCents: r.amount_cents, currency: r.currency ?? "eur", product: soldProduct(r.mmpay_links?.title ?? "MMpay", r.bump_title)!, city: r.buyer_city ?? null, country: r.buyer_country ?? null, lat: r.buyer_lat ?? null, lng: r.buyer_lng ?? null }));
  return { sales: sales.sort((a, b) => b.at.localeCompare(a.at)), payingNow, monthStartIso: w.startIso, monthEndIso: w.endIso };
});

