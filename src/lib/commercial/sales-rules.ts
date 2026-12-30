import { totalsByCurrency } from "./commission-rules";

/** Regra antiga (sem comissão definida para a pessoa): 997 € → R$150, 497 € → R$70. */
export function saleCommissionBrlCents(amountEurCents: number): number | null {
  if (amountEurCents === 99700) return 15000;
  if (amountEurCents === 49700) return 7000;
  return null;
}

export type OwnSale = {
  id: string;
  nome: string | null;
  sale_amount_cents: number | null;
  sale_closed_at: string | null;
  role: "closer" | "sdr";
  commission_cents: number | null;
  commission_currency: string | null;
  /** Número da prestação, quando a linha é uma prestação paga depois da primeira (não é uma venda nova). */
  installment?: number;
};

export function summarizeSales(sales: OwnSale[]) {
  return {
    // As prestações somam ao faturamento e à comissão, mas não contam como vendas novas.
    count: sales.filter(s => !s.installment).length,
    revenueEurCents: sales.reduce((t, s) => t + (s.sale_amount_cents ?? 0), 0),
    commissionByCurrency: totalsByCurrency(sales.map(s => ({ cents: s.commission_cents, currency: s.commission_currency }))),
    undefinedCommissionCount: sales.filter(s => s.commission_cents === null).length,
  };
}

export const formatCommission = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
