/** Reenvios de acesso permitidos por venda, por hora. */
export const SALE_ACCESS_PER_HOUR = 3;
/** Reenvios de acesso permitidos por pessoa da equipa, por hora (todas as vendas). */
export const SALE_ACCESS_ACTOR_PER_HOUR = 30;

export const saleAccessRef = (kind: "mmpay" | "lead" | "charge", id: string) => `sale:${kind}:${id}`;
