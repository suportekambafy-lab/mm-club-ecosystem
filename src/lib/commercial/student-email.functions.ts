import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  userId: z.string().uuid().optional(),
  sale: z.object({ kind: z.enum(["mmpay", "lead", "charge"]), id: z.string().uuid() }).optional(),
  newEmail: z.string().trim().toLowerCase().email().max(254),
}).refine(d => Boolean(d.userId) !== Boolean(d.sale), "Indica a conta ou a venda.");

/** Para filtros ilike: o email tem de bater exatamente, sem curingas. */
const exact = (email: string) => email.replace(/[\\%_]/g, c => `\\${c}`);

/**
 * Lápis "Alterar email" (pedido do victor, 12/12/2026), em Vendas e Utilizadores do Comercial e da Webinar.
 * Muda o email de entrada da conta do aluno e os registos com o email antigo (pagamentos MMpay, leads,
 * assinaturas MMpay, cliente de faturação). Recusa contas da equipa e emails que já são de outra conta.
 * Só acesso total. Fica em admin_action_log (member.change_email) com quem mudou. Não envia nada ao aluno.
 */
export const changeStudentEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => schema.parse(d))
  .handler(async ({ context, data }) => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context, "Sem permissão para alterar emails.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { findUserIdByEmail } = await import("@/lib/billing/guest.server");

    // 1. Email antigo e conta (pela conta, ou pelo email guardado na venda).
    let oldEmail = "";
    let userId: string | null = data.userId ?? null;
    if (userId) {
      const u = await supabaseAdmin.auth.admin.getUserById(userId);
      if (u.error || !u.data.user) throw new Error("Utilizador não encontrado.");
      oldEmail = (u.data.user.email ?? "").trim().toLowerCase();
    } else if (data.sale) {
      const { kind, id } = data.sale;
      if (kind === "mmpay") oldEmail = (await db.from("mmpay_payments").select("email").eq("id", id).maybeSingle()).data?.email ?? "";
      else if (kind === "lead") oldEmail = (await db.from("leads").select("email").eq("id", id).maybeSingle()).data?.email ?? "";
      else oldEmail = (await db.from("mmpay_subscription_charges").select("mmpay_subscriptions(customer_email)").eq("id", id).maybeSingle()).data?.mmpay_subscriptions?.customer_email ?? "";
      oldEmail = oldEmail.trim().toLowerCase();
      if (!oldEmail) throw new Error("Esta venda não tem email.");
      userId = await findUserIdByEmail(oldEmail);
    }
    if (oldEmail === data.newEmail) throw new Error("O email novo é igual ao atual.");

    // 2. Proteções: contas da equipa e emails que já pertencem a outra conta.
    if (userId) {
      const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
      if (roles?.some(r => r.role !== "user")) throw new Error("Esta conta é da equipa: o email não muda por aqui.");
    }
    const owner = await findUserIdByEmail(data.newEmail);
    if (owner && owner !== userId) throw new Error("Esse email já pertence a outra conta.");

    // 3. Conta de login (o aluno passa a entrar com o email novo, já confirmado).
    if (userId) {
      const r = await supabaseAdmin.auth.admin.updateUserById(userId, { email: data.newEmail, email_confirm: true });
      if (r.error) throw new Error("Não foi possível alterar o email da conta. Tenta outra vez.");
    }

    // 4. Registos com o email antigo. Falhas aqui não desfazem a conta, mas ficam no registo.
    const updates: Record<string, number | string> = {};
    if (oldEmail) {
      const old = exact(oldEmail);
      const run = async (label: string, q: PromiseLike<{ data: unknown[] | null; error: unknown }>) => {
        const { data: rows, error } = await q;
        updates[label] = error ? "erro" : (rows?.length ?? 0);
      };
      await Promise.all([
        run("mmpay_payments", db.from("mmpay_payments").update({ email: data.newEmail }).ilike("email", old).select("id")),
        run("leads", db.from("leads").update({ email: data.newEmail }).ilike("email", old).select("id")),
        run("mmpay_subscriptions", db.from("mmpay_subscriptions").update({ customer_email: data.newEmail }).ilike("customer_email", old).select("id")),
        ...(userId ? [run("billing_customers", db.from("billing_customers").update({ email: data.newEmail }).eq("user_id", userId).select("user_id"))] : []),
      ]);
    }
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId, action: "member.change_email", entity_type: userId ? "user" : "sale", entity_id: userId ?? data.sale?.id ?? null,
      before: { email: oldEmail }, after: { email: data.newEmail, sale: data.sale ?? null, updates } as never,
    });
    const failed = Object.values(updates).includes("erro");
    return { ok: true, oldEmail, newEmail: data.newEmail, hasAccount: Boolean(userId), partial: failed };
  });
