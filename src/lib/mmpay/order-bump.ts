/**
 * Order bump (victor, 25/12/2026): um extra opcional que o cliente junta à compra no checkout.
 * Só em pagamentos únicos: numa assinatura o extra seria cobrado outra vez em cada prestação.
 * Módulo puro: seguro para importar no cliente e no servidor.
 */
import { MIN_ACCESS_SALE_CENTS, saleGivesAccess } from "./deposit-rules";

export const MAX_BUMP_TITLE_LENGTH = 80;
export const MAX_BUMP_DESCRIPTION_LENGTH = 300;
const MIN_BUMP_CENTS = 100;
const MAX_BUMP_CENTS = 5_000_000;

export type OrderBump = {
  title: string;
  description: string | null;
  amountCents: number;
  /** Quem compra o extra fica com acesso ao MM Club sem data de fim, em vez de 6 meses. */
  lifetime: boolean;
};

type BumpColumns = { bump_title?: string | null; bump_description?: string | null; bump_amount_cents?: number | null; bump_lifetime?: boolean | null };

export function bumpOf(row: BumpColumns & { billing_type?: string | null }): OrderBump | null {
  if (row.billing_type === "subscription" || !row.bump_title || !row.bump_amount_cents) return null;
  return { title: row.bump_title, description: row.bump_description ?? null, amountCents: row.bump_amount_cents, lifetime: Boolean(row.bump_lifetime) };
}

export function bumpColumns(bump: OrderBump | null) {
  return {
    bump_title: bump?.title.trim() ?? null,
    bump_description: bump?.description?.trim() || null,
    bump_amount_cents: bump?.amountCents ?? null,
    bump_lifetime: bump?.lifetime ?? false,
  };
}

export function validateOrderBump(
  bump: OrderBump,
  link: { amountCents: number; subscription: boolean; code?: string | null; unlocksFeature?: string | null },
): string | null {
  if (link.subscription) return "O order bump só funciona em pagamentos únicos.";
  const title = bump.title.trim();
  if (!title || title.length > MAX_BUMP_TITLE_LENGTH) return `O nome do order bump é obrigatório (máx. ${MAX_BUMP_TITLE_LENGTH} caracteres).`;
  if (!Number.isInteger(bump.amountCents) || bump.amountCents < MIN_BUMP_CENTS) return "O preço mínimo do order bump é 1,00 €.";
  if (bump.amountCents > MAX_BUMP_CENTS) return "O preço máximo do order bump é 50 000 €.";
  if ((bump.description?.trim().length ?? 0) > MAX_BUMP_DESCRIPTION_LENGTH) return `A frase do order bump pode ter no máximo ${MAX_BUMP_DESCRIPTION_LENGTH} caracteres.`;
  if (bump.lifetime) {
    if (link.unlocksFeature) return "Este link desbloqueia só um extra: não pode vender acesso vitalício ao MM Club.";
    // Um sinal não dá acesso: vender-lhe acesso vitalício deixaria o cliente a pagar por algo que não recebe.
    if (!saleGivesAccess(link.amountCents, { billingType: "one_time", totalCents: null, unlocksFeature: null, code: link.code }))
      return `O acesso vitalício só pode ser vendido em links a partir de ${MIN_ACCESS_SALE_CENTS / 100} € (abaixo disso a venda é um sinal e não dá acesso).`;
  }
  return null;
}

/** O que se cobra hoje, com ou sem o extra. */
export function withBump(amountCents: number, title: string, bump: OrderBump | null): { amountCents: number; title: string } {
  return bump ? { amountCents: amountCents + bump.amountCents, title: `${title} + ${bump.title}` } : { amountCents, title };
}

/** Nome do que foi vendido, com o extra, para a equipa ver nas vendas e transações. */
export function soldProduct(product: string | null | undefined, bumpTitle: string | null | undefined): string | null {
  if (!bumpTitle) return product ?? null;
  return product ? `${product} + ${bumpTitle}` : bumpTitle;
}

/** Valor da venda sem o extra: é este que decide se a venda é um sinal. */
export function baseSaleCents(p: { amount_cents: number; bump_amount_cents?: number | null }): number {
  return p.amount_cents - (p.bump_amount_cents ?? 0);
}
