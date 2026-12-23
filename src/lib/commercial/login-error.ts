/** Porque o Supabase recusou a entrada, em português. Antes tudo aparecia como "palavra-passe incorreta", mesmo com a conta bloqueada. */
export function loginErrorMessage(err: { message?: string; code?: string; status?: number } | null | undefined): string {
  const m = `${err?.code ?? ""} ${err?.message ?? ""}`.toLowerCase();
  if (m.includes("banned")) return "Esta conta está bloqueada. Pede ao administrador para a ativar de novo na Equipa.";
  if (m.includes("not_confirmed") || m.includes("not confirmed")) return "O email desta conta ainda está por confirmar.";
  if (err?.status === 429 || m.includes("rate limit") || m.includes("rate_limit") || m.includes("too many")) return "Muitas tentativas seguidas. Espera alguns minutos e tenta novamente.";
  if (m.includes("invalid login") || m.includes("invalid_credentials")) return "Email ou palavra-passe incorretos.";
  return "Não foi possível entrar. Tenta novamente.";
}
