import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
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
    const { assertSalesReader } = await import("./super-admin");
    await assertSalesReader(context);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { loadSales } = await import("./commercial-sales.server");
    const [rows, roles, agents] = await Promise.all([
      loadSales(data.fromIso, data.toIso),
      db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]),
      (db as any).from("support_agents").select("user_id").eq("active", true),
    ]);
    // Quem pode ser responsável por uma venda: SDR, closers e o suporte ativo (recuperação de vendas).
    const staffIds = [...new Set([...((roles.data ?? []) as { user_id: string }[]), ...((agents.data ?? []) as { user_id: string }[])].map(r => r.user_id))];
    const ids = [...new Set([...staffIds, ...rows.flatMap(r => [r.sellerId, r.contactedBy, r.sdrId ?? null]).filter((v): v is string => Boolean(v))])];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] as { id: string; display_name: string | null }[] };
    const nameOf = (id: string | null) => (id ? (profiles ?? []).find(p => p.id === id)?.display_name ?? "Membro" : null);
    return {
      totals: totalsByOrigin(rows),
      sales: rows.map(r => ({ ...r, counts: isCommercial(r.origin), seller: nameOf(r.sellerId), sdr: nameOf(r.sdrId ?? null), contacted: nameOf(r.contactedBy) })).sort((a, b) => b.at.localeCompare(a.at)),
      staff: staffIds.map(id => ({ id, name: nameOf(id) ?? "Membro" })).sort((a, b) => a.name.localeCompare(b.name, "pt")),
    };
  });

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
    const { error: failed } = await db.from("mmpay_payments").update(patch).eq("id", data.paymentId);
    if (failed) throw new Error("Não foi possível guardar.");
    return { ok: true };
  });
