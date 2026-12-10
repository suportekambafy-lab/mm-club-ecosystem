/**
 * O que conta como venda do Comercial (pedido do Victor, 10/12/2026).
 * Conta: venda de closer (link gerado no lead, ou pagamento que o super admin marcou como
 * do Comercial em "Ver vendas") e lead fechado à mão.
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

export type OriginTotals = Record<SaleOrigin, { count: number; cents: number }> & {
  commercialCents: number; commercialCount: number; outsideCents: number; outsideCount: number;
};

/** Soma vendas por origem e separa o que conta do que fica de fora. */
export function totalsByOrigin(rows: { origin: SaleOrigin; cents: number }[]): OriginTotals {
  const zero = () => ({ count: 0, cents: 0 });
  const out: OriginTotals = {
    closer: zero(), manual: zero(), direta: zero(), suporte: zero(), prestacao: zero(),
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
