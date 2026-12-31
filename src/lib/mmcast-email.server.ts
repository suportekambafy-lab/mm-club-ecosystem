/**
 * Email "novo episódio do MMCast" para os alunos com acesso válido ao clube.
 * Server-only. Envia em lotes de 100 (Resend) e uma só vez por pessoa e por
 * episódio: cada envio é reservado antes em email_log (kind "mmcast_episode").
 * Passa o SAFE_MODE porque só sai quando um administrador carrega no botão.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { emailTemplates, isSafeModeFakeId } from "@/lib/email.server";
import {
  claim,
  existingLog,
  listConfirmedMembers,
  release,
  type AnnounceResult,
  type Recipient,
} from "@/lib/live-announce.server";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const FROM = "MM Club <geral@mmclub.pt>";
const KIND = "mmcast_episode";
const BATCH = 100;
const PAGE = 1000;

/** Contas com acesso válido às aulas. Lê em páginas: o Supabase devolve no máximo 1000 linhas. */
export async function activeStudentIds(): Promise<Set<string>> {
  const now = new Date().toISOString();
  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseAdmin
      .from("entitlement_grants")
      .select("id, user_id")
      .eq("feature_key", "academy.access")
      .is("revoked_at", null)
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const g of data ?? []) ids.add(g.user_id as string);
    if ((data ?? []).length < PAGE) break;
  }
  return ids;
}

export async function sendMmcastEpisodeEmails(episodeId: string): Promise<AnnounceResult> {
  const result: AnnounceResult = { sent: 0, skipped: 0, failed: 0, heldBySafeMode: 0 };

  const { data: ep, error } = await supabaseAdmin
    .from("mmcast_episodes")
    .select("id, episode_number, title, guest_name, thumbnail_url, short_description, status")
    .eq("id", episodeId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!ep) throw new Error("Episódio não encontrado.");
  if (ep.status !== "published") throw new Error("Publica o episódio antes de enviar o email.");

  const lovableKey = process.env.LOVABLE_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!lovableKey || !resendKey) throw new Error("Email não configurado (RESEND_API_KEY).");

  const active = await activeStudentIds();
  const log = (await existingLog(KIND, episodeId)).filter((r) => !isSafeModeFakeId(r.provider_id));
  const seenUsers = new Set(log.map((r) => r.user_id));
  const seenEmails = new Set(log.map((r) => (r.recipient ?? "").trim().toLowerCase()));

  const candidates: Recipient[] = [];
  for (const r of await listConfirmedMembers()) {
    if (!active.has(r.userId)) continue;
    const email = r.email.trim().toLowerCase();
    if (seenUsers.has(r.userId) || seenEmails.has(email)) {
      result.skipped += 1;
      continue;
    }
    seenEmails.add(email);
    candidates.push(r);
  }

  const recipients: Recipient[] = [];
  for (let i = 0; i < candidates.length; i += 20) {
    const part = candidates.slice(i, i + 20);
    const ok = await Promise.all(part.map((r) => claim(r, KIND, episodeId)));
    part.forEach((r, k) => {
      if (ok[k]) recipients.push(r);
      else result.skipped += 1;
    });
  }

  for (let i = 0; i < recipients.length; i += BATCH) {
    const chunk = recipients.slice(i, i + BATCH);
    const payload = chunk.map((r) => {
      const tpl = emailTemplates.mmcastEpisode({
        name: r.name,
        episodeId,
        episodeNumber: ep.episode_number as number,
        title: ep.title as string,
        guestName: ep.guest_name as string | null,
        description: ep.short_description as string | null,
        thumbnailUrl: ep.thumbnail_url as string | null,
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
          "x-mm-access-email": "1",
        },
        body: JSON.stringify(payload),
      });
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }

    const userIds = chunk.map((r) => r.userId);
    const body = await res!.text();
    if (!res!.ok) {
      console.error(`[mmcast-email] resend ${res!.status}: ${body.slice(0, 300)}`);
      result.failed += chunk.length;
      await release(userIds, KIND, episodeId);
      continue;
    }
    let parsed: { id?: string; data?: Array<{ id?: string }> } = {};
    try {
      parsed = JSON.parse(body);
    } catch {
      // Resposta sem JSON: o Resend aceitou, só não temos os ids.
    }
    if (isSafeModeFakeId(parsed.id)) {
      result.heldBySafeMode += chunk.length;
      await release(userIds, KIND, episodeId);
      continue;
    }

    result.sent += chunk.length;
    await Promise.all(
      chunk.map((r, k) =>
        supabaseAdmin
          .from("email_log")
          .update({ status: "sent", provider_id: parsed.data?.[k]?.id ?? null })
          .eq("user_id", r.userId)
          .eq("kind", KIND)
          .eq("ref", episodeId)
          .then(({ error: e }) => {
            if (e) console.error("[mmcast-email] email_log update failed", e.message);
          }),
      ),
    );
  }

  console.log("[mmcast-email]", { episodeId, ...result });
  return result;
}
