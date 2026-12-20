/**
 * Vercel Cron (a cada minuto): disparos de WhatsApp do Workshop Marca Milionária.
 * Auth: CRON_SECRET (a Vercel envia-o sozinha). Só envia com WHATSAPP_DISPATCH_ENABLED=1.
 * Ver src/lib/workshop/whatsapp.server.ts.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/whatsapp-dispatch")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { verifyCronRequest } = await import("@/lib/cron-auth.server");
        const denied = verifyCronRequest(request);
        if (denied) return denied;
        const { runWhatsappDispatch } = await import("@/lib/workshop/whatsapp.server");
        return Response.json(await runWhatsappDispatch());
      },
    },
  },
});
