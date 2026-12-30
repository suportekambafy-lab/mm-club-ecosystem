/**
 * Comissão das prestações (pedido do Victor, 11/12/2026): cada prestação paga depois da primeira
 * dá comissão ao closer e ao SDR da venda, no mês em que a prestação foi paga.
 * - A primeira prestação não entra aqui: a comissão dela fica gravada no lead quando é fechado.
 * - Só regras em percentagem: uma comissão fixa "por venda" é paga uma vez, no fecho.
 * - Quando o closer e o SDR são a mesma pessoa, conta só como closer.
 * - Calcula-se com a taxa que a pessoa tinha no dia da venda, e não no dia em que a prestação foi paga: uma venda
 *   feita a 10% continua a 10% até à última prestação (Victor, 22/12/2026; ver commission-terms).
 */
import { commissionFor, type CommissionRule } from "./commission-rules";

export type InstallmentCharge = {
  id: string;
  subscriptionId: string;
  /** Dia em que a prestação foi paga. */
  at: string;
  /** Dia da venda que deu origem às prestações: é o que decide a taxa. null = não se sabe, usa o dia do pagamento. */
  soldAt: string | null;
  /** Paga num mês posterior ao mês em que a venda conta: soma no faturamento bruto (isLaterMonthInstallment). */
  laterMonth?: boolean;
  cents: number;
  cycle: number;
  buyer: string | null;
  product: string | null;
  closerId: string | null;
  sdrId: string | null;
};

export type InstallmentCommission = {
  chargeId: string;
  subscriptionId: string;
  at: string;
  /** Dia que decide a taxa: o da venda, ou o do pagamento quando não se sabe o da venda. */
  rateAt: string;
  cycle: number;
  chargeCents: number;
  buyer: string | null;
  product: string | null;
  personId: string;
  role: "closer" | "sdr";
  /** null = a pessoa ainda não tem comissão definida. */
  cents: number | null;
  currency: string | null;
};

/** Regras por pessoa, ou uma função que dá a regra dessa pessoa num dia. */
export type RuleSource = Record<string, CommissionRule> | ((personId: string, at: string) => CommissionRule | null);
const ruleFrom = (rules: RuleSource, personId: string, at: string) => (typeof rules === "function" ? rules(personId, at) : rules[personId] ?? null);

export function installmentCommissions(charges: InstallmentCharge[], rules: RuleSource, eurBrlRate: number): InstallmentCommission[] {
  const out: InstallmentCommission[] = [];
  for (const c of charges) {
    if (c.cycle <= 1) continue;
    const rateAt = c.soldAt ?? c.at;
    const people: [string | null, "closer" | "sdr"][] = [[c.closerId, "closer"], [c.sdrId && c.sdrId !== c.closerId ? c.sdrId : null, "sdr"]];
    for (const [personId, role] of people) {
      if (!personId) continue;
      const rule = ruleFrom(rules, personId, rateAt);
      if (rule?.kind === "fixed") continue;
      out.push({
        chargeId: c.id, subscriptionId: c.subscriptionId, at: c.at, rateAt, cycle: c.cycle, chargeCents: c.cents, buyer: c.buyer, product: c.product, personId, role,
        cents: rule ? commissionFor(rule, c.cents, eurBrlRate) : null,
        currency: rule ? rule.currency : null,
      });
    }
  }
  return out;
}

type LeadRef = { status: string; sale_closed_by: string | null; call_scheduled_by: string | null };
/**
 * De quem é uma assinatura: closer e SDR da venda que lhe deu origem.
 * - `closedLead`: lead fechado ligado ao primeiro pagamento; `payment`: o primeiro pagamento MMpay;
 *   `emailLead`: lead com o mesmo email (para vendas marcadas no pagamento e assinaturas adicionadas à mão).
 * Só conta para o Comercial quando há lead fechado, quando o pagamento foi marcado como do Comercial,
 * ou quando é uma assinatura adicionada à mão de um cliente com lead fechado.
 */
export function subscriptionOwners(input: { payment: { sale_channel: string | null; seller_id: string | null } | null; closedLead: LeadRef | null; emailLead: LeadRef | null }): { commercial: boolean; closerId: string | null; sdrId: string | null } {
  const { payment, closedLead, emailLead } = input;
  const manualClosed = !payment && emailLead?.status === "fechou" ? emailLead : null;
  const commercial = Boolean(closedLead) || payment?.sale_channel === "closer" || Boolean(manualClosed);
  if (!commercial) return { commercial: false, closerId: null, sdrId: null };
  return {
    commercial: true,
    closerId: closedLead?.sale_closed_by ?? payment?.seller_id ?? manualClosed?.sale_closed_by ?? null,
    sdrId: (closedLead ?? emailLead)?.call_scheduled_by ?? null,
  };
}

/**
 * Comissão das vendas do Comercial que ficam só no pagamento MMpay, sem lead fechado no Kanban (é o caso da
 * recuperação de vendas do suporte: Victor, 16/12/2026). Não há lead onde a comissão fique gravada, por isso
 * calcula-se na leitura: a regra atual de quem vendeu (e do SDR, se houver e for outra pessoa) sobre o que
 * entrou na venda. As prestações seguintes continuam em installmentCommissions.
 */
export type PaymentSale = { id: string; kind: string; at: string; commercial: boolean; byLead: boolean; firstCents: number; sellerId: string | null; sdrId: string | null };
export function paymentSaleCommissions(sales: PaymentSale[], rules: RuleSource, eurBrlRate: number): { saleId: string; at: string; personId: string; role: "closer" | "sdr"; cents: number; currency: string }[] {
  const out: { saleId: string; at: string; personId: string; role: "closer" | "sdr"; cents: number; currency: string }[] = [];
  for (const s of sales) {
    if (s.kind !== "mmpay" || !s.commercial || s.byLead) continue;
    const people: [string | null, "closer" | "sdr"][] = [[s.sellerId, "closer"], [s.sdrId && s.sdrId !== s.sellerId ? s.sdrId : null, "sdr"]];
    for (const [personId, role] of people) {
      const rule = personId ? ruleFrom(rules, personId, s.at) : null;
      if (!personId || !rule) continue;
      out.push({ saleId: s.id, at: s.at, personId, role, cents: commissionFor(rule, s.firstCents, eurBrlRate), currency: rule.currency });
    }
  }
  return out;
}
