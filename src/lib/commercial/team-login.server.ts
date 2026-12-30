import { createClient } from "@supabase/supabase-js";
import { loginErrorMessage } from "./login-error";

/**
 * Atributos gravados com uma palavra-passe definida pelo fundador. "Remover" da equipa bloqueia o login, e
 * voltar a adicionar a pessoa não o desbloqueava: a palavra-passe ficava certa mas a entrada era recusada.
 */
export const passwordAttributes = (password: string) => ({ password, email_confirm: true, ban_duration: "none" });

/** Entra uma vez com os dados acabados de guardar, para só dizermos "já pode entrar" quando é verdade. Fecha logo essa sessão. */
export async function assertCanSignIn(email: string | undefined, password: string) {
  const url = process.env.SUPABASE_URL; const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!email) throw new Error("Esta conta não tem email: a pessoa não consegue entrar com palavra-passe.");
  if (!url || !key) return;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    console.error("[team-login] a entrada de teste falhou", error.code ?? error.status);
    throw new Error(`A palavra-passe foi guardada, mas a entrada de teste falhou: ${loginErrorMessage(error)}`);
  }
  await client.auth.signOut({ scope: "local" }).catch(() => null);
}
