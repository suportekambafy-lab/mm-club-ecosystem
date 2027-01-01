/**
 * O que conta como venda do Comercial (pedido do Victor, 10/12/2026).
 * Conta: lead fechado no CRM (com o pagamento MMpay do cliente ligado, ou fechado à mão) e
 * pagamento de closer sem lead fechado (link gerado no lead, ou marcado pelo super admin em "Ver vendas").
 * O faturamento bruto é o valor contratado; o líquido é o que já entrou.
 * Não conta: venda direta (link MMpay genérico, ex.: lives), venda do chat de suporte
 * e prestações seguintes de assinaturas.
 * Nada entra sozinho por ter havido um contacto de recuperação: esse contacto só aparece
 * como pista na lista, e é o super admin que decide.
 */
export type SaleOrigin = "closer" | "manual" | "direta" | "suporte" | "prestacao";

export const ORIGIN_LABEL: Record<SaleOrigin, string> = {
  closer: "Comercial",
  manual: "Fecho à mão",
  direta: "Direta",
  suporte: "Suporte",
  prestacao: "Prestação",
};

export function isCommercial(origin: SaleOrigin): boolean {
  return origin === "closer" || origin === "manual";
}

/** Origem de um pagamento MMpay pago: manda o canal gravado no pagamento. */
export function paymentOrigin(payment: { sale_channel: string | null }): SaleOrigin {
  if (payment.sale_channel === "closer") return "closer";
  if (payment.sale_channel === "suporte") return "suporte";
  return "direta";
}

/**
 * Transação do Comercial ou do Webinar (filtro pedido pelo Victor, 22/12/2026). Paga: a mesma regra do faturamento
 * (canal closer, ou pagamento ligado a um lead fechado). Por pagar: também conta o link aberto a partir de um lead.
 */
export function isCommercialPayment(p: { status: string; sale_channel: string | null; lead_id: string | null }, closedLead: boolean): boolean {
  if (closedLead || paymentOrigin(p) === "closer") return true;
  return p.status !== "paid" && Boolean(p.lead_id);
}

/**
 * Dia em que conta uma venda já paga cujo lead foi fechado no CRM (decisões do Victor, 10/12/2026):
 * - conta no dia do pagamento;
 * - mas, se o lead só foi fechado num mês posterior ao do pagamento, conta na data do fecho,
 *   porque é nesse mês que a venda entra na operação e a comissão é paga
 *   (ex.: paga a 30/11 e fechada em dezembro conta em dezembro).
 * Reconfirmado pelo Victor a 10/12 às 20:18, depois de outra conversa ter mudado para "sempre no dia do
 * pagamento": a venda paga no fim de novembro cuja comissão não foi recebida nesse mês é a primeira venda
 * de dezembro. Não voltar a contar só pela data do pagamento: tira vendas do mês em que ele as conta.
 */
export function saleCountsAt(paidAt: string, leadClosedAt: string | null | undefined, timeZone = "Europe/Lisbon"): string {
  if (!leadClosedAt) return paidAt;
  const month = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone }).slice(0, 7);
  return month(leadClosedAt) > month(paidAt) ? leadClosedAt : paidAt;
}

/** Um contacto de recuperação só serve de pista para um pagamento feito até 30 dias depois. */
export const RECOVERY_WINDOW_MS = 30 * 86_400_000;

export type RecoveryContact = { outcome: string; contacted_at: string; contacted_by: string | null };

export const normalizeEmail = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

/** O contacto de recuperação feito antes deste pagamento, se houve. É só uma pista; não muda a origem. */
export function recoveryFor(
  payment: { email: string | null; paid_at: string },
  contacts: Map<string, RecoveryContact>,
): RecoveryContact | null {
  const c = contacts.get(normalizeEmail(payment.email));
  if (!c || c.outcome === "nao_atendeu") return null;
  const gap = Date.parse(payment.paid_at) - Date.parse(c.contacted_at);
  return gap >= 0 && gap <= RECOVERY_WINDOW_MS ? c : null;
}

/**
 * Valor contratado de uma venda que ativou um plano parcelado/recorrente: o total do plano,
 * a soma das prestações ou prestação × número de prestações. Sem fim definido, vale o que foi pago.
 */
export function contractCents(plan: {
  paidCents: number;
  amount_cents?: number | null;
  total_amount_cents?: number | null;
  total_cycles?: number | null;
  installment_schedule_cents?: number[] | null;
}): number {
  if (plan.total_amount_cents && plan.total_amount_cents > 0) return plan.total_amount_cents;
  if (plan.installment_schedule_cents?.length) return plan.installment_schedule_cents.reduce((t, c) => t + c, 0);
  if (plan.total_cycles && plan.total_cycles > 0) return (plan.amount_cents ?? plan.paidCents) * plan.total_cycles;
  return plan.paidCents;
}

export type OriginTotals = Record<SaleOrigin, { count: number; cents: number }> & {
  /** Faturamento bruto do Comercial: valor contratado das vendas que contam. */
  commercialCents: number;
  /** O que já entrou dessas vendas. */
  cashCents: number;
  commercialCount: number; outsideCents: number; outsideCount: number;
};

/**
 * Soma vendas por origem e separa o que conta do que fica de fora.
 * Soma-se o valor total de cada venda (`grossCents`), no Comercial e fora dele. As prestações não contam como vendas.
 */
export function totalsByOrigin(rows: { origin: SaleOrigin; cents: number; grossCents?: number }[]): OriginTotals {
  const zero = () => ({ count: 0, cents: 0 });
  const out: OriginTotals = {
    closer: zero(), manual: zero(), direta: zero(), suporte: zero(), prestacao: zero(),
    commercialCents: 0, cashCents: 0, commercialCount: 0, outsideCents: 0, outsideCount: 0,
  };
  for (const r of rows) {
    const commercial = isCommercial(r.origin);
    const value = r.grossCents ?? r.cents;
    out[r.origin].count += 1;
    out[r.origin].cents += value;
    if (commercial) { out.commercialCents += value; out.cashCents += r.cents; out.commercialCount += 1; }
    else { out.outsideCents += value; if (r.origin !== "prestacao") out.outsideCount += 1; }
  }
  return out;
}

/**
 * O plano tem um total conhecido à partida (ex.: 997 € em 3 vezes)? Regra do Victor, 01/01/2027, no Comercial e no
 * Webinar: o valor total conta no faturamento bruto do mês da venda, e cada prestação seguinte soma só no líquido
 * do mês em que é paga, nunca outra vez no bruto (substitui a regra de 24/12/2026).
 * Só uma assinatura sem fim definido soma cada cobrança também no bruto: o valor dela não está em mais lado nenhum.
 */
export function hasFixedTotal(plan: Pick<Parameters<typeof contractCents>[0], "total_amount_cents" | "total_cycles" | "installment_schedule_cents"> | null | undefined): boolean {
  return Boolean((plan?.total_amount_cents ?? 0) > 0 || plan?.installment_schedule_cents?.length || (plan?.total_cycles ?? 0) > 0);
}

/**
 * Faturamento pelo mês pago (pedido do Victor, 16/12/2026): numa venda parcelada ou por assinatura só se
 * recebe a prestação, por isso o faturamento da meta conta o dinheiro no mês em que entrou.
 * - Cada venda do Comercial conta, na data em que conta (saleCountsAt), o que entrou no momento da venda:
 *   o valor todo se foi à vista, ou a primeira prestação se foi parcelada.
 * - Cada prestação seguinte conta no dia em que foi paga, mesmo que a venda seja de um mês anterior.
 * Ex.: 900 € em 3 × 300 €: 300 € no mês da venda, 300 € no mês em que entra a 2.ª e 300 € no da 3.ª.
 * O valor contratado (900 €) continua a ser o "faturamento bruto".
 */
export type PaidEntry = { at: string; cents: number; installment: boolean };

export function paidEntries(
  sales: { at: string; origin: SaleOrigin; cents: number; firstCents?: number }[],
  installments: { at: string; cents: number }[],
): PaidEntry[] {
  return [
    ...sales.filter(s => isCommercial(s.origin)).map(s => ({ at: s.at, cents: s.firstCents ?? s.cents, installment: false })),
    ...installments.map(i => ({ at: i.at, cents: i.cents, installment: true })),
  ];
}

/** O que entrou num intervalo [início, fim): total, quanto veio de prestações e quantas foram. */
export function paidTotals(entries: PaidEntry[], fromIso: string, toIso: string): { paidCents: number; installmentsCents: number; installments: number } {
  const out = { paidCents: 0, installmentsCents: 0, installments: 0 };
  for (const e of entries) {
    if (e.at < fromIso || e.at >= toIso) continue;
    out.paidCents += e.cents;
    if (e.installment) { out.installmentsCents += e.cents; out.installments += 1; }
  }
  return out;
}
