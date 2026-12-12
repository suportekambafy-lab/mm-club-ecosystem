import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { saleAccessRef } from "./sale-access-rules";

const schema = z.object({ kind: z.enum(["mmpay", "lead", "charge"]), id: z.string().uuid() });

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
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context, "Sem permissão para reenviar acessos.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    // 1. O email e o nome do aluno, a partir da venda.
    let email: string | null = null;
    let name: string | null = null;
    if (data.kind === "mmpay") {
      const { data: p } = await db.from("mmpay_payments").select("email, name, status").eq("id", data.id).maybeSingle();
      if (p?.status === "paid") { email = p.email; name = p.name; }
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
