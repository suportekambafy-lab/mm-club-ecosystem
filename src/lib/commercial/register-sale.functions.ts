import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { foldName, nameSearchPatterns, phoneKey, pickLead, type Buyer, type LeadCandidate, type LeadPick } from "./register-sale-rules";

/**
 * "Registar venda" para toda a equipa do Comercial (pedido do Victor, 16/12/2026): SDR, closers e suporte
 * (recuperação de vendas) registam as vendas; cada registo fica em admin_action_log com quem o fez.
 * A venda fica guardada como sempre: no pagamento MMpay (canal "closer") e/ou no lead fechado do Kanban.
 * Se houver um lead do cliente no Kanban, passa sozinho para "Fechou", ligado ao pagamento, para não contar duas vezes.
 * Tirar uma venda do Comercial não se faz aqui: continua só para o acesso total (setSaleCommercial).
 */
type Ctx = { supabase: any; userId: string; claims?: unknown };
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
async function closeLead(db: any, lead: Lead, sale: { amountCents: number; paymentId: string | null; closerId: string | null; sdrId: string | null; actorId: string }): Promise<boolean> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: "fechou", updated_at: now, call_scheduled_at: null, lost_reason: null,
    sale_amount_cents: sale.amountCents, sale_closed_by: sale.closerId, sale_closed_at: now,
  };
  if (sale.paymentId) patch.sale_payment_id = sale.paymentId;
  if (sale.sdrId) patch.call_scheduled_by = sale.sdrId;
  if (lead.call_booked_at && !lead.call_outcome) { patch.call_outcome = "realizada"; patch.call_outcome_at = now; patch.call_outcome_by = sale.actorId; }
  if (!lead.responsavel_id && sale.closerId) { patch.responsavel_id = sale.closerId; patch.responsavel = await displayName(db, sale.closerId); }
  const { data, error } = await db.from("leads").update(patch as never).eq("id", lead.id).neq("status", "fechou").select("id").maybeSingle();
  if (error) throw new Error("Não foi possível fechar o lead no Kanban.");
  return Boolean(data);
}

const log = (db: any, actorId: string, entity: { type: string; id: string }, after: Record<string, unknown>) =>
  db.from("admin_action_log").insert({ actor_id: actorId, action: "commercial.register_sale", entity_type: entity.type, entity_id: entity.id, after } as never).then(() => null, () => null);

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

const PAYMENT_COLS = "id, status, amount_cents, name, email, phone, sale_channel, lead_id";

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
    return registerPayment(db, context.userId, payment, { closerId: data.closerId, sdrId: data.sdrId });
  });

/**
 * Venda paga por fora do MMpay (transferência, dinheiro, outro link): nome e valor. Se o lead estiver no Kanban
 * fecha-o; se esse lead tiver um pagamento MMpay pago, usa o pagamento (para não contar duas vezes); se não houver
 * lead, cria-o já fechado, que é onde uma venda sem pagamento MMpay fica guardada.
 */
export const registerManualSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    name: z.string().trim().min(3, "Escreve o nome do cliente.").max(120),
    amountCents: z.number().int().min(100, "Valor inválido.").max(10_000_000),
    email: z.string().trim().toLowerCase().email("Email inválido.").max(200).nullable(),
    phone: z.string().trim().min(6).max(30).regex(/^[+\d][\d\s().-]+$/, "Telefone inválido.").nullable(),
    closerId: person, sdrId: person,
  }).strict().parse(d))
  .handler(async ({ context, data }): Promise<RegisterResult> => {
    const db = await prepare(context as Ctx, [data.closerId, data.sdrId]);
    // A mesma venda registada duas vezes (dois cliques, ou duas pessoas): trava no mesmo dia.
    const dayAgo = new Date(Date.now() - 86400_000).toISOString();
    const { data: recent } = await db.from("leads").select("nome, sale_amount_cents").eq("status", "fechou").is("sale_payment_id", null).eq("sale_amount_cents", data.amountCents).gte("sale_closed_at", dayAgo).limit(50);
    if (((recent ?? []) as { nome: string | null }[]).some(l => foldName(l.nome) === foldName(data.name))) throw new Error("Esta venda já foi registada hoje com este nome e este valor.");
    const found = await findLead(db, { name: data.name, email: data.email, phone: data.phone });
    if (found.lead) {
      const { findPaidSaleForLead } = await import("@/lib/aplicacao/lead-paid-sale");
      const paid = await findPaidSaleForLead(db, { id: found.lead.id, email: found.lead.email, whatsapp: found.lead.whatsapp });
      if (paid) {
        const { data: payment } = await db.from("mmpay_payments").select(PAYMENT_COLS).eq("id", paid.id).maybeSingle();
        if (payment?.status === "paid") return registerPayment(db, context.userId, payment, { closerId: data.closerId, sdrId: data.sdrId }, found.lead);
      }
      const sdrId = data.sdrId ?? found.lead.call_scheduled_by ?? null;
      const closerId = data.closerId ?? (found.lead.call_scheduled_by && found.lead.responsavel_id ? found.lead.responsavel_id : null);
      const moved = await closeLead(db, found.lead, { amountCents: data.amountCents, paymentId: null, closerId, sdrId: data.sdrId, actorId: context.userId });
      if (!moved) throw new Error("Este lead acabou de ser fechado por outra pessoa. Atualiza a página.");
      await log(db, context.userId, { type: "lead", id: found.lead.id }, { closer_id: closerId, sdr_id: sdrId, amount_cents: data.amountCents, matched_by: found.by, manual: true });
      return { ok: true, leadName: found.lead.nome, leadMoved: true, leadCreated: false, ambiguous: 0, usedPayment: false };
    }
    const now = new Date().toISOString();
    const row: Record<string, unknown> = {
      nome: data.name, email: data.email, whatsapp: data.phone, status: "fechou", utm_source: "manual",
      sale_amount_cents: data.amountCents, sale_closed_by: data.closerId, sale_closed_at: now, call_scheduled_by: data.sdrId,
    };
    if (data.closerId) { row.responsavel_id = data.closerId; row.responsavel = await displayName(db, data.closerId); }
    const { data: created, error } = await db.from("leads").insert(row as never).select("id").single();
    if (error || !created) throw new Error("Não foi possível registar a venda.");
    await log(db, context.userId, { type: "lead", id: created.id }, { closer_id: data.closerId, sdr_id: data.sdrId, amount_cents: data.amountCents, manual: true, created: true });
    return { ok: true, leadName: data.name, leadMoved: false, leadCreated: true, ambiguous: found.ambiguous, usedPayment: false };
  });
