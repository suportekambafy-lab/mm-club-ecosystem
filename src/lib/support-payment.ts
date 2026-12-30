/**
 * Links de pagamento enviados pelo chat de suporte. Módulo puro (cliente e servidor).
 */
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { leadPaymentUrl } from "@/lib/commercial/sales-channel-rules";

export type SupportPayLink = {
  id: string;
  code: string;
  title: string;
  /** Valor total da venda (com prestações, o total). */
  totalCents: number;
  /** Valor de cada prestação quando é a prestações; null nas vendas únicas. */
  installmentCents: number | null;
  installments: number | null;
  coverUrl: string | null;
};

/** "997,00 €" ou "997,00 € (3× 332,34 €)". */
export function supportLinkPrice(l: Pick<SupportPayLink, "totalCents" | "installmentCents" | "installments">): string {
  const total = formatSaleAmount(l.totalCents);
  return l.installments && l.installments > 1 && l.installmentCents
    ? `${total} (${l.installments}× ${formatSaleAmount(l.installmentCents)})`
    : total;
}

/** URL do link com a referência da conversa, para a venda ficar do suporte. */
export function supportPaymentUrl(origin: string, code: string, token: string): string {
  return leadPaymentUrl(origin, code, token);
}

/** Link clicável em markdown, com o nome e o preço. */
export function supportLinkMarkdown(l: Pick<SupportPayLink, "title" | "totalCents" | "installmentCents" | "installments">, url: string): string {
  const label = `${l.title.replace(/[[\]]/g, "").trim()} · ${supportLinkPrice(l)}`;
  return `[Pagar ${label}](${url})`;
}

/** Mensagem que o membro recebe no chat quando um atendente envia o link. */
export function supportLinkMessage(l: Pick<SupportPayLink, "title" | "totalCents" | "installmentCents" | "installments">, url: string, note?: string | null): string {
  const intro = note?.trim() || "Aqui está o link para o pagamento:";
  return `${intro}\n\n${supportLinkMarkdown(l, url)}`;
}
