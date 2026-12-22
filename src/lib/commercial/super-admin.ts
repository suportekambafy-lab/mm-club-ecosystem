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

/**
 * Acesso total ao Comercial (pedido do Victor, 11/12/2026): o fundador e quem ele marcou na Equipa como
 * Gestor comercial ou Sócio. A marca vive em app_metadata da conta, que só o servidor escreve e que vem
 * dentro do token verificado; depois de a tirar, deixa de valer quando o token renova (até cerca de 1 hora),
 * ou logo, se a pessoa for removida da equipa. Gerir a equipa (cargos, contas, credenciais) continua só do fundador.
 */
export function hasFullAccessClaims(claims: unknown): boolean {
  if (isSuperAdminClaims(claims)) return true;
  return (claims as { app_metadata?: { commercial_manager?: unknown } } | null)?.app_metadata?.commercial_manager === true;
}

/**
 * CRM do Webinar (/webinar), separado do Comercial (pedido do Victor, 16/12/2026). O fundador marca na Equipa
 * quem entra, com o cargo "Webinar" (app_metadata.webinar_access, que só o servidor escreve e vem no token).
 * Quem tem este cargo usa o /webinar por inteiro e, no Comercial, continua só com o que o seu outro cargo dá.
 */
export function hasWebinarClaims(claims: unknown): boolean {
  return (claims as { app_metadata?: { webinar_access?: unknown } } | null)?.app_metadata?.webinar_access === true;
}

type Ctx = { supabase: any; userId: string; claims?: unknown };

/**
 * Para tudo o que as páginas do /webinar usam: o cargo Webinar, ou o acesso total ao Comercial (como antes).
 * O que é só do Comercial (Financeiro, Equipa, metas, registar vendas, leads) continua em assertCommercialSuperAdmin.
 */
export async function assertWebinarAccess(ctx: Ctx, message = "Sem permissão para ver isto.") {
  if (hasWebinarClaims(ctx.claims)) return;
  await assertCommercialSuperAdmin(ctx, message);
}

/** Acesso total (fundador, gestor comercial ou sócio) e da equipa comercial; senão recusa. */
export async function assertCommercialSuperAdmin(ctx: Ctx, message = "Sem permissão para ver isto.") {
  if (!hasFullAccessClaims(ctx.claims)) throw new Error(message);
  const { data, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (error || data !== true) throw new Error(message);
}

/** Sócios: o fundador e quem ele marcou na Equipa como Sócio (app_metadata.commercial_partner). O gestor comercial não conta. */
export function isPartnerClaims(claims: unknown): boolean {
  if (isSuperAdminClaims(claims)) return true;
  const meta = (claims as { app_metadata?: { commercial_manager?: unknown; commercial_partner?: unknown } } | null)?.app_metadata;
  return meta?.commercial_manager === true && meta?.commercial_partner === true;
}

/** Financeiro (salários, comissões de todos, custos): só os sócios (Victor, 22/12/2026). */
export async function assertCommercialPartner(ctx: Ctx, message = "Só os sócios veem o Financeiro.") {
  if (!isPartnerClaims(ctx.claims)) throw new Error(message);
  await assertCommercialSuperAdmin(ctx, message);
}

/** Só o fundador: gerir a equipa (quem entra, cargos, comissões, contas). */
export async function assertCommercialFounder(ctx: Ctx, message = "Só o fundador pode gerir a equipa.") {
  if (!isSuperAdminClaims(ctx.claims)) throw new Error(message);
  const { data, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (error || data !== true) throw new Error(message);
}

/** Atendente de suporte ativo (linha em support_agents). */
export async function isActiveSupportAgent(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("support_agents").select("user_id").eq("user_id", userId).eq("active", true).maybeSingle();
  return Boolean(data);
}

/**
 * Quem pode ler Vendas, Alunos e Recorrentes: acesso total, ou o suporte (só leitura).
 * Nada do que altera dinheiro ou vendas usa esta verificação.
 */
export async function assertSalesReader(ctx: Ctx, message = "Sem permissão para ver isto.") {
  // Desde 14/12/2026 (Victor): enquanto a operação é pequena, toda a equipa do Comercial (SDR, closers,
  // suporte e quem tem acesso total) vê a lista de vendas e pode corrigir o closer e o SDR de cada uma.
  const { data } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (data === true) return;
  if (!(await isActiveSupportAgent(ctx.userId))) throw new Error(message);
}

/**
 * Ver as contas dos alunos e dar acesso ao MM Club (pedido do Victor, 22/12/2026): toda a equipa do Comercial
 * (SDR, closers), o suporte e quem usa o CRM do Webinar. Serve para listar, criar conta, dar acesso e reenviar o
 * acesso. Alterar o email, corrigir ou eliminar contas continua em assertWebinarAccess.
 */
export async function assertAccessGranter(ctx: Ctx, message = "Sem permissão para dar acessos.") {
  if (hasWebinarClaims(ctx.claims)) return;
  await assertSalesReader(ctx, message);
}
