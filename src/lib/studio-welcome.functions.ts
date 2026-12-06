import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STUDIO_COSTS } from "@/lib/studio-config";

/**
 * Oferta de boas-vindas do MM Studio: créditos para 1 vídeo (8 s) + 1 pedido de imagens
 * (o Studio cria 2 fotos por pedido). Dada uma só vez por conta: o RPC
 * mm_studio_grant_credits (3 argumentos) ignora um segundo pedido com o mesmo motivo.
 */
export const WELCOME_STUDIO_CREDITS = STUDIO_COSTS.video + 2 * STUDIO_COSTS.imageSingle; // 250 + 80 = 330
const WELCOME_REASON = "welcome_studio";
/**
 * Contas criadas a partir desta data recebem a oferta. A equipa (SDR, Closer, Atendente)
 * recebe sempre. null = todas as contas com acesso, incluindo alunos antigos.
 */
const WELCOME_SINCE: string | null = "2026-12-06T00:00:00Z";

export const claimWelcomeStudioCredits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const uid = (context as { userId: string }).userId;

    const { data: already } = await db.from("mm_studio_credit_ledger").select("id").eq("user_id", uid).eq("reason", WELCOME_REASON).limit(1);
    if ((already ?? []).length) return { granted: false, reason: "already" as const };

    // Só quem tem acesso ao MM Club (alunos com acesso ativo, equipa, admins).
    const [{ data: access }, { data: roles }, { data: agent }] = await Promise.all([
      db.rpc("has_feature", { _user_id: uid, _feature: "academy.access" }),
      db.from("user_roles").select("role").eq("user_id", uid).in("role", ["sdr", "closer", "admin"]),
      db.from("support_agents").select("active").eq("user_id", uid).maybeSingle(),
    ]);
    const team = (roles ?? []).length > 0 || Boolean(agent?.active);
    if (!access && !team) return { granted: false, reason: "no_access" as const };

    if (!team && WELCOME_SINCE) {
      const { data: u } = await db.auth.admin.getUserById(uid);
      const created = u?.user?.created_at;
      if (!created || created < WELCOME_SINCE) return { granted: false, reason: "old_account" as const };
    }

    const { data: balance, error } = await db.rpc("mm_studio_grant_credits", {
      _user_id: uid,
      _amount: WELCOME_STUDIO_CREDITS,
      _reason: WELCOME_REASON,
    });
    if (error) {
      console.error("[welcome-credits]", error);
      return { granted: false, reason: "error" as const };
    }
    return { granted: true, amount: WELCOME_STUDIO_CREDITS, balance: balance as number };
  });
