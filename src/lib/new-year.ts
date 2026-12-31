/**
 * Saudação de Ano Novo (2027): regras de quando e onde aparece.
 * Aparece uma vez por dispositivo e desliga-se sozinha depois do Dia de Reis.
 */
export const NEW_YEAR_SEEN_KEY = "mm.ano-novo.2027.alunos";
/** Fim de 6 de janeiro de 2027, hora de Lisboa (UTC+0 no inverno). */
export const NEW_YEAR_ENDS_AT = Date.UTC(2027, 0, 7);

/** Só no Início dos alunos, depois do login; nunca na página pública, pagamentos ou lives. */
export function isNewYearEntrance(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === "/dashboard";
}

export function shouldGreetNewYear(input: {
  pathname: string;
  now: number;
  seen: boolean;
  /** ?ano-novo=1 no endereço: rever a animação. */
  forced: boolean;
}): boolean {
  if (!isNewYearEntrance(input.pathname) || input.now >= NEW_YEAR_ENDS_AT) return false;
  return input.forced || !input.seen;
}
