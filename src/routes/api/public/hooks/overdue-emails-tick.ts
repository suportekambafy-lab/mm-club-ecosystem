/**
 * overdue-emails-tick — emails de prestação MMpay em atraso (Vercel Cron, de hora a hora; só envia das 9h às 20h de Lisboa).
 * Não cobra nada. Auth: CRON_SECRET. GET ?dry=1 → só diz o que enviaria.
 */
import { createFileRoute } from "@tanstack/react-router";

async function run(request: Request): Promise<Response> {
  const { verifyCronRequest } = await import("@/lib/cron-auth.server");
  const denied = verifyCronRequest(request);
  if (denied) return denied;
  try {
    const { sendOverdueEmails } = await import("@/lib/billing/mmpay-overdue-emails.server");
    const result = await sendOverdueEmails({ dry: new URL(request.url).searchParams.get("dry") === "1" });
    console.log("[overdue-emails-tick]", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("[overdue-emails-tick] failed", e);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/hooks/overdue-emails-tick")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
