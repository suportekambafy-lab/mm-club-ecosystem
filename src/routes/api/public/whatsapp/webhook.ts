/**
 * Webhook da Meta (WhatsApp Cloud API) para os disparos do workshop.
 *   GET  → verificação do endereço (hub.verify_token = WHATSAPP_VERIFY_TOKEN).
 *   POST → respostas dos leads (abrem a janela de 24 h) e estados das mensagens. Assinado com WHATSAPP_APP_SECRET.
 * Endereço a pôr na Meta: https://mmclub.pt/api/public/whatsapp/webhook (campo "messages").
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
        if (expected && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === expected) {
          return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
        }
        return new Response("forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const raw = (await request.text()).slice(0, 2_000_000);
        const { verifyMetaSignature, handleWhatsappWebhook } = await import("@/lib/workshop/whatsapp.server");
        if (!(await verifyMetaSignature(raw, request.headers.get("x-hub-signature-256")))) {
          return Response.json({ error: "invalid_signature" }, { status: 401 });
        }
        let body: unknown = {};
        try { body = JSON.parse(raw); } catch { return Response.json({ ok: true, ignored: true }); }
        try {
          return Response.json(await handleWhatsappWebhook(body));
        } catch (err) {
          // Responder 200 na mesma: a Meta repete avisos com erro e o estado não é crítico.
          console.error("[whatsapp] webhook", (err as Error).message?.slice(0, 200));
          return Response.json({ ok: false });
        }
      },
    },
  },
});
