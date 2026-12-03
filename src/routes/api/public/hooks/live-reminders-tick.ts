/**
 * live-reminders-tick — envia sozinho os avisos "Amanhã temos live" e
 * "Hoje temos live" das lives agendadas (Vercel Cron, de hora a hora).
 * - "Amanhã": no dia anterior à live, entre as 10:00 e as 21:00 de Lisboa.
 * - "Hoje": no dia da live, a partir das 10:00 de Lisboa (ou 3 h antes, se a
 *   live for mais cedo), até a live começar.
 * Lives agendadas há menos de 6 h são saltadas (já tiveram o aviso "Agendada").
 * Cada pessoa recebe cada aviso uma só vez (email_log). Lives de teste nunca.
 *
 * Auth: CRON_SECRET (Authorization: Bearer ou x-cron-secret).
 * GET ?dry=1 → só diz o que enviaria, sem enviar.
 */
import { createFileRoute } from "@tanstack/react-router";

function lisbonHour(d: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", hourCycle: "h23" }).format(d),
  );
}

async function run(request: Request): Promise<Response> {
  const { verifyCronRequest } = await import("@/lib/cron-auth.server");
  const denied = verifyCronRequest(request);
  if (denied) return denied;
  const dry = new URL(request.url).searchParams.get("dry") === "1";
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { liveNoticeBlockedReason } = await import("@/lib/live-notice-window");
    const { sendLiveAnnouncement } = await import("@/lib/live-announce.server");
    const now = new Date();
    const { data: lives, error } = await supabaseAdmin
      .from("lives")
      .select("id,title,starts_at,status,is_test,created_at")
      .eq("status", "scheduled")
      .gt("starts_at", now.toISOString())
      .lt("starts_at", new Date(now.getTime() + 50 * 3600 * 1000).toISOString());
    if (error) throw new Error(error.message);

    const out: Array<Record<string, unknown>> = [];
    for (const l of lives ?? []) {
      if (l.is_test) continue;
      // Acabada de agendar: já recebeu o aviso "Agendada", não mandar outro logo a seguir.
      if (l.created_at && now.getTime() - new Date(l.created_at as string).getTime() < 6 * 3600 * 1000) continue;
      const start = new Date(l.starts_at as string);
      for (const notice of ["tomorrow", "today"] as const) {
        if (liveNoticeBlockedReason(notice, l.starts_at as string, now, l.status as string)) continue;
        const hoursToStart = (start.getTime() - now.getTime()) / 3600000;
        const h = lisbonHour(now);
        const due =
          notice === "tomorrow" ? h >= 10 && h < 21 : h >= 10 || hoursToStart <= 3;
        if (!due) continue;
        if (dry) {
          out.push({ live: l.id, title: l.title, notice, dry: true });
          continue;
        }
        try {
          const r = await sendLiveAnnouncement({ liveId: l.id as string, deliverInSafeMode: true, notice });
          out.push({ live: l.id, notice, ...r });
        } catch (e) {
          out.push({ live: l.id, notice, error: (e as Error).message });
        }
      }
    }
    console.log("[live-reminders-tick]", JSON.stringify(out));
    return Response.json({ ok: true, results: out });
  } catch (e) {
    console.error("[live-reminders-tick] failed", e);
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/hooks/live-reminders-tick")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
