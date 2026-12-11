/**
 * Cargos da equipa no Comercial. SDR e Closer são o acesso (user_roles); Atendente é o suporte;
 * Gestor comercial é um título: não tem papel próprio na base de dados, por isso entra com o acesso
 * de SDR ou de Closer (Closer quando não se escolhe nenhum) e fica marcado na conta (app_metadata).
 * O título não dá a visão do super admin: faturação e vendas dos colegas continuam só para ele.
 */
export const TEAM_ROLES = ["sdr", "closer", "atendente", "gestor"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const TEAM_ROLE_LABEL: Record<TeamRole, string> = { gestor: "Gestor comercial", sdr: "SDR", closer: "Closer", atendente: "Atendente" };
const ORDER: TeamRole[] = ["gestor", "sdr", "closer", "atendente"];

/** "Gestor comercial · Closer · Atendente", sempre com o gestor primeiro. */
export function teamRoleLabel(roles: TeamRole[]): string {
  return ORDER.filter(r => roles.includes(r)).map(r => TEAM_ROLE_LABEL[r]).join(" · ");
}

/** Papel de acesso gravado em user_roles para estes cargos. */
export function commercialBaseRole(roles: TeamRole[]): "sdr" | "closer" | "none" {
  if (roles.includes("sdr")) return "sdr";
  if (roles.includes("closer") || roles.includes("gestor")) return "closer";
  return "none";
}

/** O gestor foi escolhido sem SDR nem Closer: o acesso de closer é só o suporte do título e não se mostra. */
export const isManagerOnly = (roles: TeamRole[]) => roles.includes("gestor") && !roles.includes("sdr") && !roles.includes("closer");

/** Cargos a mostrar: junta o título de gestor ao que está na base e esconde o closer implícito. */
export function shownTeamRoles(stored: TeamRole[], manager: { is: boolean; solo: boolean }): TeamRole[] {
  if (!manager.is) return stored.filter(r => r !== "gestor");
  const base = manager.solo ? stored.filter(r => r !== "closer" && r !== "sdr") : stored;
  return ["gestor", ...base.filter(r => r !== "gestor")];
}

export const validTeamRoles = (roles: TeamRole[]) => roles.length > 0 && !(roles.includes("sdr") && roles.includes("closer"));
