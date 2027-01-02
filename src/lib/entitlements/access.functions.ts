import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OverdueBlock } from "@/lib/billing/mmpay-overdue.server";
export const getClubAccessState = createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
 const [role, grants] = await Promise.all([
  context.supabase.rpc("has_role",{_user_id:context.userId,_role:"admin"}),
  context.supabase.from("entitlement_grants").select("expires_at,revoked_at,source,metadata").eq("user_id",context.userId).eq("feature_key","academy.access"),
 ]);
 if (role.error || grants.error) throw new Error("Não foi possível verificar o acesso.");
 const isAdmin = Boolean(role.data);
 // Prestação MMpay em atraso há 7+ dias com o cartão recusado. Se esta leitura falhar, ninguém fica bloqueado por engano.
 let overdue: OverdueBlock | null = null;
 const email = (context.claims as {email?:string} | undefined)?.email;
 if (!isAdmin && email) {
  try { overdue = await (await import("@/lib/billing/mmpay-overdue.server")).getOverdueBlock(email); }
  catch (e) { console.error("[mmpay overdue]", e); }
 }
 return {isAdmin,grants:grants.data ?? [],overdue,serverNow:Date.now()};
});