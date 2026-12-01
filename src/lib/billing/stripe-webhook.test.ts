import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseStripeEvent, verifyStripeSignature } from "./stripe-webhook";

const secret = "whsec_test_only_not_a_credential";
const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
const now = 1_765_000_000;
const sign = (t: number, b = body, s = secret) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;

describe("Stripe webhook signature", () => {
  it("accepts a valid signature", async () => {
    expect(await verifyStripeSignature(body, sign(now), secret, now)).toBe(true);
  });
  it("accepts when one of several v1 signatures matches", async () => {
    expect(await verifyStripeSignature(body, `${sign(now)},v1=deadbeef`, secret, now)).toBe(true);
  });
  it("rejects a changed body, wrong secret, old timestamp or missing header", async () => {
    expect(await verifyStripeSignature(body + " ", sign(now), secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(now, body, "whsec_other"), secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(now - 3600), secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(await verifyStripeSignature(body, "t=abc,v1=", secret, now)).toBe(false);
  });
});

const session = (over: Record<string, unknown> = {}) => ({
  type: "checkout.session.completed",
  data: {
    object: {
      id: "cs_live_1",
      payment_link: "plink_1",
      mode: "payment",
      payment_status: "paid",
      amount_total: 99700,
      currency: "eur",
      payment_intent: "pi_1",
      payment_method_types: ["card", "klarna"],
      customer_details: { email: "Aluno@Exemplo.pt", name: "Aluno Teste", phone: "+351900000000" },
      ...over,
    },
  },
});

describe("Stripe webhook events", () => {
  it("records a paid payment-link sale keyed by the payment intent", () => {
    const a = parseStripeEvent(session());
    expect(a).toEqual({
      kind: "sale",
      sale: {
        ref: "spi_pi_1",
        sessionId: "cs_live_1",
        paymentLinkId: "plink_1",
        email: "aluno@exemplo.pt",
        name: "Aluno Teste",
        phone: "+351900000000",
        amountCents: 99700,
        currency: "EUR",
        method: null,
      },
    });
  });
  it("knows the method when the link only accepts Klarna", () => {
    const a = parseStripeEvent(session({ payment_method_types: ["klarna"] }));
    expect(a.kind === "sale" && a.sale.method).toBe("klarna");
  });
  it("records delayed payments when they succeed", () => {
    expect(parseStripeEvent({ ...session(), type: "checkout.session.async_payment_succeeded" }).kind).toBe("sale");
  });
  it("ignores checkouts not from a payment link, subscriptions and unpaid sessions", () => {
    expect(parseStripeEvent(session({ payment_link: null })).kind).toBe("ignore");
    expect(parseStripeEvent(session({ mode: "subscription" })).kind).toBe("ignore");
    expect(parseStripeEvent(session({ payment_status: "unpaid" })).kind).toBe("ignore");
    expect(parseStripeEvent(session({ amount_total: 0 })).kind).toBe("ignore");
    expect(parseStripeEvent({ type: "invoice.paid", data: { object: {} } }).kind).toBe("ignore");
  });
  it("reads the payment method from charge.succeeded", () => {
    const a = parseStripeEvent(
      { type: "charge.succeeded", data: { object: { payment_intent: "pi_1", created: now - 10, invoice: null, payment_method_details: { type: "klarna" } } } },
      now,
    );
    expect(a).toEqual({ kind: "charge", charge: { ref: "spi_pi_1", method: "klarna", ageSeconds: 10, isInvoice: false } });
  });
});
