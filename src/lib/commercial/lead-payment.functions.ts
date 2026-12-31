import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateLeadRef } from "./sales-channel-rules";

type Ctx = { supabase: any; userId: string };

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/** Quem pode gerar links para um lead: o responsável do lead, ou um admin. Um lead sem responsável fica com quem gera o link. */
async function loadLeadForSeller(context: Ctx, leadId: string) {
  const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", {
    _user_id: context.userId,
  });
  if (error || !allowed) throw new Error("Sem permissão.");
  const db = await admin();
  const { data: lead } = await db
    .from("leads")
    .select("id, responsavel_id, status, sale_payment_id")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) throw new Error("Lead não encontrado.");
  if (lead.responsavel_id && lead.responsavel_id !== context.userId) {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Este lead é de outra pessoa.");
  }
  return { db, lead };
}

export type LeadPaymentLink = {
  token: string;
  code: string;
  title: string;
  amountCents: number | null;
  createdAt: string;
  paid: boolean;
};

export const listLeadPaymentLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ leadId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { db } = await loadLeadForSeller(context, data.leadId);
    const { data: refs, error } = await db
      .from("mmpay_lead_refs")
      .select(
        "token, created_at, mmpay_links(code, title, custom_amount_cents, total_amount_cents)",
      )
      .eq("lead_id", data.leadId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw new Error("Não foi possível carregar os links deste lead.");
    const { data: paid } = await db
      .from("mmpay_payments")
      .select("link_id, status")
      .eq("lead_id", data.leadId)
      .eq("status", "paid");
    const paidAny = (paid ?? []).length > 0;
    return (refs ?? []).map((r: any): LeadPaymentLink => ({
      token: r.token,
      code: r.mmpay_links?.code ?? "",
      title: r.mmpay_links?.title ?? "Link MMpay",
      amountCents: r.mmpay_links?.total_amount_cents ?? r.mmpay_links?.custom_amount_cents ?? null,
      createdAt: r.created_at,
      paid: paidAny,
    }));
  });

/** Gera um link MMpay só para este lead: quando o cliente paga, a venda fica do closer e o lead fecha sozinho. */
export const createLeadPaymentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ leadId: z.string().uuid(), linkId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    const { db, lead } = await loadLeadForSeller(context, data.leadId);
    if (lead.sale_payment_id) throw new Error("Este lead já foi pago.");
    const { data: link } = await db
      .from("mmpay_links")
      .select("id, code, title, active, deleted_at")
      .eq("id", data.linkId)
      .maybeSingle();
    if (!link || !link.active || link.deleted_at)
      throw new Error("Este link MMpay não está ativo.");
    const sellerId = lead.responsavel_id ?? context.userId;
    for (let attempt = 0; attempt < 5; attempt++) {
      const token = generateLeadRef();
      const { error } = await db
        .from("mmpay_lead_refs")
        .insert({
          token,
          link_id: link.id,
          lead_id: lead.id,
          seller_id: sellerId,
          created_by: context.userId,
        });
      if (!error) {
        await db.from("admin_action_log").insert({
          actor_id: context.userId,
          action: "mmpay.create_lead_link",
          entity_type: "lead",
          entity_id: lead.id,
          after: { code: link.code, token, seller_id: sellerId },
        });
        return { token, code: link.code, title: link.title };
      }
      if (error.code !== "23505") throw new Error("Não foi possível gerar o link.");
    }
    throw new Error("Não foi possível gerar o link. Tenta novamente.");
  });

/**
 * Produtos que o vendedor pode escolher ao gerar o link do lead: só nome e preço dos links ativos.
 * A lista completa do MMpay (com vendas de cada link) fica só para o super admin.
 */
export const listLeadPaymentProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
    if (error || !allowed) throw new Error("Sem permissão.");
    const { listMmpayLinks } = await import("@/lib/billing/mmpay.server");
    const { linkInArea } = await import("@/lib/mmpay/link-kind");
    return (await listMmpayLinks())
      .filter((l) => l.active && linkInArea(l.kind, "comercial"))
      .map((l) => ({ id: l.id, title: l.title, active: true, amountCents: l.amountCents, totalCents: l.totalCents }));
  });
