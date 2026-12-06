import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Créditos do MM Studio por utilizador, só para o super admin (o victor).
 * Outros admins não veem nem conseguem mudar: o servidor confirma o email do token.
 */
const SUPER_ADMIN_EMAILS = ["victormuabi20@gmail.com"];

function isSuperAdmin(claims: unknown): boolean {
  const email = String((claims as { email?: unknown } | null)?.email ?? "")
    .trim()
    .toLowerCase();
  return Boolean(email) && SUPER_ADMIN_EMAILS.includes(email);
}

type Ctx = { userId: string; claims?: unknown };

/** Saldo de créditos de cada utilizador da lista. Para quem não é super admin devolve allowed:false. */
export const superAdminStudioCredits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ userIds: z.array(z.string().uuid()).max(200) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    if (!isSuperAdmin((context as Ctx).claims))
      return { allowed: false as const, balances: {} as Record<string, number> };
    const balances: Record<string, number> = {};
    if (!data.userIds.length) return { allowed: true as const, balances };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await db
      .from("mm_studio_credits")
      .select("user_id, balance")
      .in("user_id", data.userIds);
    if (error) throw new Error("Não foi possível ler os créditos.");
    for (const r of rows ?? []) balances[r.user_id] = r.balance ?? 0;
    return { allowed: true as const, balances };
  });

/** Últimos movimentos de créditos de uma pessoa (só super admin). */
export const superAdminCreditHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    if (!isSuperAdmin((context as Ctx).claims)) throw new Error("Sem permissão.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [credits, ledger] = await Promise.all([
      db
        .from("mm_studio_credits")
        .select("balance, lifetime_granted, lifetime_spent")
        .eq("user_id", data.userId)
        .maybeSingle(),
      db
        .from("mm_studio_credit_ledger")
        .select("id, delta, reason, created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(15),
    ]);
    if (credits.error || ledger.error) throw new Error("Não foi possível ler os créditos.");
    return {
      balance: credits.data?.balance ?? 0,
      granted: credits.data?.lifetime_granted ?? 0,
      spent: credits.data?.lifetime_spent ?? 0,
      history: ledger.data ?? [],
    };
  });

/** Adiciona créditos à mão, com motivo, registado no ledger como "admin_manual: ...". */
export const superAdminAddCredits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        amount: z.number().int().min(1).max(100000),
        reason: z.string().trim().min(3).max(200),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    if (!isSuperAdmin((context as Ctx).claims)) throw new Error("Sem permissão.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    // O RPC ignora um segundo pedido com o mesmo motivo; um código curto torna cada pedido único.
    const tag = crypto.randomUUID().slice(0, 8);
    const ledgerReason = `admin_manual: ${data.reason} [${tag}]`;
    const { data: balance, error } = await db.rpc("mm_studio_grant_credits", {
      _user_id: data.userId,
      _amount: data.amount,
      _reason: ledgerReason,
    });
    if (error) {
      console.error("[super-admin-credits]", error);
      throw new Error("Não foi possível adicionar os créditos.");
    }
    console.log("[super-admin-credits]", {
      by: (context as Ctx).userId,
      to: data.userId,
      amount: data.amount,
    });
    return { balance: balance as number };
  });
