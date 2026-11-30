/**
 * Email "nova live agendada" to the members, sent in Resend batches of 100
 * (one request per 100 emails, so a few hundred members don't hit Resend's rate
 * limit or the function's time limit).
 *
 * Server-only. Members who already got this live's announcement are skipped
 * (email_log, kind "live_announcement", ref = live id). Emails that SAFE_MODE
 * held back earlier don't count as sent.
 *
 * `deliverInSafeMode`: the admin chose to announce this live, so it goes out even
 * while the site runs with SAFE_MODE=1. `onlyEmail`: send just to that address
 * (a test to the admin), without logging it, so the real announcement still goes.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { emailTemplates, isSafeModeFakeId } from "@/lib/email.server";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const FROM = "MM Club <geral@mmclub.pt>";
const BATCH = 100;

type Recipient = { userId: string; email: string; name: string };

export type AnnounceResult = {
  sent: number;
  skipped: number;
  failed: number;
  heldBySafeMode: number;
};

async function listConfirmedMembers(): Promise<Recipient[]> {
  const out: Recipient[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) {
      if (!u.email || !u.email_confirmed_at) continue;
      const name =
        (u.user_metadata as { display_name?: string } | null)?.display_name ??
        u.email.split("@")[0] ??
        "amigo";
      out.push({ userId: u.id, email: u.email, name });
    }
    if (data.users.length < 1000) break;
  }
  return out;
}

async function alreadyAnnounced(liveId: string): Promise<Set<string>> {
  const seen = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("email_log")
      .select("user_id,provider_id")
      .eq("kind", "live_announcement")
      .eq("ref", liveId)
      .eq("status", "sent")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      if (r.user_id && !isSafeModeFakeId(r.provider_id as string | null)) seen.add(r.user_id as string);
    }
    if (!data || data.length < 1000) break;
  }
  return seen;
}

export async function sendLiveAnnouncement(opts: {
  liveId: string;
  deliverInSafeMode: boolean;
  onlyEmail?: string;
}): Promise<AnnounceResult> {
  const result: AnnounceResult = { sent: 0, skipped: 0, failed: 0, heldBySafeMode: 0 };

  const { data: live, error } = await supabaseAdmin
    .from("lives")
    .select("id,title,description,starts_at,cover_url,is_test")
    .eq("id", opts.liveId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!live) throw new Error("Sessão não encontrada.");
  if (live.is_test && !opts.onlyEmail) return result;

  const lovableKey = process.env.LOVABLE_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!lovableKey || !resendKey) throw new Error("Email não configurado (RESEND_API_KEY).");

  const { lapsedUserIds } = await import("@/lib/billing/lapsed-recipients.server");
  const lapsed = await lapsedUserIds();
  const startsAt = live.starts_at as string;
  const isScheduled = new Date(startsAt).getTime() > Date.now() + 5 * 60 * 1000;

  let recipients: Recipient[];
  if (opts.onlyEmail) {
    const target = opts.onlyEmail.toLowerCase();
    const all = await listConfirmedMembers();
    const me = all.find((r) => r.email.toLowerCase() === target);
    recipients = [me ?? { userId: "", email: opts.onlyEmail, name: opts.onlyEmail.split("@")[0] ?? "amigo" }];
  } else {
    const seen = await alreadyAnnounced(opts.liveId);
    recipients = (await listConfirmedMembers()).filter((r) => {
      if (seen.has(r.userId)) {
        result.skipped += 1;
        return false;
      }
      return true;
    });
  }

  for (let i = 0; i < recipients.length; i += BATCH) {
    const chunk = recipients.slice(i, i + BATCH);
    const payload = chunk.map((r) => {
      const tpl = emailTemplates.liveAnnouncement({
        name: r.name,
        title: (live.title as string) ?? "Live MM Club",
        description: (live.description as string | null) ?? null,
        startsAt,
        coverUrl: (live.cover_url as string | null) ?? null,
        liveId: opts.liveId,
        isScheduled,
        locked: lapsed.has(r.userId),
      });
      return { from: FROM, to: [r.email], subject: tpl.subject, html: tpl.html };
    });

    let res: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetch(`${GATEWAY_URL}/emails/batch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": resendKey,
          ...(opts.deliverInSafeMode ? { "x-mm-access-email": "1" } : {}),
        },
        body: JSON.stringify(payload),
      });
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }

    const body = await res!.text();
    if (!res!.ok) {
      console.error(`[live-announce] resend ${res!.status}: ${body.slice(0, 300)}`);
      result.failed += chunk.length;
      continue;
    }

    let parsed: { id?: string; data?: Array<{ id?: string }> } = {};
    try {
      parsed = JSON.parse(body);
    } catch {}
    if (isSafeModeFakeId(parsed.id)) {
      result.heldBySafeMode += chunk.length;
      continue;
    }

    const ids = parsed.data ?? [];
    result.sent += chunk.length;
    if (opts.onlyEmail) continue;
    const rows = chunk.map((r, k) => ({
      user_id: r.userId,
      recipient: r.email,
      kind: "live_announcement",
      ref: opts.liveId,
      provider_id: ids[k]?.id ?? null,
      status: "sent",
    }));
    const { error: logErr } = await supabaseAdmin.from("email_log").insert(rows);
    if (logErr) console.error("[live-announce] email_log insert failed", logErr.message);
  }

  console.log("[live-announce]", { liveId: opts.liveId, test: !!opts.onlyEmail, ...result });
  return result;
}
