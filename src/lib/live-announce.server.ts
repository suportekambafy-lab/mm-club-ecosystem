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
import { LIVE_NOTICE_KIND, liveNoticeBlockedReason, type LiveNotice } from "@/lib/live-notice-window";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const FROM = "MM Club <geral@mmclub.pt>";
const BATCH = 100;

export type Recipient = { userId: string; email: string; name: string };

export type AnnounceResult = {
  sent: number;
  skipped: number;
  failed: number;
  heldBySafeMode: number;
};

export async function listConfirmedMembers(): Promise<Recipient[]> {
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

type LogRow = { user_id: string | null; recipient: string | null; provider_id: string | null; status: string };

export async function existingLog(kind: string, liveId: string): Promise<LogRow[]> {
  const out: LogRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("email_log")
      .select("user_id,recipient,provider_id,status")
      .eq("kind", kind)
      .eq("ref", liveId)
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as LogRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/**
 * Reserva o envio para esta pessoa ANTES de enviar, para que dois cliques (ou dois
 * pedidos ao mesmo tempo) nunca mandem o mesmo aviso duas vezes. Usa o índice único
 * email_log(user_id, kind, ref): só um pedido consegue criar a linha.
 * Linhas antigas que o SAFE_MODE reteve ("safe-mode-...") são reaproveitadas.
 */
export async function claim(r: Recipient, kind: string, liveId: string): Promise<boolean> {
  const { data: reused, error: upErr } = await supabaseAdmin
    .from("email_log")
    .update({ status: "sending", provider_id: null, recipient: r.email, sent_at: new Date().toISOString() })
    .eq("user_id", r.userId)
    .eq("kind", kind)
    .eq("ref", liveId)
    .like("provider_id", "safe-mode-%")
    .select("id");
  if (upErr) throw new Error(upErr.message);
  if (reused && reused.length > 0) return true;

  const { error } = await supabaseAdmin.from("email_log").insert({
    user_id: r.userId,
    recipient: r.email,
    kind,
    ref: liveId,
    status: "sending",
    provider_id: null,
  });
  if (!error) return true;
  if ((error as { code?: string }).code === "23505") return false; // já enviado/reservado
  throw new Error(error.message);
}

export async function release(userIds: string[], kind: string, liveId: string) {
  if (!userIds.length) return;
  const { error } = await supabaseAdmin
    .from("email_log")
    .delete()
    .in("user_id", userIds)
    .eq("kind", kind)
    .eq("ref", liveId)
    .eq("status", "sending");
  if (error) console.error("[live-announce] release failed", error.message);
}

export async function sendLiveAnnouncement(opts: {
  liveId: string;
  deliverInSafeMode: boolean;
  onlyEmail?: string;
  notice?: LiveNotice;
}): Promise<AnnounceResult> {
  const notice: LiveNotice = opts.notice ?? "scheduled";
  const kind = LIVE_NOTICE_KIND[notice];
  const result: AnnounceResult = { sent: 0, skipped: 0, failed: 0, heldBySafeMode: 0 };

  const { data: live, error } = await supabaseAdmin
    .from("lives")
    .select("id,title,description,starts_at,cover_url,is_test,status")
    .eq("id", opts.liveId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!live) throw new Error("Sessão não encontrada.");
  if (live.is_test && !opts.onlyEmail) return result;

  const startsAt = live.starts_at as string;
  if (notice !== "scheduled" && !opts.onlyEmail) {
    const why = liveNoticeBlockedReason(notice, startsAt, new Date(), live.status as string);
    if (why) throw new Error(why);
  }

  const lovableKey = process.env.LOVABLE_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!lovableKey || !resendKey) throw new Error("Email não configurado (RESEND_API_KEY).");

  const { lapsedUserIds } = await import("@/lib/billing/lapsed-recipients.server");
  const lapsed = await lapsedUserIds();
  const isScheduled = new Date(startsAt).getTime() > Date.now() + 5 * 60 * 1000;

  let recipients: Recipient[];
  if (opts.onlyEmail) {
    const target = opts.onlyEmail.toLowerCase();
    const all = await listConfirmedMembers();
    const me = all.find((r) => r.email.toLowerCase() === target);
    recipients = [me ?? { userId: "", email: opts.onlyEmail, name: opts.onlyEmail.split("@")[0] ?? "amigo" }];
  } else {
    // Quem já tem este aviso (enviado ou a enviar) não volta a receber, nem pela
    // conta nem pelo endereço de email. Linhas retidas pelo SAFE_MODE não contam.
    const log = (await existingLog(kind, opts.liveId)).filter((r) => !isSafeModeFakeId(r.provider_id));
    const seenUsers = new Set(log.map((r) => r.user_id).filter(Boolean) as string[]);
    const seenEmails = new Set(log.map((r) => (r.recipient ?? "").trim().toLowerCase()).filter(Boolean));
    const candidates: Recipient[] = [];
    for (const r of await listConfirmedMembers()) {
      const email = r.email.trim().toLowerCase();
      if (seenUsers.has(r.userId) || seenEmails.has(email)) {
        result.skipped += 1;
        continue;
      }
      seenEmails.add(email); // o mesmo email só uma vez, mesmo que apareça repetido
      candidates.push(r);
    }
    // Reservar cada pessoa antes de enviar (protege contra cliques repetidos).
    recipients = [];
    for (let i = 0; i < candidates.length; i += 20) {
      const part = candidates.slice(i, i + 20);
      const ok = await Promise.all(part.map((r) => claim(r, kind, opts.liveId)));
      part.forEach((r, k) => {
        if (ok[k]) recipients.push(r);
        else result.skipped += 1;
      });
    }
  }

  for (let i = 0; i < recipients.length; i += BATCH) {
    const chunk = recipients.slice(i, i + BATCH);
    const payload = chunk.map((r) => {
      const base = {
        name: r.name,
        title: (live.title as string) ?? "Live MM Club",
        description: (live.description as string | null) ?? null,
        startsAt,
        coverUrl: (live.cover_url as string | null) ?? null,
        liveId: opts.liveId,
        locked: lapsed.has(r.userId),
      };
      const tpl =
        notice === "scheduled"
          ? emailTemplates.liveAnnouncement({ ...base, isScheduled })
          : notice === "live"
            ? emailTemplates.liveAnnouncement({ ...base, isScheduled: false })
            : emailTemplates.liveReminder({ ...base, when: notice });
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
      if (!opts.onlyEmail) await release(chunk.map((r) => r.userId), kind, opts.liveId);
      continue;
    }

    let parsed: { id?: string; data?: Array<{ id?: string }> } = {};
    try {
      parsed = JSON.parse(body);
    } catch {}
    if (isSafeModeFakeId(parsed.id)) {
      result.heldBySafeMode += chunk.length;
      if (!opts.onlyEmail) await release(chunk.map((r) => r.userId), kind, opts.liveId);
      continue;
    }

    const ids = parsed.data ?? [];
    result.sent += chunk.length;
    if (opts.onlyEmail) continue;
    await Promise.all(
      chunk.map((r, k) =>
        supabaseAdmin
          .from("email_log")
          .update({ status: "sent", provider_id: ids[k]?.id ?? null })
          .eq("user_id", r.userId)
          .eq("kind", kind)
          .eq("ref", opts.liveId)
          .then(({ error: e }) => {
            if (e) console.error("[live-announce] email_log update failed", e.message);
          }),
      ),
    );
  }

  console.log("[live-announce]", { liveId: opts.liveId, notice, test: !!opts.onlyEmail, ...result });
  return result;
}
