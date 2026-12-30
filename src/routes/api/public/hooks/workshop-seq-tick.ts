/**
 * Vercel Cron (de 5 em 5 minutos): sequência automática de emails do Workshop Marca Milionária.
 * Auth: CRON_SECRET (a Vercel envia-o sozinha). Ver src/lib/workshop/seq-tick.server.ts.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/workshop-seq-tick")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { verifyCronRequest } = await import("@/lib/cron-auth.server");
        const denied = verifyCronRequest(request);
        if (denied) return denied;
        const { runWorkshopSeqTick } = await import("@/lib/workshop/seq-tick.server");
        return Response.json(await runWorkshopSeqTick());
      },
    },
  },
});
