import { loadInstallmentCharges } from "./installment-commissions.server";
import { loadSales, type SaleRow, type SalesDetail } from "./commercial-sales.server";

/**
 * Todas as vendas para o /webinar: as do loadSales mais as prestações do Comercial pagas no intervalo, de vendas
 * de meses anteriores. O loadSales deixa-as de fora (contam no recebido da venda, que é de outro mês), por isso
 * faltavam no faturamento do mês em que foram pagas (Victor, 24/12/2026).
 */
export async function loadAllSales(from: string, to: string, detail: SalesDetail): Promise<SaleRow[]> {
  const [rows, charges] = await Promise.all([loadSales(from, to, { detail }), loadInstallmentCharges(from, to, { withSdr: false })]);
  const have = new Set(rows.map(r => r.id));
  return [...rows, ...charges.filter(c => c.laterMonth && !have.has(c.id)).map((c): SaleRow => ({
    id: c.id, kind: "charge", at: c.at, cents: c.cents, grossCents: c.cents, origin: "prestacao",
    buyer: c.buyer, email: null, product: `${c.product ?? "Assinatura"} · prestação ${c.cycle}`, method: null, plan: null,
    sellerId: c.closerId, contactedBy: null, leadId: null, byLead: false, laterInstallment: true,
  }))];
}
