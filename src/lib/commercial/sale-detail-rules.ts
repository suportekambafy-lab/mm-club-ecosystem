/** Detalhe de cada venda no PDF individual do Financeiro (pedido do Victor, 22/12/2026) — regras puras. */
import { contractCents } from "./commercial-scope-rules";
import { methodLabel } from "./sales-view-rules";

export type SalePayment = { cycle: number; at: string | null; cents: number };
export type SaleDetail = {
  product: string | null;
  /** Pagamento único, assinatura com um número certo de prestações, ou assinatura sem fim definido. */
  kind: "unico" | "prestacoes" | "assinatura";
  method: string | null;
  /** Valor total da venda (null quando a assinatura não tem fim definido). */
  contractCents: number | null;
  /** O que o cliente já pagou até hoje (null quando não se sabe o primeiro pagamento). */
  receivedCents: number | null;
  cycles: number | null;
  /** Qual dos pagamentos deu esta comissão. */
  cycle: number;
  payments: SalePayment[];
  nextAt: string | null;
  status: string | null;
};
export type SaleSubscription = {
  amount_cents: number;
  total_amount_cents: number | null;
  total_cycles: number | null;
  installment_schedule_cents: number[] | null;
  next_charge_at: string | null;
  status: string;
  product_title: string | null;
};

export type SaleRef = { type: "lead" | "payment" | "charge"; id: string };
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const KEY = new RegExp(`^(?:total-)?(lead|sale|mmpay|charge)-(${UUID})-`);
/** De que lead, pagamento ou prestação vem uma linha de comissão (pela chave que ela tem no Financeiro). */
export function saleRefOf(key: string): SaleRef | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const type = m[1] === "lead" || m[1] === "charge" ? m[1] : "payment";
  return { type, id: m[2] };
}

export function saleDetail(input: {
  first: { at: string | null; cents: number } | null;
  product: string | null;
  method: string | null;
  sub: SaleSubscription | null;
  /** Prestações pagas, da segunda em diante. */
  later: SalePayment[];
  cycle: number;
}): SaleDetail {
  const { first, sub } = input;
  const payments = [
    ...(first ? [{ cycle: 1, ...first }] : []),
    ...[...input.later].sort((a, b) => a.cycle - b.cycle),
  ];
  const endless = Boolean(
    sub && !sub.total_cycles && !sub.total_amount_cents && !sub.installment_schedule_cents?.length,
  );
  return {
    product: input.product ?? sub?.product_title ?? null,
    kind: !sub ? "unico" : endless ? "assinatura" : "prestacoes",
    method: methodLabel(input.method) || null,
    contractCents: endless
      ? null
      : sub
        ? contractCents({ paidCents: first?.cents ?? sub.amount_cents, ...sub })
        : (first?.cents ?? null),
    receivedCents: first ? payments.reduce((t, p) => t + p.cents, 0) : null,
    cycles: sub ? (sub.total_cycles ?? sub.installment_schedule_cents?.length ?? null) : null,
    cycle: input.cycle,
    payments,
    nextAt: sub && ["active", "past_due"].includes(sub.status) ? sub.next_charge_at : null,
    status: sub?.status ?? null,
  };
}

export function kindLabel(s: Pick<SaleDetail, "kind" | "cycles">): string {
  if (s.kind === "unico") return "Pagamento único";
  if (s.kind === "assinatura") return "Assinatura sem fim definido";
  return s.cycles ? `Assinatura em ${s.cycles} prestações` : "Assinatura em prestações";
}
const STATUS: Record<string, string> = {
  pending: "Por ativar",
  active: "Em dia",
  past_due: "Em atraso",
  cancelled: "Cancelada",
  completed: "Tudo pago",
};
export function saleStatusLabel(s: Pick<SaleDetail, "kind" | "status">): string {
  return s.kind === "unico" ? "Pago" : (STATUS[s.status ?? ""] ?? "–");
}
