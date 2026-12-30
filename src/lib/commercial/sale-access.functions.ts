import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { saleAccessRef } from "./sale-access-rules";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const schema = z.object({ kind: z.enum(["mmpay", "lead", "charge"]), id: z.string().uuid() });

async function activeClubGrants(db: SupabaseClient<Database>, userId: string): Promise<number> {
  const { data, error } = await db.from("entitlement_grants").select("expires_at").eq("user_id", userId).eq("feature_key", "academy.access").is("revoked_at", null);
  if (error) throw new Error("Não foi possível consultar o acesso do aluno.");
  return (data ?? []).filter(g => !g.expires_at || Date.parse(g.expires_at) > Date.now()).length;
}

async function hasClubAccess(db: SupabaseClient<Database>, email: string | null): Promise<boolean> {
  if (!email) return false;
  const { findUserIdByEmail } = await import("@/lib/billing/guest.server");
  const userId = await findUserIdByEmail(email.trim().toLowerCase());
  return Boolean(userId) && (await activeClubGrants(db, userId!)) > 0;
}

/**
 * "Tirar acesso" num sinal (pedido do victor, 21/12/2026): retira só o acesso que veio deste pagamento.
 * Acesso de outra compra, ou dado à mão, fica intacto. A conta e a venda não mudam. Só acesso total.
 */
export const removeDepositAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }): Promise<{ removed: boolean; stillHasAccess: boolean }> => {
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context, "Sem permissão para tirar acessos.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: pay } = await db.from("mmpay_payments").select("id, link_id, email, status, amount_cents, paid_at").eq("id", data.id).maybeSingle();
    if (!pay || pay.status !== "paid") throw new Error("Venda não encontrada.");
    const { paymentGivesClubAccess } = await import("@/lib/billing/mmpay.server");
    if (await paymentGivesClubAccess(pay)) throw new Error("Esta venda dá direito ao acesso (não é só um sinal).");
    const { data: revoked, error } = await db.from("entitlement_grants")
      .update({ revoked_at: new Date().toISOString() })
      .eq("source", "purchase").eq("source_id", pay.id).is("revoked_at", null)
      .select("user_id, feature_key");
    if (error) throw new Error("Não foi possível tirar o acesso. Tenta outra vez.");
    const userId = revoked?.[0]?.user_id;
    if (!userId) return { removed: false, stillHasAccess: await hasClubAccess(db, pay.email) };
    const log = await db.from("admin_action_log").insert({
      actor_id: context.userId, action: "sale.remove_deposit_access", entity_type: "user", entity_id: userId,
      after: { payment_id: pay.id, amount_cents: pay.amount_cents, features: revoked.map(r => r.feature_key) } as never,
    });
    if (log.error) console.error("[sale.remove_deposit_access] registo falhou", pay.id);
    return { removed: true, stillHasAccess: (await activeClubGrants(db, userId)) > 0 };
  });

/**
 * "Reenviar acesso" numa venda (pedido do victor, 12/12/2026): manda ao aluno o mesmo email de
 * boas-vindas da compra, com uma palavra-passe NOVA (a antiga não se pode ler). O email do aluno
 * vem sempre da venda guardada na base, nunca do navegador. Passa o SAFE_MODE (template club-welcome),
 * fica em email_log (kind sale_access_resend) e em admin_action_log com quem carregou, e tem limite
 * por venda e por pessoa. A palavra-passe nunca é devolvida ao ecrã.
 */
export const resendSaleAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => schema.parse(d))
  .handler(async ({ context, data }) => {
    // Só acesso total (fundador, gestor, sócio): o suporte só lê vendas (AGENTS.md) e isto muda a palavra-passe.
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context, "Sem permissão para reenviar acessos.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    // 1. O email e o nome do aluno, a partir da venda.
    let email: string | null = null;
    let name: string | null = null;
    if (data.kind === "mmpay") {
      const { data: p } = await db.from("mmpay_payments").select("id, link_id, email, name, status, amount_cents, paid_at").eq("id", data.id).maybeSingle();
      if (p?.status === "paid") {
        email = p.email; name = p.name;
        const { paymentGivesClubAccess } = await import("@/lib/billing/mmpay.server");
        if (!(await paymentGivesClubAccess(p)) && !(await hasClubAccess(db, p.email))) throw new Error("Esta venda é um sinal (abaixo de 197 €): não dá acesso ao MM Club.");
      }
    } else if (data.kind === "lead") {
      const { data: l } = await db.from("leads").select("email, nome, status").eq("id", data.id).maybeSingle();
      if (l?.status === "fechou") { email = l.email; name = l.nome; }
    } else {
      const { data: c } = await (db as any).from("mmpay_subscription_charges").select("status, mmpay_subscriptions(customer_email, customer_name)").eq("id", data.id).maybeSingle();
      if (c?.status === "paid") { email = c.mmpay_subscriptions?.customer_email ?? null; name = c.mmpay_subscriptions?.customer_name ?? null; }
    }
    email = (email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("Esta venda não tem email do aluno.");

    // 2. A conta do aluno; o resto (equipa, limites, palavra-passe, email, registo) é igual em Utilizadores.
    const { findUserIdByEmail } = await import("@/lib/billing/guest.server");
    const userId = await findUserIdByEmail(email);
    if (!userId) throw new Error("Este cliente ainda não tem conta no site com este email.");
    const { resendAccessToUser } = await import("./access-resend.server");
    return { ok: true, ...(await resendAccessToUser({
      actorId: context.userId, userId, email, name, logKind: "sale_access_resend", ref: saleAccessRef(data.kind, data.id),
      action: "sale.resend_access", extra: { sale_kind: data.kind, sale_id: data.id },
    })) };
  });
