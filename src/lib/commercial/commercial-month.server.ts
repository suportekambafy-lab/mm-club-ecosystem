import { paidEntries, totalsByOrigin } from "./commercial-scope-rules";

/**
 * Vendas do intervalo e o que entrou nele, para o faturamento pelo mês pago (Victor, 16/12/2026):
 * `rows` são as vendas (valor contratado, por origem); `entries` é o dinheiro do Comercial pela data em que
 * entrou: o primeiro pagamento de cada venda e cada prestação seguinte paga no intervalo, mesmo de vendas antigas.
 */
export async function loadPaid(from: string, to: string) {
  const { loadSales } = await import("./commercial-sales.server");
  const { loadInstallmentCharges } = await import("./installment-commissions.server");
  const [sales, installments] = await Promise.all([
    loadSales(from, to, { detail: "totals" }),
    loadInstallmentCharges(from, to, { withSdr: false }),
  ]);
  // Uma prestação que conta para o Comercial não aparece outra vez em "fora do Comercial".
  const counted = new Set(installments.map((i) => i.id));
  const rows = sales.filter((r) => !(r.kind === "charge" && counted.has(r.id)));
  // Prestações de vendas de meses anteriores: somam também no bruto do mês em que foram pagas (Victor, 24/12/2026).
  const later = installments.filter((i) => i.laterMonth).map((i) => ({ at: i.at, cents: i.cents }));
  return { rows, later, entries: paidEntries(rows, installments) };
}

/** Faturamento bruto do Comercial na janela: o mesmo `revenueCents` da meta do mês em monthlyGoalProgress. */
export async function commercialRevenue(startIso: string, endIso: string) {
  const { rows, later } = await loadPaid(startIso, endIso);
  const inside = (at: string) => at >= startIso && at < endIso;
  const month = totalsByOrigin(rows.filter((r) => inside(r.at)));
  return {
    revenueCents:
      month.commercialCents + later.reduce((t, i) => t + (inside(i.at) ? i.cents : 0), 0),
    sales: month.commercialCount,
  };
}
