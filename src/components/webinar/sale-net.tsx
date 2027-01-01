import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";

/** Por baixo do valor: quanto já entrou de uma venda parcelada, ou que a prestação só conta no líquido. */
export function SaleNet({ sale }: { sale: { kind: string; grossCents: number; receivedCents: number } }) {
  const text = sale.kind === "charge" ? (sale.grossCents > 0 ? null : "só no líquido") : sale.receivedCents < sale.grossCents ? `entrou ${formatSaleAmount(sale.receivedCents)}` : null;
  return text ? <span className="block text-[11px] font-normal text-muted-foreground">{text}</span> : null;
}
