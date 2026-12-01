/**
 * Webhook do Stripe (só avisos, sem API): marca como pagas as vendas feitas por
 * links de pagamento criados diretamente no Stripe (ex.: Klarna pelo Stripe).
 * Cada pedido é autenticado pela assinatura Stripe-Signature (STRIPE_WEBHOOK_SECRET).
 */
import { createFileRoute } from "@tanstack/react-router";

/** Durante quanto tempo pedimos ao Stripe para repetir um aviso Klarna que chegou antes da venda. */
const CHARGE_RETRY_WINDOW_SECONDS = 2 * 60 * 60;

export const Route = createFileRoute("/api/public/payments/stripe-webhook")({
  server: {
    handlers: {
      GET: async () => new Response("ok", { status: 200 }),
      POST: async ({ request }) => {
        const body = await request.text();
        const secret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret) {
          console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET em falta");
          return new Response("not configured", { status: 503 });
        }
        const { verifyStripeSignature, parseStripeEvent } = await import("@/lib/billing/stripe-webhook");
        if (!(await verifyStripeSignature(body, request.headers.get("stripe-signature"), secret))) {
          return new Response("invalid signature", { status: 400 });
        }
        let evt: unknown;
        try {
          evt = JSON.parse(body);
        } catch {
          return new Response("bad request", { status: 400 });
        }
        const action = parseStripeEvent(evt);
        try {
          if (action.kind === "sale") {
            const { recordStripeLinkSale } = await import("@/lib/billing/mmpay.server");
            const r = await recordStripeLinkSale(action.sale);
            console.log(`[stripe webhook] venda ${r.created ? "registada" : "já existia"} ${action.sale.ref}`);
          } else if (action.kind === "charge") {
            const { setStripeSaleMethod } = await import("@/lib/billing/mmpay.server");
            const { found } = await setStripeSaleMethod(action.charge.ref, action.charge.method);
            // O Stripe costuma mandar o charge antes do fim do checkout: numa venda Klarna
            // pedimos para repetir o aviso, para o método ficar guardado como Klarna.
            if (
              !found &&
              action.charge.method === "klarna" &&
              !action.charge.isInvoice &&
              action.charge.ageSeconds < CHARGE_RETRY_WINDOW_SECONDS
            ) {
              return new Response("sale not recorded yet", { status: 409 });
            }
          }
          return Response.json({ received: true });
        } catch (err) {
          console.error("[stripe webhook]", err instanceof Error ? err.message : err);
          // 500 → o Stripe volta a tentar; o registo é idempotente.
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
