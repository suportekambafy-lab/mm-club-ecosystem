import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { soldProduct } from "@/lib/mmpay/order-bump";
import { stopwatch } from "@/lib/perf.server";
import { leadOfManualCode, manualLeadCode, SALES_LOG_SINCE, WEBINAR_SALE_PREFIX } from "./register-sale-rules";
import { isCommercial, contractCents, hasFixedTotal, normalizeEmail, paymentOrigin, recoveryFor, saleCountsAt, type RecoveryContact, type SaleOrigin } from "./commercial-scope-rules";

/** Uma venda, com a origem que decide se conta para o Comercial. */
export type SaleRow = {
  id: string;
  /** "transfer": venda paga por fora registada no /webinar; o id é o da primeira prestação. */
  kind: "mmpay" | "lead" | "charge" | "transfer";
  /** Data em que a venda conta: o fecho do lead no CRM, ou o pagamento quando não há lead fechado. */
  at: string;
  /** Vendas pagas pelo MMpay: quando o pagamento entrou (pode ser de um mês anterior a `at`). */
  paidAt?: string | null;
  /** O que já entrou desta venda. Fora do Comercial é só o primeiro pagamento: as prestações vêm em linhas próprias. */
  cents: number;
  /** Tudo o que já entrou desta venda, com as prestações pagas até hoje, seja qual for a origem. */
  receivedCents: number;
  /** Faturamento bruto: o total do plano quando é parcelado, senão o valor pago. Numa prestação é 0 (o total já contou na venda). */
  grossCents: number;
  /** O que entrou no momento da venda (primeiro pagamento, ou o valor do fecho à mão), sem prestações seguintes. */
  firstCents?: number;
  origin: SaleOrigin;
  buyer: string | null;
  email: string | null;
  /** Telefone do cliente (pagamento, senão o WhatsApp do lead), só para a pesquisa. */
  phone?: string | null;
  product: string | null;
  /** Meio de pagamento do pagamento MMpay (ex.: Klarna, Card). */
  method: string | null;
  /** Plano parcelado/recorrente: prestações pagas, total (null = sem fim definido), próxima cobrança e estado da assinatura. */
  plan: { paid: number; cycles: number | null; nextAt?: string | null; status?: string | null } | null;
  /** Quem vendeu: quem fechou o lead, ou o vendedor gravado no pagamento. */
  sellerId: string | null;
  /** SDR: quem marcou a call do lead desta venda (null quando não há lead ou a call não foi marcada por ninguém). */
  sdrId?: string | null;
  /** Pista: quem falou com o cliente em "Recuperar checkouts" antes de ele pagar. Não muda a origem. */
  contactedBy: string | null;
  leadId: string | null;
  /** A venda conta por o lead estar fechado no CRM (e não por marcação no pagamento). */
  byLead: boolean;
};

const BATCH = 500;
const PAYMENT_COLS = "id, amount_cents, paid_at, name, email, sale_channel, seller_id, lead_id, payment_method, stripe_session_id, phone, bump_title, mmpay_links(title)";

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

/** Procura por lotes de ids, para não passar o limite do filtro `in`. */
async function byChunks<T>(values: string[], fetch: (chunk: string[]) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < values.length; i += 150) {
    const { data, error } = await fetch(values.slice(i, i + 150));
    if (error) throw new Error("Não foi possível consultar as vendas.");
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/**
 * Vendas do intervalo, cada uma uma só vez. Só para o super admin: quem chama confirma a permissão antes.
 * - Lead fechado: é venda do Comercial. Se está ligado a um pagamento MMpay, o valor vem do pagamento
 *   e conta no dia do pagamento, ou na data do fecho se o lead só foi fechado num mês posterior
 *   (saleCountsAt); senão é um fecho à mão, na data do fecho.
 * - Pagamento MMpay pago no intervalo e sem lead fechado: conta pelo canal gravado (closer, direta, suporte).
 * - Prestações seguintes pagas no intervalo: ficam de fora como venda; as de uma venda do Comercial
 *   entram no que já foi recebido dessa venda.
 */
export const SALE_SDR_ACTION = "commercial.sale_sdr";
/**
 * SDR escolhido à mão para vendas que não têm lead (não há onde o guardar na venda): fica no registo de ações,
 * uma linha por alteração, e vale a mais recente. Devolve pagamento → SDR (null = sem SDR).
 */
export async function loadSdrOverrides(paymentIds: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const ids = [...new Set(paymentIds)];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await (supabaseAdmin as any).from("admin_action_log").select("entity_id, after, created_at").eq("action", SALE_SDR_ACTION).gte("created_at", SALES_LOG_SINCE).in("entity_id", ids.slice(i, i + 150)).order("created_at", { ascending: true }).limit(5000);
    if (error) throw new Error("Não foi possível carregar os SDR das vendas.");
    for (const row of (data ?? []) as { entity_id: string; after: { sdr_id?: string | null } | null }[]) out.set(row.entity_id, row.after?.sdr_id ?? null);
  }
  return out;
}

export const REGISTER_SALE_ACTION = "commercial.register_sale";
/**
 * Produto e forma de pagamento das vendas registadas à mão (pagas por fora do MMpay): o lead não tem onde os
 * guardar, por isso vêm do registo de ações feito no momento do registo. Devolve lead → { product, method }.
 */
export async function loadManualSaleDetails(leadIds: string[]): Promise<Map<string, { product: string | null; method: string | null }>> {
  const out = new Map<string, { product: string | null; method: string | null }>();
  for (let i = 0; i < leadIds.length; i += 150) {
    const { data, error } = await (supabaseAdmin as any).from("admin_action_log").select("entity_id, after, created_at").eq("action", REGISTER_SALE_ACTION).gte("created_at", SALES_LOG_SINCE).in("entity_id", leadIds.slice(i, i + 150)).order("created_at", { ascending: true }).limit(2000);
    if (error) return out; // é só um detalhe de leitura: a venda aparece na mesma, sem o produto
    for (const row of (data ?? []) as { entity_id: string; after: { product?: unknown; method?: unknown } | null }[])
      out.set(row.entity_id, { product: typeof row.after?.product === "string" ? row.after.product : null, method: typeof row.after?.method === "string" ? row.after.method : null });
  }
  return out;
}

/**
 * Quanto detalhe carregar (pedido do victor, 15/12/2026: a Visão geral do /webinar demorava a mostrar números).
 * - "full": tudo (SDR, quem recuperou, nomes em falta). Por defeito.
 * - "names": sem SDR nem contactos de recuperação (não é preciso nos totais nem na lista do /webinar).
 * - "totals": só o necessário para somar (nem nomes em falta).
 * O valor, a data e a origem de cada venda são sempre os mesmos.
 */
export type SalesDetail = "full" | "names" | "totals";

export async function loadSales(from: string, to: string, opts: { detail?: SalesDetail } = {}): Promise<SaleRow[]> {
  const detail = opts.detail ?? "full";
  const db = supabaseAdmin as any;
  const sw = stopwatch(`loadSales:${detail}`);
  const [paidInRange, closedLeads, charges, webinarSales] = await Promise.all([
    sw.time("payments", collect<any>((o, l) => db.from("mmpay_payments").select(PAYMENT_COLS).eq("status", "paid")
      .gte("paid_at", from).lt("paid_at", to).order("id").range(o, o + l - 1))),
    sw.time("closedLeads", collect<any>((o, l) => db.from("leads")
      .select("id, nome, email, whatsapp, sale_amount_cents, sale_closed_at, sale_closed_by, sale_payment_id, call_scheduled_by").eq("status", "fechou")
      .gte("sale_closed_at", from).lt("sale_closed_at", to).order("id").range(o, o + l - 1))),
    sw.time("charges", collect<any>((o, l) => db.from("mmpay_subscription_charges")
      .select("id, amount_cents, finished_at, cycle_number, subscription_id, mmpay_subscriptions(customer_name, customer_email, customer_phone, product_title, viva_initial_order_code, total_cycles, total_amount_cents, installment_schedule_cents)").eq("status", "paid").gt("cycle_number", 1)
      .gte("finished_at", from).lt("finished_at", to).order("id").range(o, o + l - 1))),
    sw.time("webinarSales", collect<any>((o, l) => db.from("mmpay_subscription_charges")
      .select("id, amount_cents, finished_at, subscription_id, mmpay_subscriptions!inner(customer_name, customer_email, customer_phone, product_title, viva_initial_order_code, amount_cents, total_cycles, total_amount_cents, installment_schedule_cents, next_charge_at, status)").eq("status", "paid").eq("cycle_number", 1)
      .like("mmpay_subscriptions.viva_initial_order_code", `${WEBINAR_SALE_PREFIX}%`)
      .gte("finished_at", from).lt("finished_at", to).order("id").range(o, o + l - 1))),
  ]);

  // Pagamentos do intervalo que já pertencem a um lead fechado: contam como venda do Comercial.
  const leadOfPayment = new Map<string, any>();
  for (const l of closedLeads) if (l.sale_payment_id) leadOfPayment.set(l.sale_payment_id, l);
  // Pagamentos de leads fechados no intervalo, mesmo pagos fora dele.
  const known = new Map<string, any>(paidInRange.map(p => [p.id, p]));
  const missing = [...leadOfPayment.keys()].filter(id => !known.has(id));
  // Estas consultas não dependem umas das outras: correm ao mesmo tempo em vez de uma depois da outra.
  const firstCodes = [...new Set(charges.map(c => c.mmpay_subscriptions?.viva_initial_order_code).filter(Boolean).map((c: string) => `vvo_${c}`))];
  const firstPaymentsP = sw.time("firstPayments", byChunks<any>(firstCodes, chunk => db.from("mmpay_payments").select("id, sale_channel, stripe_session_id").in("stripe_session_id", chunk))
    .then(async fp => ({ fp, leads: await byChunks<any>(fp.map(p => p.id), chunk => db.from("leads").select("sale_payment_id").eq("status", "fechou").in("sale_payment_id", chunk)) })));
  const [otherLeads, missingPayments] = await Promise.all([
    sw.time(`otherLeads(${paidInRange.length})`, byChunks<any>(paidInRange.map(p => p.id).filter(id => !leadOfPayment.has(id)), chunk =>
      db.from("leads").select("id, nome, email, whatsapp, sale_amount_cents, sale_closed_at, sale_closed_by, sale_payment_id, call_scheduled_by").eq("status", "fechou").not("sale_closed_at", "is", null).in("sale_payment_id", chunk))),
    sw.time("missingPayments", byChunks<any>(missing, chunk => db.from("mmpay_payments").select(PAYMENT_COLS).in("id", chunk))),
  ]);
  const closedElsewhere = new Set(otherLeads.map(l => l.sale_payment_id as string));
  for (const p of missingPayments) known.set(p.id, p);

  // Venda já paga com lead fechado: conta no dia do pagamento, ou na data do fecho quando o lead
  // só foi fechado num mês posterior (ver saleCountsAt). Fecho à mão sem pagamento: no dia do fecho.
  const inRange = (iso: string | null | undefined) => Boolean(iso && iso >= from && iso < to);
  const countsAt = (s: { lead: any; payment: any }): string => (s.payment ? saleCountsAt(s.payment.paid_at, s.lead.sale_closed_at) : s.lead.sale_closed_at);
  const leadSales = [
    ...closedLeads.map(l => ({ lead: l, payment: l.sale_payment_id ? known.get(l.sale_payment_id) ?? null : null })),
    ...otherLeads.map(l => ({ lead: l, payment: known.get(l.sale_payment_id) ?? null })).filter(s => s.payment),
  ].filter(s => inRange(countsAt(s)));
  const loosePayments = paidInRange.filter(p => !leadOfPayment.has(p.id) && !closedElsewhere.has(p.id));

  // Planos parcelados/recorrentes: o primeiro pagamento Viva (vvo_<orderCode>) ativa a assinatura.
  const orderCode = (p: any) => (typeof p?.stripe_session_id === "string" && p.stripe_session_id.startsWith("vvo_") ? p.stripe_session_id.slice(4) : null);
  const salePayments = [...leadSales.map(s => s.payment).filter(Boolean), ...loosePayments];
  // Vendas registadas à mão (lead fechado sem pagamento MMpay): se forem parceladas, a assinatura tem o código do lead.
  const manualLeadIds = leadSales.filter(s => !s.payment).map(s => s.lead.id as string);
  const codes = [...new Set([...salePayments.map(orderCode), ...manualLeadIds.map(manualLeadCode), ...[...charges, ...webinarSales].map(c => c.mmpay_subscriptions?.viva_initial_order_code ?? null)].filter((v): v is string => Boolean(v)))];
  const manualDetailsP = detail === "full" && manualLeadIds.length ? sw.time("manualDetails", loadManualSaleDetails(manualLeadIds)) : Promise.resolve(new Map<string, { product: string | null; method: string | null }>());
  // Contactos de recuperação: só como pista ao lado de cada pagamento (não é preciso nos totais).
  const emails = detail === "full" ? [...new Set(salePayments.map(p => normalizeEmail(p.email)).filter(Boolean))] : [];
  const contactsP = sw.time(`contacts(${emails.length})`, byChunks<any>(emails, chunk => db.from("checkout_recovery").select("email, outcome, contacted_by, contacted_at").in("email", chunk)));
  const subsP = sw.time(`subs(${codes.length})`, byChunks<any>(codes, chunk => db.from("mmpay_subscriptions")
    .select("id, viva_initial_order_code, amount_cents, total_amount_cents, total_cycles, installment_schedule_cents, next_charge_at, status, product_title").in("viva_initial_order_code", chunk))
    .then(async subs => ({ subs, laterCharges: await byChunks<any>(subs.map(s => s.id), chunk => db.from("mmpay_subscription_charges")
      .select("subscription_id, amount_cents").eq("status", "paid").gt("cycle_number", 1).in("subscription_id", chunk)) })));
  const [{ subs, laterCharges }, contactRows, { fp: firstPayments, leads: firstLeads }, manualDetails] = await Promise.all([subsP, contactsP, firstPaymentsP, manualDetailsP]);
  const subByCode = new Map<string, any>(subs.map(s => [s.viva_initial_order_code, s]));
  const later = new Map<string, { count: number; cents: number }>();
  for (const c of laterCharges) {
    const t = later.get(c.subscription_id) ?? { count: 0, cents: 0 };
    t.count += 1; t.cents += c.amount_cents;
    later.set(c.subscription_id, t);
  }

  const contacts = new Map<string, RecoveryContact>();
  for (const c of contactRows) contacts.set(c.email, c);

  const fromPayment = (p: any, origin: SaleOrigin, at: string, sellerId: string | null, leadId: string | null, byLead = false, sdrId: string | null = null): SaleRow => {
    const sub = subByCode.get(orderCode(p) ?? "") ?? null;
    const extra = sub ? later.get(sub.id) ?? { count: 0, cents: 0 } : { count: 0, cents: 0 };
    const commercial = origin === "closer";
    return {
      id: p.id, kind: "mmpay", at, origin, paidAt: p.paid_at ?? null,
      // Fora do Comercial as prestações seguintes são linhas próprias ("charge"); no Comercial já vão somadas aqui.
      cents: commercial ? p.amount_cents + extra.cents : p.amount_cents,
      receivedCents: p.amount_cents + extra.cents,
      firstCents: p.amount_cents,
      grossCents: sub ? contractCents({ paidCents: p.amount_cents, ...sub }) : p.amount_cents,
      buyer: p.name ?? null, email: p.email ?? null, phone: p.phone ?? null, product: soldProduct(p.mmpay_links?.title, p.bump_title),
      method: p.payment_method ?? null,
      plan: sub ? { paid: 1 + extra.count, cycles: sub.total_cycles ?? null, nextAt: sub.next_charge_at ?? null, status: sub.status ?? null } : null,
      sellerId, sdrId, contactedBy: recoveryFor(p, contacts)?.contacted_by ?? null, leadId, byLead,
    };
  };

  // Prestações de vendas do Comercial já entram no recebido dessa venda; não aparecem outra vez.
  const linked = new Set(firstLeads.map(l => l.sale_payment_id as string));
  const commercialCodes = new Set(firstPayments.filter(p => p.sale_channel === "closer" || linked.has(p.id)).map(p => String(p.stripe_session_id).slice(4)));
  // Prestações de uma venda parcelada registada à mão: a venda é sempre do Comercial.
  for (const c of charges) { const code = c.mmpay_subscriptions?.viva_initial_order_code ?? null; if (leadOfManualCode(code)) commercialCodes.add(code); }
  // Venda registada à mão: o lead guarda o que foi pago no registo; a assinatura (se for parcelada) dá o total e as prestações seguintes.
  const fromManualLead = (l: any): SaleRow => {
    const first = l.sale_amount_cents ?? 0;
    const sub = subByCode.get(manualLeadCode(l.id)) ?? null;
    const extra = sub ? later.get(sub.id) ?? { count: 0, cents: 0 } : { count: 0, cents: 0 };
    const info = manualDetails.get(l.id) ?? null;
    return {
      id: l.id, kind: "lead", at: l.sale_closed_at, origin: "manual",
      cents: first + extra.cents, receivedCents: first + extra.cents, firstCents: first, grossCents: sub ? contractCents({ paidCents: first, ...sub }) : first,
      buyer: l.nome ?? null, email: l.email ?? null, phone: l.whatsapp ?? null, product: sub?.product_title ?? info?.product ?? null, method: info?.method ?? null,
      plan: sub ? { paid: 1 + extra.count, cycles: sub.total_cycles ?? null, nextAt: sub.next_charge_at ?? null, status: sub.status ?? null } : null,
      sellerId: l.sale_closed_by ?? null, sdrId: l.call_scheduled_by ?? null, contactedBy: null, leadId: l.id, byLead: true,
    };
  };

  const rows: SaleRow[] = [
    ...leadSales.map(({ lead: l, payment: p }): SaleRow => p
      ? { ...fromPayment(p, "closer", saleCountsAt(p.paid_at, l.sale_closed_at), l.sale_closed_by ?? p.seller_id ?? null, l.id, true, l.call_scheduled_by ?? null), phone: p.phone ?? l.whatsapp ?? null }
      : fromManualLead(l)),
    ...loosePayments.map(p => fromPayment(p, paymentOrigin(p), p.paid_at, p.seller_id ?? null, p.lead_id ?? null)),
    // Venda por transferência registada no /webinar: sempre fora do Comercial; as prestações seguintes são linhas próprias.
    ...webinarSales.map((c): SaleRow => {
      const sub = c.mmpay_subscriptions;
      const extra = later.get(c.subscription_id) ?? { count: 0, cents: 0 };
      return {
        id: c.id, kind: "transfer", at: c.finished_at, origin: "direta", cents: c.amount_cents, receivedCents: c.amount_cents + extra.cents, firstCents: c.amount_cents,
        grossCents: contractCents({ paidCents: c.amount_cents, ...sub }),
        buyer: sub.customer_name ?? null, email: sub.customer_email || null, phone: sub.customer_phone ?? null, product: sub.product_title ?? null, method: "Transferência",
        plan: sub.total_cycles > 1 ? { paid: 1 + extra.count, cycles: sub.total_cycles, nextAt: sub.next_charge_at ?? null, status: sub.status ?? null } : null,
        sellerId: null, contactedBy: null, leadId: null, byLead: false,
      };
    }),
    ...charges.filter(c => !commercialCodes.has(c.mmpay_subscriptions?.viva_initial_order_code ?? "")).map((c): SaleRow => ({
      id: c.id, kind: "charge", at: c.finished_at, cents: c.amount_cents, receivedCents: c.amount_cents, grossCents: hasFixedTotal(c.mmpay_subscriptions) ? 0 : c.amount_cents, origin: "prestacao",
      buyer: c.mmpay_subscriptions?.customer_name ?? null, email: c.mmpay_subscriptions?.customer_email ?? null, phone: c.mmpay_subscriptions?.customer_phone ?? null,
      product: `${c.mmpay_subscriptions?.product_title ?? "Assinatura"} · prestação ${c.cycle_number}`, method: null, plan: null, sellerId: null, contactedBy: null, leadId: null, byLead: false,
    })),
  ];

  if (detail === "totals") { sw.done(`rows=${rows.length}`); return rows; }
  const enrich: Promise<void>[] = [];
  // Venda do Comercial marcada no pagamento (sem lead fechado): o lead com o mesmo email dá o SDR e o atalho para o abrir.
  const loose = detail === "full" ? rows.filter(r => r.kind === "mmpay" && r.origin === "closer" && !r.byLead && r.email).slice(0, 60) : [];
  if (loose.length) enrich.push(sw.time(`looseLeads(${loose.length})`, (async () => {
    const cleaned = [...new Set(loose.map(r => normalizeEmail(r.email).replace(/[,()%*]/g, "")).filter(Boolean))];
    const { data } = await db.from("leads").select("id, email, call_scheduled_by, created_at").neq("status", "incompleto")
      .or(cleaned.map(e => `email.ilike.${e}`).join(",")).order("created_at", { ascending: false }).limit(300);
    const byEmail = new Map<string, { id: string; call_scheduled_by: string | null }>();
    for (const l of (data ?? []) as { id: string; email: string | null; call_scheduled_by: string | null }[]) { const e = normalizeEmail(l.email); if (e && !byEmail.has(e)) byEmail.set(e, l); }
    for (const r of loose) {
      const lead = byEmail.get(normalizeEmail(r.email));
      if (!lead) continue;
      r.leadId ??= lead.id; r.sdrId ??= lead.call_scheduled_by ?? null;
    }
  })()));

  // Venda sem lead no Kanban (recuperação, venda direta registada): o SDR escolhido à mão vem do registo de ações.
  // Procura-se já (em paralelo), mas só se aplica às que continuam sem lead depois do passo acima.
  const noLeadCandidates = detail === "full" ? rows.filter(r => r.kind === "mmpay" && isCommercial(r.origin) && !r.leadId) : [];
  let picked = new Map<string, string | null>();
  if (noLeadCandidates.length) enrich.push(sw.time("sdrOverrides", loadSdrOverrides(noLeadCandidates.map(r => r.id)).then(m => { picked = m; })));

  // Pagamento sem nome (ex.: link externo): usa o nome do lead com o mesmo email.
  const nameless = rows.filter(r => !r.buyer && r.email).slice(0, 40);
  if (nameless.length) enrich.push(sw.time(`nameless(${nameless.length})`, (async () => {
    const { data } = await db.from("leads").select("nome, email").not("nome", "is", null)
      .or(nameless.map(r => `email.ilike.${normalizeEmail(r.email).replace(/[,()%*]/g, "")}`).join(","));
    const names = new Map<string, string>(((data ?? []) as { nome: string; email: string | null }[]).map(l => [normalizeEmail(l.email), l.nome]));
    for (const r of nameless) r.buyer = names.get(normalizeEmail(r.email)) ?? null;
  })()));
  await Promise.all(enrich);
  sw.done(`rows=${rows.length}`);
  for (const r of noLeadCandidates) if (!r.leadId && picked.has(r.id)) r.sdrId = picked.get(r.id) ?? null;
  return rows;
}
