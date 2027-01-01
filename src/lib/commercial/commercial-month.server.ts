import { isCommercial, paidEntries, totalsByOrigin } from "./commercial-scope-rules";
import type { SalesDetail } from "./commercial-sales.server";

/**
 * Vendas do intervalo e o que entrou nele, para o faturamento pelo mês pago (Victor, 16/12/2026):
 * `rows` são as vendas (valor contratado, por origem); `entries` é o dinheiro do Comercial pela data em que
 * entrou: o primeiro pagamento de cada venda e cada prestação seguinte paga no intervalo, mesmo de vendas antigas.
 */
export async function loadPaid(from: string, to: string, detail: SalesDetail = "totals") {
  const { loadSales } = await import("./commercial-sales.server");
  const { loadInstallmentCharges } = await import("./installment-commissions.server");
  const [sales, installments] = await Promise.all([
    loadSales(from, to, { detail }),
    loadInstallmentCharges(from, to, { withSdr: false }),
  ]);
  // Uma prestação que conta para o Comercial não aparece outra vez em "fora do Comercial".
  const counted = new Set(installments.map((i) => i.id));
  const rows = sales.filter((r) => !(r.kind === "charge" && counted.has(r.id)));
  // Só as cobranças de assinaturas sem fim definido somam também no bruto (Victor, 01/01/2027; ver hasFixedTotal).
  const renewals = installments.filter((i) => i.renewal);
  return { rows, renewals, entries: paidEntries(rows, installments) };
}

/**
 * Todas as vendas (Comercial e Webinar) no mesmo formato, para o /webinar e o Live View:
 * `gross` é o valor total de cada venda, na data da venda; `net` é o dinheiro na data em que entrou.
 */
export async function loadAllSales(from: string, to: string, detail: SalesDetail = "totals") {
  const { rows, renewals, entries } = await loadPaid(from, to, detail);
  return {
    rows,
    renewals,
    gross: [
      ...rows.filter((r) => r.grossCents > 0).map((r) => ({ at: r.at, cents: r.grossCents, installment: r.kind === "charge" })),
      ...renewals.map((i) => ({ at: i.at, cents: i.cents, installment: true })),
    ],
    net: [
      ...entries,
      ...rows.filter((r) => !isCommercial(r.origin)).map((r) => ({ at: r.at, cents: r.cents, installment: r.kind === "charge" })),
    ],
  };
}

/** Faturamento bruto do Comercial na janela: o mesmo `revenueCents` da meta do mês em monthlyGoalProgress. */
export async function commercialRevenue(startIso: string, endIso: string) {
  const { rows, renewals } = await loadPaid(startIso, endIso);
  const inside = (at: string) => at >= startIso && at < endIso;
  const month = totalsByOrigin(rows.filter((r) => inside(r.at)));
  return {
    revenueCents:
      month.commercialCents + renewals.reduce((t, i) => t + (inside(i.at) ? i.cents : 0), 0),
    sales: month.commercialCount,
  };
}
