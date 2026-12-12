import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SALE_ACCESS_PER_HOUR, SALE_ACCESS_ACTOR_PER_HOUR, saleAccessRef } from "./sale-access-rules";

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

    // 2. Limites: poucos reenvios por venda e por pessoa, na última hora.
    const ref = saleAccessRef(data.kind, data.id);
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [bySale, byActor] = await Promise.all([
      db.from("email_log").select("id", { count: "exact", head: true }).eq("kind", "sale_access_resend").eq("ref", ref).eq("status", "sent").gte("sent_at", since),
      db.from("admin_action_log").select("id", { count: "exact", head: true }).eq("action", "sale.resend_access").eq("actor_id", context.userId).gte("created_at", since),
    ]);
    if ((bySale.count ?? 0) >= SALE_ACCESS_PER_HOUR) throw new Error(`Já reenviaste o acesso desta venda ${SALE_ACCESS_PER_HOUR} vezes na última hora. Espera um pouco.`);
    if ((byActor.count ?? 0) >= SALE_ACCESS_ACTOR_PER_HOUR) throw new Error("Chegaste ao limite de reenvios por hora. Espera um pouco.");

    // 3. A conta do aluno. Contas da equipa nunca mudam de palavra-passe por aqui.
    const { findUserIdByEmail } = await import("@/lib/billing/guest.server");
    const userId = await findUserIdByEmail(email);
    if (!userId) throw new Error("Este cliente ainda não tem conta no site com este email.");
    const { data: roles } = await db.from("user_roles").select("role").eq("user_id", userId);
    if (roles?.some(r => r.role !== "user")) throw new Error("Esta conta é da equipa: a palavra-passe não muda por aqui.");
    if (!name) {
      const { data: prof } = await db.from("profiles").select("display_name").eq("id", userId).maybeSingle();
      name = prof?.display_name ?? null;
    }

    // 4. Palavra-passe nova e o mesmo email de boas-vindas.
    const { resetMemberPassword, sendNewMemberAccess } = await import("@/lib/member-onboarding.server");
    const password = await resetMemberPassword(db, userId).catch(() => { throw new Error("Não foi possível criar uma palavra-passe nova. Tenta outra vez."); });
    let sent = false;
    let failure: string | null = null;
    try {
      const result = await sendNewMemberAccess({
        email, name, password, eventId: `sale-resend-${data.id}-${Date.now()}`,
        accessDescription: "Voltámos a enviar-te os teus dados de acesso ao MM Club, com uma palavra-passe nova (a anterior deixou de funcionar).",
      });
      sent = result.sent;
      if (!sent) failure = "suppressed";
    } catch (e) {
      failure = e instanceof Error ? e.message.slice(0, 300) : "erro";
      console.error("[sale.resend_access] falha no envio", data.kind, data.id);
    }
    await Promise.all([
      db.from("email_log").insert({ kind: "sale_access_resend", ref, recipient: email, user_id: userId, status: sent ? "sent" : "failed", error: failure }),
      db.from("admin_action_log").insert({ actor_id: context.userId, action: "sale.resend_access", entity_type: "user", entity_id: userId, after: { email, sale_kind: data.kind, sale_id: data.id, sent, password_reset: true } }),
    ]);
    if (!sent) throw new Error("A palavra-passe foi renovada, mas o email não saiu. Tenta outra vez daqui a pouco.");
    return { ok: true, email };
  });
