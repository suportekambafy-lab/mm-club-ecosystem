/**
 * MMpay — links de pagamento de vendas avulsas com a identidade MM Club.
 * O checkout é feito pela Viva (e Klarna direta). O Stripe já não é usado:
 * criar, editar ou apagar um link não chama o Stripe. Sem acessos associados.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { effectiveMethods, generateMmpayCode, validateMmpayLinkInput, type MmpayMethod } from "@/lib/mmpay/rules";
import { baseSaleCents, bumpColumns, bumpOf, soldProduct, validateOrderBump, withBump, type OrderBump } from "@/lib/mmpay/order-bump";
import { linkKindOf, validateLinkKind, type LinkKind } from "@/lib/mmpay/link-kind";
import { getPriceById } from "./catalog.server";
import { installmentAmounts, isValidSchedule, type BillingInterval } from "@/lib/mmpay/subscription-rules";
import { getStripeCheckout } from "./stripe.server";

export type MmpayLinkRow = {
  deleted_at?: string | null;
  id: string;
  code: string;
  title: string;
  price_id: string | null;
  custom_amount_cents: number | null;
  custom_description: string | null;
  description: string | null;
  cover_url: string | null;
  stripe_product_id: string | null;
  stripe_price_id: string | null;
  created_by: string | null;
  active: boolean;
  created_at: string;
  billing_type: string;
  billing_interval: string | null;
  billing_interval_count: number | null;
  total_cycles: number | null;
  total_amount_cents: number | null;
  installment_schedule_cents?: number[] | null;
  payment_methods?: string[] | null;
  unlocks_feature?: string | null;
  bump_title?: string | null;
  bump_description?: string | null;
  bump_amount_cents?: number | null;
  bump_lifetime?: boolean | null;
  link_kind?: string | null;
};

export type MmpayBilling =
  | { type: "one_time" }
  | { type: "subscription"; interval: BillingInterval; intervalCount: number; totalCycles: number | null; totalCents?: number | null; scheduleCents?: number[] | null };

function billingOf(r: MmpayLinkRow): MmpayBilling {
  if (r.billing_type === "subscription" && r.billing_interval && r.billing_interval_count) {
    return { type: "subscription", interval: r.billing_interval as BillingInterval, intervalCount: r.billing_interval_count, totalCycles: r.total_cycles, totalCents: r.total_amount_cents, scheduleCents: r.installment_schedule_cents ?? null };
  }
  return { type: "one_time" };
}

function billingColumns(b: MmpayBilling | undefined) {
  if (!b || b.type === "one_time") return { billing_type: "one_time", billing_interval: null, billing_interval_count: null, total_cycles: null, total_amount_cents: null, installment_schedule_cents: null };
  const schedule = b.scheduleCents?.length ? b.scheduleCents : null;
  if (schedule && !(b.totalCycles && b.totalCents && isValidSchedule(schedule, b.totalCents, b.totalCycles))) {
    throw new Error("As prestações têm de ser pelo menos 1 € cada e somar exatamente o valor total.");
  }
  return { billing_type: "subscription", billing_interval: b.interval, billing_interval_count: b.intervalCount, total_cycles: b.totalCycles, total_amount_cents: b.totalCents ?? null, installment_schedule_cents: schedule };
}

/**
 * Valor de cada cobrança. Com total + número de prestações, a 1.ª prestação
 * (a que o cliente paga hoje) é a primeira fatia da divisão exata do total.
 */
export function perChargeCents(amountCents: number, billing?: MmpayBilling): number {
  if (billing?.type === "subscription" && billing.totalCycles && billing.totalCents) {
    return installmentAmounts(billing.totalCents, billing.totalCycles, billing.scheduleCents)[0];
  }
  return amountCents;
}

export type MmpayLinkView = {
  id: string;
  code: string;
  title: string;
  active: boolean;
  createdAt: string;
  amountCents: number;
  currency: string;
  description: string | null;
  coverUrl: string | null;
  paidCount: number;
  /** Quem criou o link (o closer só edita os seus). */
  createdBy: string | null;
  billing: MmpayBilling;
  /** Valor total da venda (assinaturas com prestações); igual a amountCents nas vendas únicas. */
  totalCents: number;
  paymentMethods: MmpayMethod[];
  /** Extra opcional no checkout (order bump); null quando está desligado. */
  orderBump: OrderBump | null;
  /** Comercial, webinar ou sinal; null nos links antigos sem tipo. */
  kind: LinkKind | null;
};

async function toView(rows: MmpayLinkRow[], withStats = false): Promise<MmpayLinkView[]> {
  const paid = new Map<string, number>();
  if (withStats && rows.length) {
    const { data } = await supabaseAdmin
      .from("mmpay_payments")
      .select("link_id")
      .eq("status", "paid")
      .in("link_id", rows.map((r) => r.id));
    for (const p of data ?? []) paid.set(p.link_id, (paid.get(p.link_id) ?? 0) + 1);
  }
  const out: MmpayLinkView[] = [];
  for (const r of rows) {
    let amount = r.custom_amount_cents ?? 0;
    if (r.price_id && !r.custom_amount_cents) amount = (await getPriceById(r.price_id))?.amountCents ?? 0;
    out.push({
      id: r.id,
      code: r.code,
      title: r.title,
      active: r.active,
      createdAt: r.created_at,
      amountCents: amount,
      currency: "EUR",
      description: r.description ?? r.custom_description,
      coverUrl: r.cover_url,
      paidCount: paid.get(r.id) ?? 0,
      createdBy: r.created_by ?? null,
      billing: billingOf(r),
      totalCents: r.total_amount_cents ?? amount,
      paymentMethods: effectiveMethods(r.payment_methods, r.billing_type === "subscription"),
      orderBump: bumpOf(r),
      kind: linkKindOf(r),
    });
  }
  return out;
}

export async function listMmpayLinks(): Promise<MmpayLinkView[]> {
  const { data, error } = await supabaseAdmin
    .from("mmpay_links")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return toView((data ?? []) as MmpayLinkRow[], true);
}

export async function uploadMmpayCover(mime: string, base64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("A imagem tem de ter até 5 MB.");
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabaseAdmin.storage.from("mmpay-covers").upload(path, bytes, { contentType: mime });
  if (error) throw new Error(error.message);
  return supabaseAdmin.storage.from("mmpay-covers").getPublicUrl(path).data.publicUrl;
}

export async function createMmpayLink(input: {
  createdBy: string;
  title: string;
  description: string | null;
  amountCents: number;
  coverUrl: string | null;
  billing?: MmpayBilling;
  paymentMethods?: MmpayMethod[];
  orderBump?: OrderBump | null;
  kind: LinkKind;
}): Promise<MmpayLinkView> {
  const validationError = validateMmpayLinkInput(input)
    ?? validateLinkKind(input.kind, { subscription: input.billing?.type === "subscription", bumpLifetime: Boolean(input.orderBump?.lifetime) });
  if (validationError) throw new Error(validationError);
  const chargeCents = perChargeCents(input.amountCents, input.billing);
  if (chargeCents < 100) throw new Error("Cada prestação tem de ser de pelo menos 1,00 €.");
  if (input.orderBump) {
    const bumpError = validateOrderBump(input.orderBump, { amountCents: chargeCents, subscription: input.billing?.type === "subscription" });
    if (bumpError) throw new Error(bumpError);
  }

  let row: MmpayLinkRow | null = null;
  for (let attempt = 0; attempt < 5 && !row; attempt++) {
    const { data, error } = await supabaseAdmin
      .from("mmpay_links")
      .insert({
        code: generateMmpayCode(),
        title: input.title.trim(),
        custom_amount_cents: chargeCents,
        description: input.description?.trim() || null,
        cover_url: input.coverUrl,
        created_by: input.createdBy,
        ...(input.paymentMethods ? { payment_methods: input.paymentMethods } : {}),
        ...billingColumns(input.billing),
        // Colunas da migração 0062 (ainda fora dos tipos gerados).
        ...((input.orderBump ? bumpColumns(input.orderBump) : {}) as object),
        // Migração 0065: sem a coluna, criar falha em vez de perder o tipo (um sinal passaria a dar acesso).
        ...({ link_kind: input.kind } as object),
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") continue;
      throw new Error(error.message);
    }
    row = data as MmpayLinkRow;
  }
  if (!row) throw new Error("Não foi possível gerar o link. Tenta novamente.");

  return (await toView([row]))[0];
}

export async function updateMmpayLink(input: {
  id: string;
  title: string;
  description: string | null;
  amountCents: number;
  coverUrl: string | null;
  billing?: MmpayBilling;
  paymentMethods?: MmpayMethod[];
  orderBump?: OrderBump | null;
  kind?: LinkKind | null;
}): Promise<MmpayLinkView> {
  const validationError = validateMmpayLinkInput(input);
  if (validationError) throw new Error(validationError);
  const { data, error } = await supabaseAdmin.from("mmpay_links").select("*").eq("id", input.id).maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as MmpayLinkRow | null;
  if (!row) throw new Error("Este link já não existe.");
  const chargeCents = perChargeCents(input.amountCents, input.billing);
  if (chargeCents < 100) throw new Error("Cada prestação tem de ser de pelo menos 1,00 €.");
  const subscription = input.billing?.type === "subscription";
  // Sem indicação sobre o extra, fica o que o link já tinha (e o novo preço tem de continuar a servir para ele).
  const bump = input.orderBump === undefined ? (subscription ? null : bumpOf(row)) : input.orderBump;
  if (bump) {
    const bumpError = validateOrderBump(bump, { amountCents: chargeCents, subscription, code: row.code, unlocksFeature: row.unlocks_feature });
    if (bumpError) throw new Error(bumpError);
  }
  const kind = input.kind === undefined ? linkKindOf(row) : input.kind;
  const kindError = validateLinkKind(kind, { subscription, bumpLifetime: Boolean(bump?.lifetime) });
  if (kindError) throw new Error(kindError);
  const productInput = {
    name: input.title.trim(),
    description: input.description?.trim() || null,
    imageUrl: input.coverUrl,
    amountCents: chargeCents,
  };
  const { data: updated, error: updateError } = await supabaseAdmin.from("mmpay_links").update({
    title: productInput.name,
    description: productInput.description,
    custom_description: productInput.description,
    custom_amount_cents: chargeCents,
    cover_url: input.coverUrl,
    ...(input.paymentMethods ? { payment_methods: input.paymentMethods } : {}),
    ...billingColumns(input.billing),
    ...((bump || row.bump_title ? bumpColumns(bump) : {}) as object),
    ...((kind !== linkKindOf(row) ? { link_kind: kind } : {}) as object),
  }).eq("id", input.id).select("*").single();
  if (updateError) throw new Error(updateError.message);
  return (await toView([updated as MmpayLinkRow], true))[0];
}

export async function setMmpayLinkActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabaseAdmin.from("mmpay_links").update({ active }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Elimina um link (soft delete; os pagamentos registados ficam). */
export async function deleteMmpayLink(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin.from("mmpay_links").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as MmpayLinkRow | null;
  if (!row || row.deleted_at) throw new Error("Este link já não existe.");

  // Duplicated links share cover URLs. Link deletion must not delete their image.

  // Soft delete: sales history must survive link deletion (FK is RESTRICT).
  const { error: delError } = await supabaseAdmin
    .from("mmpay_links")
    .update({ deleted_at: new Date().toISOString(), active: false })
    .eq("id", id);
  if (delError) throw new Error(delError.message);
}

async function getRow(code: string): Promise<MmpayLinkRow | null> {
  const { data, error } = await supabaseAdmin.from("mmpay_links").select("*").eq("code", code).is("deleted_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  return data as MmpayLinkRow | null;
}

export async function getPublicMmpayLink(code: string): Promise<MmpayLinkView | null> {
  const row = await getRow(code);
  return row ? (await toView([row]))[0] : null;
}

/** Cidade aproximada de quem paga (cabeçalhos de geolocalização da Vercel). Nunca guarda o IP. */
async function buyerGeo(): Promise<Record<string, string | number>> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const h = getRequest().headers;
    const text = (k: string) => { const v = h.get(k); if (!v) return null; try { return decodeURIComponent(v).slice(0, 120); } catch { return v.slice(0, 120); } };
    const num = (k: string) => { const v = Number(h.get(k)); return Number.isFinite(v) && h.get(k) ? v : null; };
    const geo: Record<string, string | number> = {};
    const country = text("x-vercel-ip-country"), city = text("x-vercel-ip-city"), lat = num("x-vercel-ip-latitude"), lng = num("x-vercel-ip-longitude");
    if (country) geo.buyer_country = country;
    if (city) geo.buyer_city = city;
    if (lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) { geo.buyer_lat = lat; geo.buyer_lng = lng; }
    return geo;
  } catch { return {}; }
}

/** Regista o pagamento pendente com a cidade; se a base ainda não tiver essas colunas, regista sem elas. */
async function insertPendingPayment(row: Record<string, unknown>): Promise<void> {
  const geo = await buyerGeo();
  if (Object.keys(geo).length) {
    const { error } = await supabaseAdmin.from("mmpay_payments").insert({ ...row, ...geo } as never);
    if (!error) return;
    if (!/buyer_/.test(`${error.message ?? ""} ${(error as { details?: string }).details ?? ""}`)) { console.error("mmpay_payments insert failed", error.message); return; }
  }
  const { error } = await supabaseAdmin.from("mmpay_payments").insert(row as never);
  if (!error) return;
  // Base ainda sem as colunas do motivo da falha (migração 0052): guarda a tentativa sem o motivo.
  if (/failure_/.test(`${error.message ?? ""}`) && ("failure_code" in row || "failure_reason" in row)) {
    const { failure_code: _c, failure_reason: _r, ...rest } = row;
    const retry = await supabaseAdmin.from("mmpay_payments").insert(rest as never);
    if (!retry.error) return;
  }
  console.error("mmpay_payments insert failed", error.message);
}

/**
 * Marca uma tentativa Klarna como falhada/cancelada com o motivo em português.
 * Só mexe em tentativas ainda pendentes; sem a migração 0052 muda só o estado.
 */
async function markKlarnaFailure(paymentId: string, failure: import("@/lib/mmpay/klarna-failure").KlarnaFailure): Promise<void> {
  const base = { status: failure.status };
  const { error } = await supabaseAdmin
    .from("mmpay_payments")
    .update({ ...base, failure_code: failure.code, failure_reason: failure.reason } as never)
    .eq("id", paymentId)
    .eq("status", "pending");
  if (!error) return;
  if (/failure_/.test(error.message ?? "")) {
    await supabaseAdmin.from("mmpay_payments").update(base as never).eq("id", paymentId).eq("status", "pending");
    return;
  }
  console.error("mmpay klarna failure not saved", error.message);
}

/** Lê o erro da Klarna (API) num motivo em português. */
async function klarnaFailureFromError(stage: "session" | "order", err: unknown) {
  const { KlarnaApiError } = await import("./klarna.server");
  const { klarnaApiFailure } = await import("@/lib/mmpay/klarna-failure");
  if (err instanceof KlarnaApiError) return klarnaApiFailure(stage, err.errorCode, err.errorMessages);
  const msg = err instanceof Error ? err.message : String(err);
  if (/não está configurada/.test(msg)) return klarnaApiFailure(stage, "NOT_CONFIGURED", []);
  return klarnaApiFailure(stage, null, [msg]);
}

type SaleAttribution = { lead_id: string | null; seller_id: string | null; sale_channel: "direta" | "closer" | "suporte"; support_thread_id?: string | null };

/**
 * Canal e vendedor de um pagamento: um ?ref= de um lead torna a venda do closer;
 * um ?ref= enviado no chat de suporte torna-a do suporte (atendente, ou nenhum quando foi a IA).
 */
async function attributionFor(linkId: string, ref?: string | null): Promise<SaleAttribution> {
  const direct: SaleAttribution = { lead_id: null, seller_id: null, sale_channel: "direta" };
  if (!ref) return direct;
  const { data } = await supabaseAdmin.from("mmpay_lead_refs").select("lead_id, seller_id").eq("token", ref).eq("link_id", linkId).maybeSingle();
  if (data) return { lead_id: data.lead_id, seller_id: data.seller_id, sale_channel: "closer" };
  try {
    const { data: s, error } = await (supabaseAdmin as any).from("support_payment_refs").select("thread_id, agent_id").eq("token", ref).eq("link_id", linkId).maybeSingle();
    if (!error && s) return { lead_id: null, seller_id: s.agent_id ?? null, sale_channel: "suporte", support_thread_id: s.thread_id };
  } catch { /* tabela ainda por criar: venda direta */ }
  return direct;
}

/** O que cobrar por este link, com o extra se o cliente o escolheu, e o que fica copiado no pagamento. */
function chargeFor(link: MmpayLinkRow, view: MmpayLinkView, wantsBump: boolean | undefined) {
  const bump = wantsBump ? view.orderBump : null;
  // Desligado enquanto o cliente tinha a página aberta: não cobrar outra coisa sem ele saber.
  if (wantsBump && !bump) throw new Error("O extra que escolheste já não está disponível. Atualiza a página e tenta de novo.");
  return {
    ...withBump(view.amountCents, link.title, bump),
    bumpRow: bump ? { bump_title: bump.title, bump_amount_cents: bump.amountCents, bump_lifetime: bump.lifetime } : {},
  };
}

/** Abre o checkout Viva.com (cartão, MB WAY, Apple Pay e Google Pay). */
export async function startMmpayCheckout(input: {
  code: string;
  email: string;
  name?: string | null;
  phone?: string | null;
  origin: string;
  method?: "card" | "mb_way";
  ref?: string | null;
  bump?: boolean;
}): Promise<{ checkoutUrl: string }> {
  const link = await getRow(input.code);
  if (!link || !link.active) throw new Error("Este link de pagamento já não está disponível.");
  const email = input.email.trim().toLowerCase();
  const view = (await toView([link]))[0];
  if (view.amountCents < 100) throw new Error("Este link não tem preço válido.");
  if (!view.paymentMethods.includes(input.method ?? "card")) throw new Error("Este método de pagamento não está disponível neste link.");

  const charge = chargeFor(link, view, input.bump);

  const { createVivaOrder } = await import("./viva.server");
  const order = await createVivaOrder({
    amountCents: charge.amountCents,
    title: charge.title,
    email,
    name: input.name,
    phone: input.phone,
    reference: link.code,
    allowRecurring: link.billing_type === "subscription",
  });

  await insertPendingPayment({
    link_id: link.id,
    stripe_session_id: `vvo_${order.orderCode}`,
    email,
    name: input.name ?? null,
    phone: input.phone ?? null,
    amount_cents: charge.amountCents,
    ...charge.bumpRow,
    status: "pending",
    ...(await attributionFor(link.id, input.ref)),
  });
  return { checkoutUrl: order.checkoutUrl };
}

/** Descobre a que link pertence uma ordem Viva (página de retorno). */
export async function resolveVivaReturn(
  orderCode: string,
): Promise<{ code: string | null; redirect?: string }> {
  const { data } = await supabaseAdmin
    .from("mmpay_payments")
    .select("link_id")
    .eq("stripe_session_id", `vvo_${orderCode}`)
    .maybeSingle();
  if (!data) {
    // Compras da plataforma pagas na Viva (ex.: créditos do MM Studio).
    const { data: bp } = await supabaseAdmin
      .from("billing_payments")
      .select("id")
      .eq("gateway", "viva")
      .eq("gateway_payment_id", orderCode)
      .maybeSingle();
    if (!bp) {
      const { cardOrderSubscription } = await import("./mmpay-card-link.server");
      if (!(await cardOrderSubscription(orderCode, null))) return { code: null };
      const done = await settleVivaOrder(orderCode).catch((e) => { console.error("[viva cartão]", e); return { paid: false }; });
      return { code: null, redirect: `/cartao/${done.paid ? "concluido" : "por-confirmar"}` };
    }
    const { handleGatewayPayment } = await import("./commands.server");
    await handleGatewayPayment("viva", orderCode).catch((e) => console.error("[viva return]", e));
    return { code: null, redirect: "/ferramentas/studio?topup=success" };
  }
  const { data: link } = await supabaseAdmin.from("mmpay_links").select("code").eq("id", data.link_id).maybeSingle();
  return { code: link?.code ?? null };
}

/** Este pagamento dá acesso ao clube? Um link do tipo Sinal nunca dá. Abaixo de 197 € é um sinal, exceto num link de adesão completa (FULL_ACCESS_LINK_CODES) ou quando completa sinais anteriores do mesmo cliente. */
export async function paymentGivesClubAccess(pay: { id: string; link_id: string; email: string | null; amount_cents: number; paid_at: string | null }): Promise<boolean> {
  const { saleGivesAccess, depositsComplete } = await import("@/lib/mmpay/deposit-rules");
  // O extra (order bump) não conta para os 197 €: um sinal com um extra continua a ser um sinal.
  const { data: saved, error: savedError } = await supabaseAdmin.from("mmpay_payments").select("*").eq("id", pay.id).maybeSingle();
  if (savedError) throw savedError;
  const cents = baseSaleCents({ amount_cents: pay.amount_cents, bump_amount_cents: (saved as { bump_amount_cents?: number | null } | null)?.bump_amount_cents });
  const { data: linkRow, error } = await supabaseAdmin.from("mmpay_links").select("*").eq("id", pay.link_id).maybeSingle();
  if (error) throw error;
  const link = linkRow as MmpayLinkRow | null;
  // Um link de sinal nunca dá acesso, nem somado a outros sinais. O resto paga-se por um link normal, que conta com o sinal.
  if (link && linkKindOf(link) === "sinal") return false;
  if (saleGivesAccess(cents, link ? { billingType: link.billing_type, totalCents: link.total_amount_cents, unlocksFeature: link.unlocks_feature ?? null, code: link.code, kind: link.link_kind } : null)) return true;
  if (link?.billing_type === "subscription" || !pay.email) return false;
  const { data: rows, error: rowsError } = await supabaseAdmin
    .from("mmpay_payments")
    .select("*,mmpay_links!inner(billing_type,unlocks_feature)")
    .eq("email", pay.email.trim().toLowerCase())
    .eq("status", "paid")
    .neq("id", pay.id);
  if (rowsError) throw rowsError;
  // Prestações e extras têm as suas próprias regras: não contam como sinal.
  const others = (rows ?? []).filter((r) => r.mmpay_links.billing_type !== "subscription" && !r.mmpay_links.unlocks_feature);
  if (!others.length) return false;
  const { data: grants, error: grantsError } = await supabaseAdmin
    .from("entitlement_grants")
    .select("source_id")
    .eq("source", "purchase")
    .eq("feature_key", "academy.access")
    .is("revoked_at", null)
    .in("source_id", others.map((r) => r.id));
  if (grantsError) throw grantsError;
  return depositsComplete(
    { id: pay.id, amountCents: cents, paidAt: pay.paid_at },
    others.map((r) => ({ id: r.id, amountCents: baseSaleCents(r), paidAt: r.paid_at })),
    new Set((grants ?? []).map((g) => g.source_id).filter((v): v is string => Boolean(v))),
  );
}

/**
 * Dá 6 meses de acesso ao MM Club (ou acesso sem fim, com o extra vitalício) a quem pagou um link MMpay (cria conta se preciso). Idempotente por pagamento.
 * Um sinal (link do tipo Sinal, ou abaixo de 197 €) não cria conta, não dá acesso e não envia o email de boas-vindas.
 */
export async function grantMmpayClubAccess(sessionRef: string): Promise<void> {
  try {
    const { data: pay } = await supabaseAdmin
      .from("mmpay_payments")
      .select("id,link_id,email,name,status,amount_cents,paid_at")
      .eq("stripe_session_id", sessionRef)
      .maybeSingle();
    if (!pay || pay.status !== "paid" || !pay.email) return;
    if (!(await paymentGivesClubAccess(pay))) {
      console.log("[mmpay] sinal: sem acesso ao clube", pay.id);
      return;
    }
    const email = pay.email.trim().toLowerCase();
    const { findUserIdByEmail } = await import("./guest.server");
    let userId = await findUserIdByEmail(email);
    let newPassword: string | null = null;
    const { createMemberWithPassword, sendNewMemberAccess } = await import("@/lib/member-onboarding.server");
    if (!userId) {
      try {
        const account = await createMemberWithPassword(supabaseAdmin, email, pay.name);
        userId = account.id;
        newPassword = account.password;
      } catch (error) {
        // Simultaneous settlements may already have created this account. Never reset its password.
        userId = await findUserIdByEmail(email);
        if (!userId) throw error;
      }
    }
    if (!userId) return;
    const { error } = await supabaseAdmin.rpc("grant_mmpay_club_access", { _user_id: userId, _payment_id: pay.id });
    if (error) throw error;
    if (userId && newPassword) {
      try {
        await sendNewMemberAccess({ email, name: pay.name, password: newPassword, eventId: pay.id, accessDescription: "O teu pagamento foi confirmado e o teu acesso ao MM Club já está ativo." });
      } catch {
        console.error("[mmpay] falha ao enviar email de boas-vindas", pay.id);
      }
    }
  } catch (e) {
    console.error("[mmpay] falha ao dar acesso ao clube", sessionRef, e);
  }
}

/** Push "Nova venda" para a equipa comercial, para cada pagamento que acabou de passar a pago. */
async function notifyStaffOfPaid(rows: { id: string }[] | null): Promise<void> {
  if (!rows?.length) return;
  const { notifyStaffMmpaySale } = await import("@/lib/commercial/staff-push.server");
  await Promise.all([
    ...rows.map((r) => notifyStaffMmpaySale(r.id)),
    ...rows.map((r) => reportMetaPurchase(r.id)),
  ]);
}

/** event_id da compra no Meta: o mesmo no pixel (página do checkout) e no servidor. */
export function metaPurchaseEventId(paymentId: string): string {
  return `mmpay_${paymentId}`;
}

/** O pedido atual vem do navegador de quem comprou (não de um webhook)? Devolve IP e user agent. */
async function buyerBrowser(): Promise<{ ip: string | null; userAgent: string | null; fbp: string | null; fbc: string | null }> {
  const none = { ip: null, userAgent: null, fbp: null, fbc: null };
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    if (new URL(req.url).pathname.startsWith("/api/")) return none;
    const h = req.headers;
    const cookie = h.get("cookie") ?? "";
    const read = (name: string) => cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1] ?? null;
    return {
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null,
      userAgent: h.get("user-agent"),
      fbp: read("_fbp"),
      fbc: read("_fbc"),
    };
  } catch {
    return none;
  }
}

/**
 * Compra para a API de conversões da Meta, enviada uma vez quando a venda passa a paga
 * (webhook da Viva/Stripe ou regresso ao checkout). Nunca parte o pagamento.
 */
async function reportMetaPurchase(paymentId: string): Promise<void> {
  try {
    const { metaCapiConfigured, sendMetaServerEvent } = await import("@/lib/meta/capi.server");
    if (!metaCapiConfigured()) return;
    const { data: p } = await supabaseAdmin.from("mmpay_payments").select("*").eq("id", paymentId).maybeSingle();
    if (!p || p.status !== "paid") return;
    const row = p as typeof p & { buyer_country?: string | null; buyer_city?: string | null };
    const { data: link } = await supabaseAdmin.from("mmpay_links").select("code,title").eq("id", row.link_id).maybeSingle();
    const parts = (row.name ?? "").trim().split(/\s+/).filter(Boolean);
    const browser = await buyerBrowser();
    const external = link?.code === STRIPE_EXTERNAL_LINK_CODE;
    const appUrl = (process.env.PUBLIC_SITE_URL || "https://mmclub.pt").replace(/\/+$/, "");
    await sendMetaServerEvent({
      eventName: "Purchase",
      eventId: metaPurchaseEventId(row.id),
      eventSourceUrl: link && !external ? `${appUrl}/pagar/${link.code}` : null,
      actionSource: browser.userAgent ? "website" : "system_generated",
      eventTime: row.paid_at ? Math.floor(new Date(row.paid_at).getTime() / 1000) : undefined,
      custom: {
        value: row.amount_cents / 100,
        currency: (row.currency || "eur").toUpperCase(),
        content_name: link?.title ?? undefined,
        content_ids: link && !external ? [link.code] : undefined,
        content_type: "product",
        order_id: row.id,
      },
      user: {
        email: row.email,
        phone: row.phone,
        firstName: parts[0] ?? null,
        lastName: parts.length > 1 ? parts[parts.length - 1] : null,
        country: row.buyer_country ?? null,
        city: row.buyer_city ?? null,
        ...browser,
      },
    });
  } catch (err) {
    console.error("[meta-capi] compra", paymentId, err);
  }
}

/** Troca de cartão de uma assinatura (link /cartao): não é uma venda, segue o seu próprio caminho. */
async function settleIfCardOrder(orderCode: string, status: { reference: string | null; transactionId: string | null; amountCents: number | null }): Promise<boolean> {
  const { data: sale, error } = await supabaseAdmin.from("mmpay_payments").select("id").eq("stripe_session_id", `vvo_${orderCode}`).maybeSingle();
  if (error) throw new Error(error.message);
  if (sale) return false;
  const { cardOrderSubscription, settleCardOrder } = await import("./mmpay-card-link.server");
  const subscriptionId = await cardOrderSubscription(orderCode, status.reference);
  if (!subscriptionId) return false;
  await settleCardOrder({ subscriptionId, orderCode, transactionId: status.transactionId, amountCents: status.amountCents ?? 0 });
  return true;
}

/** Marca uma ordem Viva como paga depois de confirmar na própria Viva. Idempotente. */
export async function settleVivaOrder(orderCode: string): Promise<{ paid: boolean; paymentId?: string; amountCents?: number }> {
  const { getVivaOrderStatus } = await import("./viva.server");
  const status = await getVivaOrderStatus(orderCode);
  if (!status.paid) return { paid: false };
  if (await settleIfCardOrder(orderCode, status)) return { paid: true };
  const update: { status: string; payment_method: string | null; paid_at: string; amount_cents?: number } = {
    status: "paid",
    payment_method: status.method,
    paid_at: new Date().toISOString(),
  };
  if (status.amountCents) update.amount_cents = status.amountCents;
  // Só quem faz a passagem para "pago" recebe linhas: o aviso à equipa sai uma única vez.
  const { data: justPaid } = await supabaseAdmin
    .from("mmpay_payments")
    .update(update)
    .eq("stripe_session_id", `vvo_${orderCode}`)
    .neq("status", "paid")
    .select("id");
  await notifyStaffOfPaid(justPaid);

  const { data: payment } = await supabaseAdmin
    .from("mmpay_payments")
    .select("id,link_id,email,name,phone,amount_cents")
    .eq("stripe_session_id", `vvo_${orderCode}`)
    .maybeSingle();
  if (payment) {
    const { data: link } = await supabaseAdmin.from("mmpay_links").select("*").eq("id", payment.link_id).maybeSingle();
    if (link && (link as MmpayLinkRow).billing_type === "subscription") {
      const { activateSubscriptionFromFirstPayment } = await import("./mmpay-subscriptions.server");
      await activateSubscriptionFromFirstPayment({
        link: link as MmpayLinkRow,
        orderCode,
        transactionId: status.transactionId,
        email: payment.email ?? "",
        name: payment.name,
        phone: payment.phone,
        amountCents: status.amountCents ?? payment.amount_cents,
      });
    }
  }
  await grantMmpayClubAccess(`vvo_${orderCode}`);
  return { paid: true, paymentId: payment?.id, amountCents: payment?.amount_cents };
}

/** Confirma o pagamento ao regressar do checkout (Viva vvo_ ou Stripe cs_ antigos). */
export async function confirmMmpayPayment(code: string, sessionId: string): Promise<{ paid: boolean; paymentId?: string; amountCents?: number }> {
  const link = await getRow(code);
  if (!link) return { paid: false };
  if (sessionId.startsWith("vvo_")) {
    const { data } = await supabaseAdmin
      .from("mmpay_payments")
      .select("id")
      .eq("stripe_session_id", sessionId)
      .eq("link_id", link.id)
      .maybeSingle();
    if (!data) return { paid: false };
    return settleVivaOrder(sessionId.slice(4));
  }
  const session = await getStripeCheckout(sessionId);
  if (session.metadata?.mmpay_link_id !== link.id) return { paid: false };
  const paid = session.payment_status === "paid";
  const pi = session.payment_intent;
  const method = typeof pi === "object" && pi ? (pi.payment_method?.type ?? null) : null;
  const { data: stripeUpdated } = await supabaseAdmin
    .from("mmpay_payments")
    .update({
      status: paid ? "paid" : session.payment_status,
      amount_cents: session.amount_total ?? link.custom_amount_cents ?? 0,
      payment_method: method,
      paid_at: paid ? new Date().toISOString() : null,
    })
    .eq("stripe_session_id", sessionId)
    .neq("status", "paid")
    .select("id");
  if (paid) await notifyStaffOfPaid(stripeUpdated);
  if (paid) await grantMmpayClubAccess(sessionId);
  if (!paid) return { paid };
  const { data: paidRow } = await supabaseAdmin.from("mmpay_payments").select("id").eq("stripe_session_id", sessionId).maybeSingle();
  return { paid, paymentId: paidRow?.id };
}

/** Inicia um pagamento Klarna direto: cria a sessão e regista o pagamento pendente. */
export async function startKlarnaMmpayPayment(input: {
  code: string;
  email: string;
  name?: string | null;
  phone?: string | null;
  ref?: string | null;
  bump?: boolean;
}): Promise<{ clientToken: string; sessionRef: string }> {
  const link = await getRow(input.code);
  if (!link || !link.active) throw new Error("Este link de pagamento já não está disponível.");
  const email = input.email.trim().toLowerCase();
  if (link.billing_type === "subscription") throw new Error("Assinaturas não podem ser pagas com Klarna.");
  if (!effectiveMethods(link.payment_methods, false).includes("klarna")) throw new Error("Klarna não está disponível neste link.");
  const view = (await toView([link]))[0];
  if (view.amountCents < 100) throw new Error("Este link não tem preço válido.");

  const charge = chargeFor(link, view, input.bump);

  const { createKlarnaSession } = await import("./klarna.server");
  let session: { sessionId: string; clientToken: string };
  try {
    session = await createKlarnaSession({
      amountCents: charge.amountCents,
      title: charge.title,
      email,
      phone: input.phone ?? undefined,
      reference: link.code,
    });
  } catch (err) {
    // A Klarna nem abriu: fica registada a tentativa com o motivo, para a equipa ver nas transações.
    const failure = await klarnaFailureFromError("session", err);
    console.error("klarna session failed", failure.code);
    await insertPendingPayment({
      link_id: link.id,
      stripe_session_id: `kpf_${crypto.randomUUID()}`,
      email,
      name: input.name ?? null,
      phone: input.phone ?? null,
      amount_cents: charge.amountCents,
      ...charge.bumpRow,
      status: failure.status,
      payment_method: "klarna",
      failure_code: failure.code,
      failure_reason: failure.reason,
      ...(await attributionFor(link.id, input.ref)),
    });
    throw new Error("O Klarna não está disponível para este pagamento. Experimenta cartão ou MB WAY.");
  }
  const sessionRef = `kps_${session.sessionId}`;
  await insertPendingPayment({
    link_id: link.id,
    stripe_session_id: sessionRef,
    email,
    name: input.name ?? null,
    phone: input.phone ?? null,
    amount_cents: charge.amountCents,
    ...charge.bumpRow,
    status: "pending",
    payment_method: "klarna",
    ...(await attributionFor(link.id, input.ref)),
  });
  return { clientToken: session.clientToken, sessionRef };
}

/** Conclui o pagamento Klarna após a autorização no widget (cria a ordem capturada). */
export async function confirmKlarnaMmpayOrder(input: {
  code: string;
  sessionRef: string;
  authorizationToken: string;
}): Promise<{ paid: boolean; paymentId?: string }> {
  const link = await getRow(input.code);
  if (!link) return { paid: false };
  const { data: payment } = await supabaseAdmin
    .from("mmpay_payments")
    .select("*")
    .eq("stripe_session_id", input.sessionRef)
    .eq("link_id", link.id)
    .maybeSingle();
  if (!payment || !payment.email) return { paid: false };
  if (payment.status === "paid") return { paid: true, paymentId: payment.id };

  const { placeKlarnaOrder } = await import("./klarna.server");
  let order: { orderId: string };
  try {
    order = await placeKlarnaOrder(input.authorizationToken, {
      amountCents: payment.amount_cents,
      title: soldProduct(link.title, (payment as { bump_title?: string | null }).bump_title) ?? link.title,
      email: payment.email,
      phone: payment.phone ?? undefined,
      reference: link.code,
    });
  } catch (err) {
    const failure = await klarnaFailureFromError("order", err);
    console.error("klarna order failed", failure.code);
    await markKlarnaFailure(payment.id, failure);
    throw new Error("A Klarna não concluiu o pagamento. Experimenta outra vez ou usa cartão ou MB WAY.");
  }
  const { data: klarnaPaid } = await supabaseAdmin
    .from("mmpay_payments")
    .update({
      status: "paid",
      payment_method: "klarna",
      paid_at: new Date().toISOString(),
      stripe_session_id: `klo_${order.orderId}`,
    })
    .eq("id", payment.id)
    .select("id");
  // payment.status was checked above (not yet paid), so this request made the transition.
  await notifyStaffOfPaid(klarnaPaid);
  await grantMmpayClubAccess(`klo_${order.orderId}`);
  return { paid: true, paymentId: payment.id };
}

/**
 * O navegador conta o que a Klarna respondeu na janela (não disponível, recusado, fechado, dados a corrigir).
 * Só altera a tentativa pendente desta sessão e deste link; o motivo vem de uma lista fechada.
 */
export async function reportKlarnaClientOutcome(input: {
  code: string;
  sessionRef: string;
  outcome: import("@/lib/mmpay/klarna-failure").KlarnaClientOutcome;
  fields?: string[];
}): Promise<{ ok: boolean }> {
  const link = await getRow(input.code);
  if (!link) return { ok: false };
  const { data: payment } = await supabaseAdmin
    .from("mmpay_payments")
    .select("id,status")
    .eq("stripe_session_id", input.sessionRef)
    .eq("link_id", link.id)
    .maybeSingle();
  if (!payment || payment.status !== "pending") return { ok: false };
  const { klarnaClientFailure } = await import("@/lib/mmpay/klarna-failure");
  await markKlarnaFailure(payment.id, klarnaClientFailure(input.outcome, input.fields ?? []));
  return { ok: true };
}

/** Link escondido onde ficam as vendas feitas por links de pagamento criados diretamente no Stripe. */
const STRIPE_EXTERNAL_LINK_CODE = "stripe-externo";

async function stripeExternalLinkId(): Promise<string> {
  const find = async () => {
    const { data, error } = await supabaseAdmin.from("mmpay_links").select("id").eq("code", STRIPE_EXTERNAL_LINK_CODE).maybeSingle();
    if (error) throw new Error(error.message);
    return data?.id ?? null;
  };
  const existing = await find();
  if (existing) return existing;
  // Apagado (deleted_at) para não aparecer na lista de links do Comercial; as vendas continuam a mostrar o título.
  const { error } = await supabaseAdmin.from("mmpay_links").insert({
    code: STRIPE_EXTERNAL_LINK_CODE,
    title: "Venda Stripe (link externo)",
    description: "Vendas feitas por links de pagamento criados diretamente no Stripe.",
    active: false,
    deleted_at: new Date().toISOString(),
  } as never);
  if (error && (error as { code?: string }).code !== "23505") throw new Error(error.message);
  const id = await find();
  if (!id) throw new Error("Não foi possível criar o link das vendas Stripe.");
  return id;
}

/**
 * Regista como paga uma venda de um link de pagamento do Stripe (aviso do webhook,
 * já com assinatura confirmada) e dá o acesso ao clube como numa venda MMpay. Idempotente.
 */
export async function recordStripeLinkSale(sale: import("./stripe-webhook").StripeLinkSale): Promise<{ created: boolean }> {
  const linkId = await stripeExternalLinkId();
  const { data: inserted, error } = await supabaseAdmin
    .from("mmpay_payments")
    .insert({
      link_id: linkId,
      stripe_session_id: sale.ref,
      email: sale.email,
      name: sale.name,
      phone: sale.phone,
      amount_cents: sale.amountCents,
      currency: sale.currency,
      status: "paid",
      payment_method: sale.method,
      paid_at: new Date().toISOString(),
      sale_channel: "direta",
    } as never)
    .select("id");
  if (error) {
    if ((error as { code?: string }).code !== "23505") throw new Error(error.message);
    // Já registada (o Stripe repete avisos): só garante o acesso, que também é idempotente.
    await grantMmpayClubAccess(sale.ref);
    return { created: false };
  }
  await notifyStaffOfPaid(inserted as { id: string }[] | null);
  await grantMmpayClubAccess(sale.ref);
  return { created: true };
}

/** Guarda o método (ex.: klarna, card) de uma venda Stripe já registada. */
export async function setStripeSaleMethod(ref: string, method: string): Promise<{ found: boolean }> {
  const { data, error } = await supabaseAdmin
    .from("mmpay_payments")
    .update({ payment_method: method.slice(0, 40) })
    .eq("stripe_session_id", ref)
    .select("id");
  if (error) throw new Error(error.message);
  return { found: !!data?.length };
}
