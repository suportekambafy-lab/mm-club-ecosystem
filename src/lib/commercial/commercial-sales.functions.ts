import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { StaffKind } from "./register-sale-rules";
import { isCommercial, totalsByOrigin } from "./commercial-scope-rules";

/**
 * Lista de vendas pagas num intervalo, com a origem de cada uma e se conta para o Comercial.
 * É a mesma leitura que alimenta a meta do mês, para a soma da lista bater com o painel.
 */
export const listCommercialSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data }) => {
    // Leitura: acesso total ou suporte. Alterar vendas (setSaleCommercial) continua a pedir acesso total.
    const { stopwatch } = await import("@/lib/perf.server");
    const sw = stopwatch("listCommercialSales");
    const { assertSalesReader } = await import("./super-admin");
    await sw.time("permission", assertSalesReader(context));
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { loadSales } = await import("./commercial-sales.server");
    const { loadInstallmentCharges } = await import("./installment-commissions.server");
    const [rows, roles, agents, charges] = await Promise.all([
      sw.time("loadSales", loadSales(data.fromIso, data.toIso)),
      db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]),
      (db as any).from("support_agents").select("user_id").eq("active", true),
      sw.time("installments", loadInstallmentCharges(data.fromIso, data.toIso, { withSdr: false })),
    ]);
    // Quem pode ser responsável por uma venda: SDR, closers e o suporte ativo (recuperação de vendas).
    const staffIds = [...new Set([...((roles.data ?? []) as { user_id: string }[]), ...((agents.data ?? []) as { user_id: string }[])].map(r => r.user_id))];
    const ids = [...new Set([...staffIds, ...rows.flatMap(r => [r.sellerId, r.contactedBy, r.sdrId ?? null]).filter((v): v is string => Boolean(v))])];
    const { data: profiles } = ids.length ? await sw.time("profiles", db.from("profiles").select("id, display_name").in("id", ids)) : { data: [] as { id: string; display_name: string | null }[] };
    const nameOf = (id: string | null) => (id ? (profiles ?? []).find(p => p.id === id)?.display_name ?? "Membro" : null);
    sw.done();
    return {
      totals: totalsByOrigin(rows),
      /** Cobranças de assinaturas sem fim definido: as únicas que somam também no bruto. */
      renewalsCents: charges.reduce((t, c) => t + (c.renewal ? c.cents : 0), 0),
      /** Todas as prestações do Comercial pagas no período, de qualquer venda: somam no líquido. */
      installmentsCents: charges.reduce((t, c) => t + c.cents, 0),
      sales: rows.map(r => ({ ...r, counts: isCommercial(r.origin), seller: nameOf(r.sellerId), sdr: nameOf(r.sdrId ?? null), contacted: nameOf(r.contactedBy) })).sort((a, b) => b.at.localeCompare(a.at)),
      staff: staffIds.map(id => ({ id, name: nameOf(id) ?? "Membro", kind: staffKind((roles.data ?? []) as { user_id: string; role: string }[], id) })).sort((a, b) => a.name.localeCompare(b.name, "pt")),
    };
  });

/** Closer, SDR, ou suporte quando não tem cargo de vendas (faz recuperação de vendas). */
function staffKind(roles: { user_id: string; role: string }[], id: string): StaffKind {
  const mine = roles.filter(r => r.user_id === id).map(r => r.role);
  return mine.includes("closer") ? "closer" : mine.includes("sdr") ? "sdr" : "suporte";
}

/**
 * O super admin corrige se um pagamento MMpay conta para o Comercial.
 * Contar: passa a venda do Comercial, atribuída a quem vendeu (ou a ninguém). Tirar: volta a venda direta
 * (ou do suporte, se nasceu de uma conversa de suporte). Só muda o canal e o vendedor; nunca o pagamento.
 */
/** Quem pode ser responsável por uma venda: SDR, closer, admin, ou alguém do suporte (faz recuperação e vende subprodutos). */
async function canOwnSales(db: any, userId: string): Promise<boolean> {
  const [{ data: role }, { data: agent }] = await Promise.all([
    db.from("user_roles").select("user_id").eq("user_id", userId).in("role", ["sdr", "closer", "admin"]).limit(1),
    db.from("support_agents").select("user_id").eq("user_id", userId).eq("active", true).limit(1),
  ]);
  return Boolean(role?.length || agent?.length);
}

/**
 * Recorrentes: define quem vendeu uma assinatura. A venda passa a contar no Comercial em nome dessa pessoa
 * (é o primeiro pagamento que fica marcado), e as prestações seguintes dão-lhe comissão.
 * Uma assinatura cuja venda foi fechada num lead do Kanban fica com quem fechou o lead; muda-se no lead.
 */
export const setSubscriptionSeller = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ subscriptionId: z.string().uuid(), sellerId: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ context, data }) => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context, "Sem permissão para corrigir vendas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: sub } = await db.from("mmpay_subscriptions").select("id, viva_initial_order_code").eq("id", data.subscriptionId).maybeSingle();
    if (!sub) throw new Error("Assinatura não encontrada.");
    const { data: payment } = await db.from("mmpay_payments").select("id, status").eq("stripe_session_id", `vvo_${sub.viva_initial_order_code}`).maybeSingle();
    if (!payment) throw new Error("Esta assinatura foi adicionada à mão e não tem um pagamento MMpay a que ligar o responsável.");
    if (payment.status !== "paid") throw new Error("O primeiro pagamento desta assinatura ainda não está pago.");
    const { data: closed } = await db.from("leads").select("id").eq("status", "fechou").eq("sale_payment_id", payment.id).limit(1);
    if (closed?.length) throw new Error("Esta venda foi fechada num lead do Kanban: o responsável é quem fechou o lead.");
    if (data.sellerId && !(await canOwnSales(db, data.sellerId))) throw new Error("Essa pessoa não é da equipa.");
    const { error } = await db.from("mmpay_payments").update({ sale_channel: "closer", seller_id: data.sellerId }).eq("id", payment.id);
    if (error) throw new Error("Não foi possível guardar.");
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.set_subscription_seller", entity_type: "mmpay_subscription", entity_id: sub.id, after: { seller_id: data.sellerId, payment_id: payment.id } }).then(() => null, () => null);
    return { ok: true };
  });

/**
 * Vendas: corrige o closer e o SDR de uma venda (pedido do Victor, 11/12/2026: tem de dar para mudar em qualquer venda).
 * - Closer: fica no lead fechado (quem fechou) e no pagamento; numa venda marcada só no pagamento, fica no pagamento.
 * - SDR: é quem marcou a call do lead dessa venda; só há onde guardar quando a venda tem lead.
 * A base de dados recalcula as comissões do lead quando o closer é gravado, por isso grava-se sempre junto.
 */
export const setSalePeople = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ kind: z.enum(["lead", "mmpay"]), id: z.string().uuid(), closerId: z.string().uuid().nullable(), sdrId: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ context, data }) => {
    // Toda a equipa do Comercial pode corrigir o closer e o SDR (Victor, 14/12/2026); cada alteração fica registada com quem a fez.
    const { assertSalesReader } = await import("./super-admin");
    await assertSalesReader(context, "Sem permissão para corrigir vendas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    for (const person of [data.closerId, data.sdrId]) if (person && !(await canOwnSales(db, person))) throw new Error("Essa pessoa não é da equipa.");
    type LeadRef = { id: string; status: string; sale_closed_by: string | null; call_scheduled_by: string | null };
    let payment: { id: string; status: string; email: string | null } | null = null;
    let lead: LeadRef | null = null;
    const cols = "id, status, sale_closed_by, call_scheduled_by";
    if (data.kind === "lead") {
      const { data: l } = await db.from("leads").select(cols).eq("id", data.id).maybeSingle();
      if (!l || l.status !== "fechou") throw new Error("Venda não encontrada.");
      lead = l;
    } else {
      const { data: p } = await db.from("mmpay_payments").select("id, status, email").eq("id", data.id).maybeSingle();
      if (!p) throw new Error("Venda não encontrada.");
      if (p.status !== "paid") throw new Error("Só vendas pagas podem ser corrigidas.");
      payment = p;
      const { data: closed } = await db.from("leads").select(cols).eq("status", "fechou").eq("sale_payment_id", p.id).limit(1);
      lead = closed?.[0] ?? null;
      if (!lead && p.email) {
        // Venda marcada só no pagamento: o lead com o mesmo email é o desta venda (é dele que vem o SDR).
        const { normalizeEmail } = await import("./commercial-scope-rules");
        const email = normalizeEmail(p.email).replace(/[,()%*]/g, "");
        if (email) { const { data: byEmail } = await db.from("leads").select(cols).neq("status", "incompleto").ilike("email", email).order("created_at", { ascending: false }).limit(1); lead = byEmail?.[0] ?? null; }
      }
    }
    if (!lead && payment) {
      // Venda sem lead no Kanban: o SDR fica no registo de ações (vale a última escolha).
      const { loadSdrOverrides, SALE_SDR_ACTION } = await import("./commercial-sales.server");
      const current = (await loadSdrOverrides([payment.id])).get(payment.id) ?? null;
      if (current !== data.sdrId) {
        const { error } = await db.from("admin_action_log").insert({ actor_id: context.userId, action: SALE_SDR_ACTION, entity_type: "mmpay_payment", entity_id: payment.id, before: { sdr_id: current }, after: { sdr_id: data.sdrId } });
        if (error) throw new Error("Não foi possível guardar o SDR.");
      }
    }
    const closedLead = lead?.status === "fechou" ? lead : null;
    if (lead) {
      const patch: Record<string, unknown> = { call_scheduled_by: data.sdrId };
      // Gravar o closer no lead fechado faz a base recalcular as duas comissões (closer e SDR).
      if (closedLead) patch.sale_closed_by = data.closerId;
      const { error } = await db.from("leads").update(patch).eq("id", lead.id);
      if (error) throw new Error("Não foi possível guardar o closer e o SDR no lead.");
    }
    if (payment) {
      const { error } = await db.from("mmpay_payments").update({ sale_channel: "closer", seller_id: data.closerId }).eq("id", payment.id);
      if (error) throw new Error("Não foi possível guardar o closer.");
    }
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.set_sale_people", entity_type: data.kind === "lead" ? "lead" : "mmpay_payment", entity_id: data.id, before: { closer_id: closedLead?.sale_closed_by ?? null, sdr_id: lead?.call_scheduled_by ?? null }, after: { closer_id: data.closerId, sdr_id: data.sdrId, lead_id: lead?.id ?? null } }).then(() => null, () => null);
    return { ok: true };
  });

export const setSaleCommercial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ paymentId: z.string().uuid(), commercial: z.boolean(), sellerId: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context, "Só o super admin pode corrigir vendas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const find = (cols: string) => db.from("mmpay_payments").select(cols).eq("id", data.paymentId).maybeSingle();
    let { data: payment, error } = await find("id, status, support_thread_id");
    if (error) ({ data: payment, error } = await find("id, status")); // base ainda sem a coluna do suporte
    if (error || !payment) throw new Error("Venda não encontrada.");
    if (payment.status !== "paid") throw new Error("Só vendas pagas podem ser corrigidas.");
    let patch: { sale_channel: string; seller_id: string | null };
    if (data.commercial) {
      // O vendedor é opcional: a venda pode contar no Comercial sem estar atribuída a ninguém.
      if (data.sellerId && !(await canOwnSales(db, data.sellerId))) throw new Error("Essa pessoa não é da equipa.");
      patch = { sale_channel: "closer", seller_id: data.sellerId ?? null };
    } else {
      patch = { sale_channel: payment.support_thread_id ? "suporte" : "direta", seller_id: null };
    }
    if (!data.commercial) {
      // Venda direta não fica presa a um lead fechado: o lead volta a "Em contacto" e deixa de contar a venda.
      const { error: unlinkErr } = await db.from("leads").update({ status: "em_contato", sale_payment_id: null, sale_amount_cents: null, sale_closed_by: null, sale_closed_at: null, updated_at: new Date().toISOString() }).eq("sale_payment_id", data.paymentId).eq("status", "fechou");
      if (unlinkErr) throw new Error("Não foi possível soltar o lead desta venda.");
      (patch as Record<string, unknown>).lead_id = null;
    }
    const { data: before } = await db.from("mmpay_payments").select("sale_channel, seller_id, lead_id").eq("id", data.paymentId).maybeSingle();
    const { error: failed } = await db.from("mmpay_payments").update(patch).eq("id", data.paymentId);
    if (failed) throw new Error("Não foi possível guardar.");
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.set_sale_commercial", entity_type: "mmpay_payment", entity_id: data.paymentId, before: before ?? null, after: patch }).then(() => null, () => null);
    return { ok: true };
  });
