/**
 * Regras da palavra-passe que o fundador define para alguém da equipa em /comercial/equipa
 * (pedido do victor a 14/12/2026). O Supabase guarda até 72 bytes (bcrypt); acima disso cortaria em silêncio.
 */
export const TEAM_PASSWORD_MIN = 8;
export const TEAM_PASSWORD_MAX_BYTES = 72;

/** Devolve o problema em português, ou null se a palavra-passe serve. */
export function teamPasswordProblem(password: string): string | null {
  if (password.length < TEAM_PASSWORD_MIN) return `A palavra-passe tem de ter pelo menos ${TEAM_PASSWORD_MIN} caracteres.`;
  if (new TextEncoder().encode(password).length > TEAM_PASSWORD_MAX_BYTES) return "A palavra-passe é demasiado comprida (máx. 72 caracteres).";
  if (password.trim() !== password) return "A palavra-passe não pode começar nem acabar com espaços.";
  if (!/\S/.test(password)) return "A palavra-passe não pode ser só espaços.";
  return null;
}
