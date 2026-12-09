/**
 * Super admin do Comercial: a única pessoa que vê tudo (faturação da empresa, transações,
 * Live View, MMpay, equipa, comissões de todos). Pedido do victor a 09/12/2026.
 * O servidor confirma pelo email do token; esconder o menu não chega.
 */
export const SUPER_ADMIN_EMAILS = ["victormuabi20@gmail.com"];

export function isSuperAdminClaims(claims: unknown): boolean {
  const email = String((claims as { email?: unknown } | null)?.email ?? "").trim().toLowerCase();
  return Boolean(email) && SUPER_ADMIN_EMAILS.includes(email);
}

type Ctx = { supabase: any; userId: string; claims?: unknown };

/** Super admin e da equipa comercial; senão recusa. */
export async function assertCommercialSuperAdmin(ctx: Ctx, message = "Só o super admin pode ver isto.") {
  if (!isSuperAdminClaims(ctx.claims)) throw new Error(message);
  const { data, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (error || data !== true) throw new Error(message);
}
