/**
 * MMpay — link para o cliente trocar o cartão de uma assinatura. Módulo puro (sem rede nem base).
 * O código do link leva o id da assinatura e a validade, assinados pelo servidor: não precisa de tabela.
 */
import { z } from "zod";

export const CARD_LINK_DAYS = 7;
/** Referência que vai na ordem Viva, para o aviso de pagamento saber de que assinatura é. */
export const CARD_ORDER_PREFIX = "mmcard:";

export const cardTokenSchema = z.string().regex(/^[0-9a-f]{32}\.[0-9a-z]{6,10}\.[0-9a-f]{40}$/);

export type CardLinkSubscription = {
  status: string;
  next_charge_at: string | null;
  charges_count: number;
  total_cycles: number | null;
};

/**
 * "pay": há uma prestação vencida, o cliente paga-a com o cartão novo (que fica guardado).
 * "verify": nada em atraso, o cartão novo só é verificado (0 €).
 * null: a assinatura já não cobra nada, não há cartão para trocar.
 */
export function cardLinkMode(sub: CardLinkSubscription, now = new Date()): "pay" | "verify" | null {
  if (sub.status !== "active" && sub.status !== "past_due") return null;
  if (sub.total_cycles != null && sub.charges_count >= sub.total_cycles) return null;
  if (sub.status === "past_due") return "pay";
  return sub.next_charge_at != null && new Date(sub.next_charge_at).getTime() <= now.getTime() ? "pay" : "verify";
}

export const cardOrderReference = (subscriptionId: string) => `${CARD_ORDER_PREFIX}${subscriptionId}`;

export function subscriptionOfCardOrder(reference: string | null | undefined): string | null {
  const id = reference?.startsWith(CARD_ORDER_PREFIX) ? reference.slice(CARD_ORDER_PREFIX.length) : null;
  return id && z.string().uuid().safeParse(id).success ? id : null;
}

/** Mensagem pronta a enviar ao cliente. */
export function cardLinkMessage(input: { name: string | null; product: string; url: string; mode: "pay" | "verify"; amount: string }): string {
  const first = input.name?.trim().split(/\s+/)[0];
  const why = input.mode === "pay"
    ? `Tens uma prestação por pagar (${input.amount}). Neste link pagas com o cartão novo, que fica guardado para as próximas:`
    : "Neste link podes trocar o cartão das próximas prestações. Não pagas nada agora:";
  return `Olá${first ? ` ${first}` : ""}! Aqui é a equipa do MM Club, sobre "${input.product}". ${why}\n${input.url}\nO link é só teu e vale ${CARD_LINK_DAYS} dias.`;
}
