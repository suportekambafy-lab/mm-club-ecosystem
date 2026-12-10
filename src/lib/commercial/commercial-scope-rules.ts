/**
 * O que conta como venda do Comercial (pedido do Victor, 10/12/2026).
 * Conta: venda de closer (link gerado no lead), lead fechado à mão e checkout recuperado
 * (alguém da equipa falou com o cliente em "Recuperar checkouts" antes de ele pagar).
 * Não conta: venda direta (link MMpay genérico, ex.: lives), venda do chat de suporte
 * e prestações seguintes de assinaturas.
 */
export type SaleOrigin = "closer" | "manual" | "recuperacao" | "direta" | "suporte" | "prestacao";

export const ORIGIN_LABEL: Record<SaleOrigin, string> = {
  closer: "Closer",
  manual: "Fecho à mão",
  recuperacao: "Recuperação",
  direta: "Direta",
  suporte: "Suporte",
  prestacao: "Prestação",
};

export function isCommercial(origin: SaleOrigin): boolean {
  return origin === "closer" || origin === "manual" || origin === "recuperacao";
}

/** Um contacto de recuperação só vale para um pagamento feito até 30 dias depois. */
export const RECOVERY_WINDOW_MS = 30 * 86_400_000;

export type RecoveryContact = { outcome: string; contacted_at: string; contacted_by: string | null };

export const normalizeEmail = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

/** O contacto que recuperou este pagamento, se houve: falou-se com o cliente antes de ele pagar. */
export function recoveryFor(
  payment: { email: string | null; paid_at: string },
  contacts: Map<string, RecoveryContact>,
): RecoveryContact | null {
  const c = contacts.get(normalizeEmail(payment.email));
  if (!c || c.outcome === "nao_atendeu") return null;
  const gap = Date.parse(payment.paid_at) - Date.parse(c.contacted_at);
  return gap >= 0 && gap <= RECOVERY_WINDOW_MS ? c : null;
}

/** Origem de um pagamento MMpay pago. O canal gravado manda; a recuperação só se aplica a vendas diretas. */
export function paymentOrigin(
  payment: { sale_channel: string | null; email: string | null; paid_at: string },
  contacts: Map<string, RecoveryContact>,
): SaleOrigin {
  if (payment.sale_channel === "closer") return "closer";
  if (payment.sale_channel === "suporte") return "suporte";
  return recoveryFor(payment, contacts) ? "recuperacao" : "direta";
}

export type OriginTotals = Record<SaleOrigin, { count: number; cents: number }> & {
  commercialCents: number; commercialCount: number; outsideCents: number; outsideCount: number;
};

/** Soma vendas por origem e separa o que conta do que fica de fora. */
export function totalsByOrigin(rows: { origin: SaleOrigin; cents: number }[]): OriginTotals {
  const zero = () => ({ count: 0, cents: 0 });
  const out: OriginTotals = {
    closer: zero(), manual: zero(), recuperacao: zero(), direta: zero(), suporte: zero(), prestacao: zero(),
    commercialCents: 0, commercialCount: 0, outsideCents: 0, outsideCount: 0,
  };
  for (const r of rows) {
    out[r.origin].count += 1;
    out[r.origin].cents += r.cents;
    if (isCommercial(r.origin)) { out.commercialCents += r.cents; out.commercialCount += 1; }
    else { out.outsideCents += r.cents; out.outsideCount += 1; }
  }
  return out;
}
