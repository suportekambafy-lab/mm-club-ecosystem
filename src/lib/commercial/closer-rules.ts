/**
 * Regras do closer e da call marcada (pedido do victor, 15/12/2026).
 * - O closer só vê os leads com call marcada para ele (ou vendas que ele fechou) e só faz duas coisas:
 *   registar o resultado da call e fechar a venda. Não muda outros estados, não assume nem cria leads.
 * - Ninguém tira um lead de "Call marcada" sem dizer o que aconteceu na call (fechar a venda já conta como call realizada).
 */

/** Closer "puro": tem o cargo closer e não é SDR, admin nem super admin. */
export function isRestrictedCloser(roles: string[], superAdmin: boolean): boolean {
  return !superAdmin && roles.includes("closer") && !roles.includes("sdr") && !roles.includes("admin");
}

export const CLOSER_ONLY_MESSAGE = "O closer só regista o resultado da call e fecha a venda.";
export const CALL_OUTCOME_FIRST_MESSAGE = "Primeiro diz o que aconteceu na call: Call realizada, Cliente faltou ou Remarcada.";

/** Pode este lead mudar para `next`? Devolve o motivo quando não pode. */
export function statusChangeProblem(
  lead: { status?: string | null; call_outcome?: string | null },
  next: string | null | undefined,
  who: { restrictedCloser: boolean },
): string | null {
  if (!next || next === lead.status) return null;
  if (who.restrictedCloser && next !== "fechou") return CLOSER_ONLY_MESSAGE;
  if (lead.status === "call_marcada" && next !== "fechou" && !lead.call_outcome) return CALL_OUTCOME_FIRST_MESSAGE;
  return null;
}
