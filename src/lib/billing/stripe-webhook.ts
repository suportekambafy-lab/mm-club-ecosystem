/**
 * Webhook do Stripe para links de pagamento criados diretamente no Stripe
 * (ex.: Klarna pelo Stripe). Só recebe avisos: não chama a API do Stripe.
 * A autenticidade vem da assinatura Stripe-Signature (HMAC SHA-256 com o
 * segredo do endpoint, STRIPE_WEBHOOK_SECRET).
 */

const TOLERANCE_SECONDS = 5 * 60;

function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Confirma a assinatura Stripe-Signature (t=...,v1=...) sobre o corpo exato recebido. */
export async function verifyStripeSignature(
  body: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header || !secret) return false;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((s) => s?.trim());
    if (k === "t" && v && /^\d+$/.test(v)) timestamp = Number(v);
    else if (k === "v1" && v) signatures.push(v.toLowerCase());
  }
  if (timestamp === null || !signatures.length) return false;
  if (Math.abs(nowSeconds - timestamp) > TOLERANCE_SECONDS) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`)));
  return signatures.some((s) => safeEqual(s, expected));
}

export type StripeLinkSale = {
  /** Referência única guardada em mmpay_payments.stripe_session_id. */
  ref: string;
  sessionId: string;
  paymentLinkId: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  amountCents: number;
  currency: string;
  /** "klarna" quando o link só aceita Klarna; senão desconhecido até chegar o charge. */
  method: string | null;
};

export type StripeChargeMethod = { ref: string; method: string; ageSeconds: number; isInvoice: boolean };

export type StripeWebhookAction =
  | { kind: "sale"; sale: StripeLinkSale }
  | { kind: "charge"; charge: StripeChargeMethod }
  | { kind: "ignore"; reason: string };

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Referência estável de uma venda Stripe: pelo pagamento (pi_) quando existe, senão pela sessão. */
export function stripeSaleRef(paymentIntentId: string | null, sessionId: string): string {
  return paymentIntentId ? `spi_${paymentIntentId}` : `scs_${sessionId}`;
}

/** Decide o que fazer com um evento Stripe já autenticado. */
export function parseStripeEvent(evt: any, nowSeconds = Math.floor(Date.now() / 1000)): StripeWebhookAction {
  const type = str(evt?.type);
  const obj = evt?.data?.object;
  if (!type || !obj) return { kind: "ignore", reason: "sem dados" };

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const paymentLinkId = str(obj.payment_link);
    // Só vendas feitas por links de pagamento do Stripe. Assinaturas e
    // checkouts criados por outros sistemas (ex.: o site antigo) ficam de fora.
    if (!paymentLinkId) return { kind: "ignore", reason: "não veio de um link de pagamento" };
    if (obj.mode !== "payment") return { kind: "ignore", reason: "não é um pagamento único" };
    if (obj.payment_status !== "paid") return { kind: "ignore", reason: "ainda não pago" };
    const sessionId = str(obj.id);
    const amount = Number(obj.amount_total);
    if (!sessionId || !Number.isInteger(amount) || amount <= 0) return { kind: "ignore", reason: "sem valor" };
    const pi = typeof obj.payment_intent === "string" ? obj.payment_intent : str(obj.payment_intent?.id);
    const details = obj.customer_details ?? {};
    const types: unknown = obj.payment_method_types;
    const onlyType = Array.isArray(types) && types.length === 1 ? str(types[0]) : null;
    return {
      kind: "sale",
      sale: {
        ref: stripeSaleRef(pi, sessionId),
        sessionId,
        paymentLinkId,
        email: str(details.email)?.toLowerCase() ?? str(obj.customer_email)?.toLowerCase() ?? null,
        name: str(details.name),
        phone: str(details.phone),
        amountCents: amount,
        currency: (str(obj.currency) ?? "eur").toUpperCase(),
        method: onlyType,
      },
    };
  }

  if (type === "charge.succeeded") {
    const pi = str(obj.payment_intent);
    const method = str(obj.payment_method_details?.type);
    if (!pi || !method) return { kind: "ignore", reason: "charge sem pagamento" };
    const created = Number(obj.created);
    return {
      kind: "charge",
      charge: {
        ref: `spi_${pi}`,
        method,
        ageSeconds: Number.isFinite(created) ? Math.max(0, nowSeconds - created) : Number.MAX_SAFE_INTEGER,
        isInvoice: !!obj.invoice,
      },
    };
  }

  return { kind: "ignore", reason: `evento ${type}` };
}
