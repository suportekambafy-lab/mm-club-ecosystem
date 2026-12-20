/**
 * Vercel Cron (a cada minuto): disparos de SMS do Workshop Marca Milionária.
 * Auth: CRON_SECRET (a Vercel envia-o sozinha). Só envia com SMS_DISPATCH_ENABLED=1.
 * Ver src/lib/workshop/sms.server.ts.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/sms-dispatch")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { verifyCronRequest } = await import("@/lib/cron-auth.server");
        const denied = verifyCronRequest(request);
        if (denied) return denied;
        const { runSmsDispatch } = await import("@/lib/workshop/sms.server");
        return Response.json(await runSmsDispatch());
      },
    },
  },
});
