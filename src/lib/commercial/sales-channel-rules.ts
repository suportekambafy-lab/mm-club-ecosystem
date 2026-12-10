/**
 * Canal e vendedor de cada venda.
 * - "direta": o cliente pagou um link MMpay genérico, sem passar por um closer.
 * - "closer": o cliente pagou um link gerado a partir do seu lead, ou o closer fechou o lead à mão
 *   (ex.: transferência). Um lead fechado por um pagamento conta só pelo pagamento.
 * - "suporte": o cliente pagou um link enviado no chat de suporte, por um atendente
 *   (seller_id) ou pela IA (seller_id nulo).
 * Ao somar por canal aceita-se ainda "recuperacao": venda direta de um checkout recuperado
 * (ver commercial-scope-rules), creditada a quem falou com o cliente.
 */
export type SaleChannel = "direta" | "closer" | "suporte";

export const LEAD_REF_PATTERN = /^[A-Za-z0-9]{10}$/;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Referência aleatória e difícil de adivinhar para juntar ao link MMpay (?ref=...). */
export function generateLeadRef(
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const bytes = random(10);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export function leadPaymentUrl(origin: string, code: string, ref: string): string {
  return `${origin.replace(/\/$/, "")}/pagar/${code}?ref=${ref}`;
}

export type ChannelPayment = {
  amount_cents: number;
  sale_channel: string | null;
  seller_id: string | null;
};
export type ManualLeadSale = { sale_amount_cents: number | null; sale_closed_by: string | null };

export type ChannelTotals = { count: number; cents: number };
export type SellerTotals = ChannelTotals & { id: string | null };
export type SalesByChannel = {
  direct: ChannelTotals;
  closer: ChannelTotals & { viaLink: ChannelTotals; manual: ChannelTotals };
  sellers: SellerTotals[];
  /** Checkouts recuperados: venda direta de um cliente com quem a equipa falou antes de pagar. */
  recovery: ChannelTotals;
  /** Vendas por links enviados no chat de suporte; `ai` = enviados pela IA. */
  support: ChannelTotals & { ai: ChannelTotals; agents: SellerTotals[] };
};

const add = (t: ChannelTotals, cents: number) => {
  t.count += 1;
  t.cents += cents;
};

/**
 * Soma vendas por canal. `manual` só deve ter leads fechados SEM pagamento ligado
 * (sale_payment_id nulo), para nenhuma venda contar duas vezes.
 */
export function summarizeByChannel(
  payments: ChannelPayment[],
  manual: ManualLeadSale[],
): SalesByChannel {
  const out: SalesByChannel = {
    direct: { count: 0, cents: 0 },
    closer: { count: 0, cents: 0, viaLink: { count: 0, cents: 0 }, manual: { count: 0, cents: 0 } },
    sellers: [],
    recovery: { count: 0, cents: 0 },
    support: { count: 0, cents: 0, ai: { count: 0, cents: 0 }, agents: [] },
  };
  const agents = new Map<string, SellerTotals>();
  const sellers = new Map<string | null, SellerTotals>();
  const credit = (id: string | null, cents: number) => {
    const s = sellers.get(id) ?? { id, count: 0, cents: 0 };
    add(s, cents);
    sellers.set(id, s);
  };
  for (const p of payments) {
    if (p.sale_channel === "suporte") {
      add(out.support, p.amount_cents);
      if (!p.seller_id) add(out.support.ai, p.amount_cents);
      else {
        const a = agents.get(p.seller_id) ?? { id: p.seller_id, count: 0, cents: 0 };
        add(a, p.amount_cents);
        agents.set(p.seller_id, a);
      }
    } else if (p.sale_channel === "closer") {
      add(out.closer, p.amount_cents);
      add(out.closer.viaLink, p.amount_cents);
      credit(p.seller_id, p.amount_cents);
    } else if (p.sale_channel === "recuperacao") {
      add(out.recovery, p.amount_cents);
      credit(p.seller_id, p.amount_cents);
    } else add(out.direct, p.amount_cents);
  }
  for (const l of manual) {
    const cents = l.sale_amount_cents ?? 0;
    add(out.closer, cents);
    add(out.closer.manual, cents);
    credit(l.sale_closed_by, cents);
  }
  out.sellers = [...sellers.values()].sort((a, b) => b.cents - a.cents);
  out.support.agents = [...agents.values()].sort((a, b) => b.cents - a.cents);
  return out;
}
