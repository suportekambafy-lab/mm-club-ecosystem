import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PAY_METHODS, SALES_LOG_SINCE, canMoveSaleDate, foldName, installmentPlan, manualLeadCode, nameSearchPatterns, phoneKey, pickLead, saleDateIso, type Buyer, type LeadCandidate, type LeadPick } from "./register-sale-rules";

/**
 * "Registar venda" para toda a equipa do Comercial (pedido do Victor, 16/12/2026): SDR, closers e suporte
 * (recuperação de vendas) registam as vendas; cada registo fica em admin_action_log com quem o fez.
 * A venda fica guardada como sempre: no pagamento MMpay (canal "closer") e/ou no lead fechado do Kanban.
 * Se houver um lead do cliente no Kanban, passa sozinho para "Fechou", ligado ao pagamento, para não contar duas vezes.
 * Tirar uma venda do Comercial não se faz aqui: continua só para o acesso total (setSaleCommercial).
 */
type Ctx = { supabase: any; userId: string; claims?: unknown };
/** O mesmo nome de ação que o loadSales lê para mostrar o produto e a forma de pagamento. */
const REGISTER_SALE_ACTION = "commercial.register_sale";
const person = z.string().uuid().nullable();
const LEAD_COLS = "id, nome, email, whatsapp, status, created_at, responsavel_id, call_scheduled_by, call_booked_at, call_outcome";
type Lead = LeadCandidate & { responsavel_id: string | null; call_scheduled_by: string | null; call_booked_at: string | null; call_outcome: string | null };
export type RegisterResult = { ok: true; leadName: string | null; leadMoved: boolean; leadCreated: boolean; ambiguous: number; usedPayment: boolean };

async function prepare(context: Ctx, people: (string | null)[]) {
  const { assertSalesReader } = await import("./super-admin");
  await assertSalesReader(context, "Sem permissão para registar vendas.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  for (const id of new Set(people.filter((v): v is string => Boolean(v)))) {
    const [{ data: role }, { data: agent }] = await Promise.all([
      db.from("user_roles").select("user_id").eq("user_id", id).in("role", ["sdr", "closer", "admin"]).limit(1),
      db.from("support_agents").select("user_id").eq("user_id", id).eq("active", true).limit(1),
    ]);
    if (!role?.length && !agent?.length) throw new Error("Essa pessoa não é da equipa.");
  }
  return db;
}

/** Leads do Kanban que podem ser deste cliente (por email, telefone ou palavras do nome), para escolher com pickLead. */
async function findLead(db: any, buyer: Buyer): Promise<LeadPick & { lead: Lead | null }> {
  const open = () => db.from("leads").select(LEAD_COLS).neq("status", "fechou").neq("status", "incompleto");
  const recent = (q: any) => q.order("created_at", { ascending: false }).limit(500);
  const ors: string[] = [];
  const email = (buyer.email ?? "").trim().toLowerCase().replace(/[,()%*\\]/g, "");
  if (email) ors.push(`email.ilike.${email}`);
  const phone = phoneKey(buyer.phone);
  // O WhatsApp do lead pode estar escrito com espaços: procura os últimos algarismos com qualquer coisa entre eles.
  if (phone) ors.push(`whatsapp.ilike.%${phone.slice(-7).split("").join("%")}`);
  const name = nameSearchPatterns(buyer.name);
  const [byContact, byName] = await Promise.all([
    ors.length ? recent(open().or(ors.join(","))) : Promise.resolve({ data: [], error: null }),
    name ? recent(open().ilike("nome", name.first).or(name.others.map(p => `nome.ilike.${p}`).join(","))) : Promise.resolve({ data: [], error: null }),
  ]);
  if (byContact.error || byName.error) throw new Error("Não foi possível procurar o lead no Kanban.");
  const all = new Map<string, Lead>();
  for (const l of [...(byContact.data ?? []), ...(byName.data ?? [])] as Lead[]) all.set(l.id, l);
  return pickLead(buyer, [...all.values()]) as LeadPick & { lead: Lead | null };
}

const displayName = async (db: any, id: string) => ((await db.from("profiles").select("display_name").eq("id", id).maybeSingle()).data?.display_name as string | undefined) ?? "Equipa";

/** Passa o lead para "Fechou" com os dados da venda, como o "Fechar venda" do Kanban. Devolve false se outro pedido o fechou primeiro. */
async function closeLead(db: any, lead: Lead, sale: { amountCents: number; paymentId: string | null; closerId: string | null; sdrId: string | null; actorId: string; closedAt?: string; email?: string | null; phone?: string | null }): Promise<boolean> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: "fechou", updated_at: now, call_scheduled_at: null, lost_reason: null,
    sale_amount_cents: sale.amountCents, sale_closed_by: sale.closerId, sale_closed_at: sale.closedAt ?? now,
  };
  if (!lead.email && sale.email) patch.email = sale.email;
  if (!lead.whatsapp && sale.phone) patch.whatsapp = sale.phone;
  if (sale.paymentId) patch.sale_payment_id = sale.paymentId;
  if (sale.sdrId) patch.call_scheduled_by = sale.sdrId;
  if (lead.call_booked_at && !lead.call_outcome) { patch.call_outcome = "realizada"; patch.call_outcome_at = now; patch.call_outcome_by = sale.actorId; }
  if (!lead.responsavel_id && sale.closerId) { patch.responsavel_id = sale.closerId; patch.responsavel = await displayName(db, sale.closerId); }
  const { data, error } = await db.from("leads").update(patch as never).eq("id", lead.id).neq("status", "fechou").select("id").maybeSingle();
  if (error) throw new Error("Não foi possível fechar o lead no Kanban.");
  return Boolean(data);
}

const log = (db: any, actorId: string, entity: { type: string; id: string }, after: Record<string, unknown>) =>
  db.from("admin_action_log").insert({ actor_id: actorId, action: REGISTER_SALE_ACTION, entity_type: entity.type, entity_id: entity.id, after } as never).then(() => null, () => null);

/** Regista um pagamento MMpay já pago como venda do Comercial e fecha o lead do cliente, se existir no Kanban. */
async function registerPayment(db: any, actorId: string, payment: { id: string; amount_cents: number; name: string | null; email: string | null; phone: string | null; lead_id: string | null }, picked: { closerId: string | null; sdrId: string | null }, knownLead?: Lead | null): Promise<RegisterResult> {
  const { data: taken } = await db.from("leads").select("id").eq("status", "fechou").eq("sale_payment_id", payment.id).limit(1);
  if (taken?.length) throw new Error("Esta venda já está no Comercial, num lead fechado do Kanban.");
  let found: LeadPick & { lead: Lead | null } = { lead: knownLead ?? null, by: null, ambiguous: 0 };
  if (!found.lead && payment.lead_id) {
    const { data } = await db.from("leads").select(LEAD_COLS).eq("id", payment.lead_id).neq("status", "fechou").maybeSingle();
    if (data) found = { lead: data as Lead, by: null, ambiguous: 0 };
  }
  if (!found.lead) found = await findLead(db, { name: payment.name, email: payment.email, phone: payment.phone });
  const lead = found.lead;
  // O Kanban já sabe quem marcou a call e a quem a entregou: usa-os quando a pessoa não escolheu.
  const sdrId = picked.sdrId ?? lead?.call_scheduled_by ?? null;
  const closerId = picked.closerId ?? (lead?.call_scheduled_by && lead.responsavel_id ? lead.responsavel_id : null);
  const moved = lead ? await closeLead(db, lead, { amountCents: payment.amount_cents, paymentId: payment.id, closerId, sdrId: picked.sdrId, actorId }) : false;
  const { error } = await db.from("mmpay_payments").update((moved ? { sale_channel: "closer", seller_id: closerId, lead_id: lead!.id } : { sale_channel: "closer", seller_id: closerId }) as never).eq("id", payment.id);
  if (error) throw new Error("Não foi possível guardar a venda.");
  if (!moved && picked.sdrId) {
    // Sem lead não há onde guardar o SDR na venda: fica no registo de ações (ver loadSdrOverrides).
    const { SALE_SDR_ACTION } = await import("./commercial-sales.server");
    await db.from("admin_action_log").insert({ actor_id: actorId, action: SALE_SDR_ACTION, entity_type: "mmpay_payment", entity_id: payment.id, before: { sdr_id: null }, after: { sdr_id: picked.sdrId } } as never);
  }
  await log(db, actorId, { type: "mmpay_payment", id: payment.id }, { closer_id: closerId, sdr_id: sdrId, lead_id: moved ? lead!.id : null, matched_by: moved ? found.by : null });
  return { ok: true, leadName: moved ? lead!.nome : null, leadMoved: moved, leadCreated: false, ambiguous: moved ? 0 : found.ambiguous, usedPayment: true };
}

const PAYMENT_COLS = "id, status, amount_cents, name, email, phone, sale_channel, lead_id, paid_at";

/**
 * Sem acesso total, só se põe no Comercial um pagamento de um cliente com quem a pessoa (ou o closer/SDR
 * escolhido) falou antes da compra: lead seu no Kanban ou recuperação registada (canClaimPayment).
 * O resto é venda direta (Victor, 17/12/2026: Emanuel Fernandes, Augusta e Anica Baptista tinham ido para o Comercial).
 */
async function assertCanClaim(db: any, context: Ctx, payment: { id: string; email: string | null; phone: string | null; lead_id: string | null; paid_at: string | null }, people: (string | null)[]) {
  const { hasFullAccessClaims } = await import("./super-admin");
  if (hasFullAccessClaims(context.claims)) return;
  const email = (payment.email ?? "").trim().toLowerCase().replace(/[,()%*\\]/g, "");
  const phone = phoneKey(payment.phone);
  const ors = [`sale_payment_id.eq.${payment.id}`];
  if (payment.lead_id) ors.push(`id.eq.${payment.lead_id}`);
  if (email) ors.push(`email.ilike.${email}`);
  if (phone) ors.push(`whatsapp.ilike.%${phone.slice(-7).split("").join("%")}`);
  const [{ data: leads }, { data: recovery }] = await Promise.all([
    db.from("leads").select("responsavel_id, call_scheduled_by").or(ors.join(",")).limit(50),
    email ? db.from("checkout_recovery").select("outcome, contacted_by, contacted_at").eq("email", email).limit(5) : Promise.resolve({ data: [] }),
  ]);
  const { canClaimPayment } = await import("./register-sale-rules");
  if (!canClaimPayment([context.userId, ...people.filter((v): v is string => Boolean(v))], payment, leads ?? [], recovery ?? []))
    throw new Error("Este cliente comprou sem contacto da equipa (não há lead teu no Kanban nem recuperação registada antes da compra), por isso é uma venda direta. Se foi mesmo do Comercial, pede ao Victor para a passar.");
}

/** O cliente pagou pelo MMpay: a pessoa escolhe o pagamento na lista e diz quem vendeu. */
export const registerPaidSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ paymentId: z.string().uuid(), closerId: person, sdrId: person }).parse(d))
  .handler(async ({ context, data }): Promise<RegisterResult> => {
    const db = await prepare(context as Ctx, [data.closerId, data.sdrId]);
    const { data: payment, error } = await db.from("mmpay_payments").select(PAYMENT_COLS).eq("id", data.paymentId).maybeSingle();
    if (error || !payment) throw new Error("Pagamento não encontrado.");
    if (payment.status !== "paid") throw new Error("Só se registam vendas já pagas.");
    if (payment.sale_channel === "closer") throw new Error("Esta venda já está no Comercial. Para mudar o closer ou o SDR, abre a venda na lista.");
    await assertCanClaim(db, context as Ctx, payment, [data.closerId, data.sdrId]);
    return registerPayment(db, context.userId, payment, { closerId: data.closerId, sdrId: data.sdrId });
  });

/** Produtos para escolher no formulário: os links MMpay ativos, sem repetir nomes. */
export const saleProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string[]> => {
    const { assertSalesReader } = await import("./super-admin");
    await assertSalesReader(context as Ctx);
    const { listMmpayLinks } = await import("@/lib/billing/mmpay.server");
    const seen = new Map<string, string>();
    for (const l of (await listMmpayLinks()).filter(x => x.active)) { const key = foldName(l.title); if (key && !seen.has(key)) seen.set(key, l.title.trim()); }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt"));
  });

/**
 * Venda nova paga por fora do MMpay (transferência, MB Way, dinheiro, outro link), como no formulário do CRM de
 * referência: cria o lead e a venda de uma vez. A venda fica guardada no lead fechado (o do Kanban, se o cliente
 * lá estiver; senão um novo, já fechado), na data escolhida. Parcelada: fica o valor da 1.ª prestação no lead e
 * cria-se uma assinatura manual ligada a ele (manual-lead-<lead>), que aparece em Recorrentes com "Pagou a 2.ª".
 * Não cria pagamentos MMpay: esses disparam avisos automáticos para fora (GlobalStream e CRM externo).
 */
export const registerManualSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    name: z.string().trim().min(3, "Escreve o nome do cliente.").max(120),
    email: z.string().trim().toLowerCase().email("Email inválido.").max(200).nullable(),
    phone: z.string().trim().min(6, "Telefone inválido.").max(30).regex(/^[+\d][\d\s().-]+$/, "Telefone inválido.").nullable(),
    product: z.string().trim().min(2, "Escolhe o produto.").max(120),
    amountCents: z.number().int().min(100, "Valor inválido.").max(10_000_000),
    saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    cycles: z.number().int().min(1).max(36),
    method: z.enum(PAY_METHODS),
    closerId: person, sdrId: person,
  }).strict().parse(d))
  .handler(async ({ context, data }): Promise<RegisterResult> => {
    const db = await prepare(context as Ctx, [data.closerId, data.sdrId]);
    const closedAt = saleDateIso(data.saleDate);
    if (!closedAt) throw new Error("A data da venda tem de ser entre 2024 e hoje.");
    const plan = installmentPlan(data.amountCents, data.cycles);
    // A mesma venda registada duas vezes (dois cliques, ou duas pessoas): trava no mesmo dia.
    const dayAgo = new Date(Date.now() - 86400_000).toISOString();
    const { data: recent } = await db.from("leads").select("nome").eq("status", "fechou").is("sale_payment_id", null).eq("sale_amount_cents", plan.perCents).gte("updated_at", dayAgo).limit(50);
    if (((recent ?? []) as { nome: string | null }[]).some(l => foldName(l.nome) === foldName(data.name))) throw new Error("Esta venda já foi registada hoje com este nome e este valor.");
    // Se o cliente pagou pelo MMpay, a venda regista-se na lista de pagamentos, para não contar duas vezes.
    const contact: string[] = [];
    if (data.email) contact.push(`email.ilike.${data.email.replace(/[,()%*\\]/g, "")}`);
    if (phoneKey(data.phone)) contact.push(`phone.ilike.%${phoneKey(data.phone)}`);
    if (contact.length) {
      const since = new Date(Date.now() - 60 * 86400_000).toISOString();
      const { data: paid } = await db.from("mmpay_payments").select("amount_cents, paid_at, sale_channel").eq("status", "paid").gte("created_at", since).or(contact.join(",")).limit(20);
      const same = ((paid ?? []) as { amount_cents: number; paid_at: string | null; sale_channel: string | null }[]).find(p => p.amount_cents === plan.perCents || p.amount_cents === data.amountCents);
      if (same) throw new Error(same.sale_channel === "closer"
        ? "Este cliente já tem um pagamento MMpay deste valor nas vendas do Comercial. Não registei outra vez."
        : "Este cliente tem um pagamento MMpay deste valor. Regista-o na lista \"Pagamentos MMpay por registar\", em baixo, para a venda não contar duas vezes.");
    }
    const found = await findLead(db, { name: data.name, email: data.email, phone: data.phone });
    const leadId = found.lead?.id ?? crypto.randomUUID();
    const sdrId = data.sdrId ?? found.lead?.call_scheduled_by ?? null;
    const closerId = data.closerId ?? (found.lead?.call_scheduled_by && found.lead.responsavel_id ? found.lead.responsavel_id : null);
    // Parcelada: primeiro a assinatura (1.ª prestação já paga na data da venda); se o lead falhar a seguir, desfaz-se.
    let subscriptionId: string | null = null;
    if (data.cycles > 1) {
      const { createManualSubscription } = await import("@/lib/billing/mmpay-subscriptions.server");
      subscriptionId = (await createManualSubscription({
        // Sem email (ex.: transferência de um cliente que só deu o nome): a assinatura fica na mesma em Recorrentes, com o email em branco.
        name: data.name, email: data.email ?? "", phone: data.phone, productTitle: data.product, amountCents: plan.perCents,
        interval: "month", totalCycles: data.cycles, paidCycles: 1, startedAt: new Date(closedAt), code: manualLeadCode(leadId),
      })).id;
    }
    const undo = async () => {
      if (!subscriptionId) return;
      await db.from("mmpay_subscription_charges").delete().eq("subscription_id", subscriptionId).then(() => null, () => null);
      await db.from("mmpay_subscriptions").delete().eq("id", subscriptionId).then(() => null, () => null);
    };
    try {
      if (found.lead) {
        const moved = await closeLead(db, found.lead, { amountCents: plan.perCents, paymentId: null, closerId, sdrId: data.sdrId, actorId: context.userId, closedAt, email: data.email, phone: data.phone });
        if (!moved) throw new Error("Este lead acabou de ser fechado por outra pessoa. Atualiza a página.");
      } else {
        const row: Record<string, unknown> = {
          id: leadId, nome: data.name, email: data.email, whatsapp: data.phone, status: "fechou", utm_source: "manual",
          sale_amount_cents: plan.perCents, sale_closed_by: closerId, sale_closed_at: closedAt, call_scheduled_by: data.sdrId,
        };
        if (closerId) { row.responsavel_id = closerId; row.responsavel = await displayName(db, closerId); }
        const { error } = await db.from("leads").insert(row as never);
        if (error) throw new Error("Não foi possível registar a venda.");
      }
    } catch (e) { await undo(); throw e; }
    await log(db, context.userId, { type: "lead", id: leadId }, {
      closer_id: closerId, sdr_id: sdrId, product: data.product, method: data.method, amount_cents: plan.perCents, total_cents: plan.totalCents,
      cycles: data.cycles, sale_date: data.saleDate, subscription_id: subscriptionId, matched_by: found.lead ? found.by : null, created: !found.lead, manual: true,
    });
    return { ok: true, leadName: found.lead?.nome ?? data.name, leadMoved: Boolean(found.lead), leadCreated: !found.lead, ambiguous: found.lead ? 0 : found.ambiguous, usedPayment: false };
  });

const SALE_NOTE_ACTION = "commercial.sale_note";
const saleRef = z.object({ kind: z.enum(["lead", "mmpay"]), id: z.string().uuid() });

/** Observações de uma venda (a última escrita vale). Ficam no registo de ações: a venda não tem campo para elas. */
export const saleNote = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saleRef.parse(d))
  .handler(async ({ context, data }): Promise<{ note: string }> => {
    const db = await prepare(context as Ctx, []);
    const { data: rows } = await db.from("admin_action_log").select("after, created_at").eq("action", SALE_NOTE_ACTION).gte("created_at", SALES_LOG_SINCE).eq("entity_id", data.id).order("created_at", { ascending: false }).limit(1);
    const note = (rows?.[0]?.after as { note?: unknown } | undefined)?.note;
    return { note: typeof note === "string" ? note : "" };
  });

export const saveSaleNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saleRef.extend({ note: z.string().trim().max(1000) }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await prepare(context as Ctx, []);
    const { error } = await db.from("admin_action_log").insert({ actor_id: context.userId, action: SALE_NOTE_ACTION, entity_type: data.kind === "lead" ? "lead" : "mmpay_payment", entity_id: data.id, after: { note: data.note } } as never);
    if (error) throw new Error("Não foi possível guardar as observações.");
    return { ok: true };
  });

/**
 * Acertar o dia em que conta uma venda paga pelo MMpay num mês e fechada num mês seguinte (Victor, 17/12/2026:
 * paga a 30/11, registada como venda de 1/12). Só muda a data de fecho do lead ligado ao pagamento; o pagamento
 * fica como está (nas Transações continua com o dia em que entrou). A regra da data não muda: canMoveSaleDate
 * só aceita um mês depois do pagamento. Só para o acesso total.
 */
export const moveSaleDate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ paymentId: z.string().uuid(), saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.") }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context as Ctx, "Só quem tem acesso total pode mudar a data de uma venda paga pelo MMpay.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const closedAt = saleDateIso(data.saleDate);
    if (!closedAt) throw new Error("A data da venda não pode ser no futuro.");
    const { data: payment } = await db.from("mmpay_payments").select("id, status, paid_at").eq("id", data.paymentId).maybeSingle();
    if (!payment || payment.status !== "paid") throw new Error("Venda não encontrada.");
    const { data: leads } = await db.from("leads").select("id, sale_closed_at").eq("status", "fechou").eq("sale_payment_id", payment.id).limit(2);
    const lead = (leads ?? [])[0] as { id: string; sale_closed_at: string | null } | undefined;
    if (!lead) throw new Error("Esta venda não tem um lead fechado: conta no dia do pagamento.");
    if (!canMoveSaleDate(payment.paid_at, data.saleDate)) throw new Error("Esta venda só pode contar num mês depois do mês em que foi paga; nesse mês conta sempre no dia do pagamento.");
    const { error } = await db.from("leads").update({ sale_closed_at: closedAt, updated_at: new Date().toISOString() } as never).eq("id", lead.id).eq("status", "fechou");
    if (error) throw new Error("Não foi possível guardar a data.");
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.sale_date", entity_type: "lead", entity_id: lead.id, before: { sale_closed_at: lead.sale_closed_at }, after: { sale_closed_at: closedAt, payment_id: payment.id } } as never).then(() => null, () => null);
    return { ok: true };
  });

const dropSubscription = async (db: any, id: string) => {
  const charges = await db.from("mmpay_subscription_charges").delete().eq("subscription_id", id);
  if (charges.error) throw new Error("Não foi possível apagar as prestações desta venda.");
  const sub = await db.from("mmpay_subscriptions").delete().eq("id", id);
  if (sub.error) throw new Error("Não foi possível apagar a assinatura desta venda.");
};

/**
 * Editar uma venda registada à mão (lead fechado sem pagamento MMpay), como no CRM de referência: cliente,
 * data, valor total, produto, à vista ou parcelada, forma de pagamento, quem vendeu e SDR. Toda a equipa pode
 * (quem regista tem de poder corrigir); fica registado quem alterou. Vendas pagas pelo MMpay não se editam
 * aqui: o valor, a data e o produto são os do pagamento, e só muda quem vendeu (setSalePeople).
 */
export const updateManualSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    leadId: z.string().uuid(),
    name: z.string().trim().min(3, "Escreve o nome do cliente.").max(120),
    email: z.string().trim().toLowerCase().email("Email inválido.").max(200).nullable(),
    phone: z.string().trim().min(6, "Telefone inválido.").max(30).regex(/^[+\d(][\d\s().+-]+$/, "Telefone inválido.").nullable(),
    product: z.string().trim().min(2, "Escolhe o produto.").max(120),
    amountCents: z.number().int().min(100, "Valor inválido.").max(10_000_000),
    saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    cycles: z.number().int().min(1).max(36),
    method: z.enum(PAY_METHODS),
    closerId: person, sdrId: person,
  }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const db = await prepare(context as Ctx, [data.closerId, data.sdrId]);
    const closedAt = saleDateIso(data.saleDate);
    if (!closedAt) throw new Error("A data da venda tem de ser entre 2024 e hoje.");
    const { data: lead } = await db.from("leads").select("id, nome, email, whatsapp, status, sale_payment_id, sale_amount_cents, sale_closed_by, call_scheduled_by").eq("id", data.leadId).maybeSingle();
    if (!lead || lead.status !== "fechou") throw new Error("Venda não encontrada.");
    if (lead.sale_payment_id) throw new Error("Esta venda veio de um pagamento MMpay: o valor, a data e o produto são os do pagamento.");
    const plan = installmentPlan(data.amountCents, data.cycles);
    const { data: sub } = await db.from("mmpay_subscriptions").select("id, total_cycles, amount_cents, charges_count, product_title, installment_schedule_cents").eq("viva_initial_order_code", manualLeadCode(lead.id)).maybeSingle();
    const planChanged = (data.cycles > 1) !== Boolean(sub) || Boolean(sub && (sub.total_cycles !== data.cycles || sub.amount_cents !== plan.perCents));
    // Plano alterado a meio em Recorrentes: guardar aqui voltava a dividi-lo em partes iguais.
    if (planChanged && sub?.installment_schedule_cents) throw new Error("O plano desta venda foi alterado em Recorrentes. Muda-o lá.");
    if (planChanged && sub && (sub.charges_count ?? 0) > 1) throw new Error("Esta venda já tem prestações seguintes pagas. Para mudar o plano, trata primeiro das prestações em Recorrentes.");
    const email = data.email ?? lead.email ?? null;
    const { error } = await db.from("leads").update({
      nome: data.name, email, whatsapp: data.phone ?? lead.whatsapp ?? null, sale_amount_cents: plan.perCents, sale_closed_at: closedAt, sale_closed_by: data.closerId, call_scheduled_by: data.sdrId, updated_at: new Date().toISOString(),
    } as never).eq("id", lead.id).eq("status", "fechou");
    if (error) throw new Error("Não foi possível guardar a venda.");
    if (planChanged) {
      if (sub) await dropSubscription(db, sub.id);
      if (data.cycles > 1) {
        const { createManualSubscription } = await import("@/lib/billing/mmpay-subscriptions.server");
        await createManualSubscription({ name: data.name, email: email ?? "", phone: data.phone ?? lead.whatsapp ?? null, productTitle: data.product, amountCents: plan.perCents, interval: "month", totalCycles: data.cycles, paidCycles: 1, startedAt: new Date(closedAt), code: manualLeadCode(lead.id) });
      }
    } else if (sub && (sub.product_title !== data.product || lead.nome !== data.name)) {
      await db.from("mmpay_subscriptions").update({ product_title: data.product, customer_name: data.name } as never).eq("id", sub.id);
    }
    await log(db, context.userId, { type: "lead", id: lead.id }, {
      closer_id: data.closerId, sdr_id: data.sdrId, product: data.product, method: data.method, amount_cents: plan.perCents, total_cents: plan.totalCents,
      cycles: data.cycles, sale_date: data.saleDate, manual: true, edited: true, before: { name: lead.nome, amount_cents: lead.sale_amount_cents, closer_id: lead.sale_closed_by, sdr_id: lead.call_scheduled_by },
    });
    return { ok: true };
  });

/**
 * "Excluir venda", como no CRM de referência, só para vendas registadas à mão, só para o acesso total e com
 * confirmação no ecrã. Apaga a assinatura das prestações (se houver). O lead que só foi criado para guardar esta
 * venda é apagado; um lead que já existia no Kanban volta para "Em contacto".
 * Vendas pagas pelo MMpay não passam por aqui: não há botão para tirar uma venda do Comercial (Victor, 11/12/2026).
 */
export const removeSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leadId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ context, data }): Promise<{ ok: true; leadDeleted: boolean }> => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context as Ctx, "Só quem tem acesso total pode excluir vendas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: lead } = await db.from("leads").select("id, nome, status, sale_payment_id, sale_amount_cents, sale_closed_by, sale_closed_at").eq("id", data.leadId).maybeSingle();
    if (!lead || lead.status !== "fechou") throw new Error("Venda não encontrada.");
    if (lead.sale_payment_id) throw new Error("Esta venda veio de um pagamento MMpay e não se exclui aqui.");
    const { data: sub } = await db.from("mmpay_subscriptions").select("id, charges_count").eq("viva_initial_order_code", manualLeadCode(lead.id)).maybeSingle();
    if (sub && (sub.charges_count ?? 0) > 1) throw new Error("Esta venda já tem prestações seguintes pagas. Trata primeiro das prestações em Recorrentes.");
    if (sub) await dropSubscription(db, sub.id);
    // O lead foi criado só para esta venda? (o registo de "Registar venda" diz created: true)
    const { data: logs } = await db.from("admin_action_log").select("after").eq("action", REGISTER_SALE_ACTION).gte("created_at", SALES_LOG_SINCE).eq("entity_id", lead.id).limit(50);
    const createdForSale = ((logs ?? []) as { after: { created?: unknown } | null }[]).some(l => l.after?.created === true);
    if (createdForSale) {
      const { error } = await db.from("leads").delete().eq("id", lead.id).eq("status", "fechou");
      if (error) throw new Error("Não foi possível excluir a venda.");
    } else {
      const { error } = await db.from("leads").update({ status: "em_contato", sale_amount_cents: null, updated_at: new Date().toISOString() } as never).eq("id", lead.id).eq("status", "fechou");
      if (error) throw new Error("Não foi possível reabrir o lead no Kanban.");
    }
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.remove_sale", entity_type: "lead", entity_id: lead.id, before: { name: lead.nome, amount_cents: lead.sale_amount_cents, closer_id: lead.sale_closed_by, closed_at: lead.sale_closed_at }, after: { lead_deleted: createdForSale } } as never).then(() => null, () => null);
    return { ok: true, leadDeleted: createdForSale };
  });
