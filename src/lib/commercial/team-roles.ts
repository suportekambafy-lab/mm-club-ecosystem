/**
 * Cargos da equipa no Comercial. SDR e Closer são o acesso (user_roles); Atendente é o suporte;
 * Gestor comercial é um título: não tem papel próprio na base de dados, por isso entra com o acesso
 * de SDR ou de Closer (Closer quando não se escolhe nenhum) e fica marcado na conta (app_metadata).
 * O título não dá a visão do super admin: faturação e vendas dos colegas continuam só para ele.
 * "Webinar" (Victor, 16/12/2026) é outro título na conta (app_metadata.webinar_access): dá o CRM do Webinar
 * (/webinar) por inteiro e não muda nada no Comercial. Junta-se sempre a outro cargo, para a pessoa aparecer na Equipa.
 */
export const TEAM_ROLES = ["sdr", "closer", "atendente", "gestor", "socio", "webinar"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const TEAM_ROLE_LABEL: Record<TeamRole, string> = { socio: "Sócio", gestor: "Gestor comercial", sdr: "SDR", closer: "Closer", atendente: "Atendente", webinar: "Webinar" };
const ORDER: TeamRole[] = ["socio", "gestor", "sdr", "closer", "atendente", "webinar"];
/** Gestor comercial e Sócio são títulos com acesso total ao Comercial (11/12/2026); o acesso de base vem de SDR/Closer. */
export const hasFullAccessTitle = (roles: TeamRole[]) => roles.includes("gestor") || roles.includes("socio");

/** "Gestor comercial · Closer · Atendente", sempre com o gestor primeiro. */
export function teamRoleLabel(roles: TeamRole[]): string {
  return ORDER.filter(r => roles.includes(r)).map(r => TEAM_ROLE_LABEL[r]).join(" · ");
}

/** Papel de acesso gravado em user_roles para estes cargos. */
export function commercialBaseRole(roles: TeamRole[]): "sdr" | "closer" | "none" {
  if (roles.includes("sdr")) return "sdr";
  if (roles.includes("closer") || hasFullAccessTitle(roles)) return "closer";
  return "none";
}

/** O gestor foi escolhido sem SDR nem Closer: o acesso de closer é só o suporte do título e não se mostra. */
export const isManagerOnly = (roles: TeamRole[]) => hasFullAccessTitle(roles) && !roles.includes("sdr") && !roles.includes("closer");

/** Cargos a mostrar: junta o título de gestor ao que está na base e esconde o closer implícito. */
export function shownTeamRoles(stored: TeamRole[], manager: { is: boolean; solo: boolean; partner?: boolean; webinar?: boolean }): TeamRole[] {
  const plain = stored.filter(r => r !== "gestor" && r !== "socio" && r !== "webinar");
  const extra: TeamRole[] = manager.webinar ? ["webinar"] : [];
  if (!manager.is) return [...plain, ...extra];
  const base = manager.solo ? plain.filter(r => r !== "closer" && r !== "sdr") : plain;
  return [manager.partner ? "socio" : "gestor", ...base, ...extra];
}

/** O Webinar sozinho não chega: tem de vir com outro cargo, senão a pessoa não aparece na Equipa. */
export const hasBaseTeamRole = (roles: TeamRole[]) => roles.some(r => r !== "webinar");
export const validTeamRoles = (roles: TeamRole[]) => hasBaseTeamRole(roles) && !(roles.includes("sdr") && roles.includes("closer")) && !(roles.includes("gestor") && roles.includes("socio"));
