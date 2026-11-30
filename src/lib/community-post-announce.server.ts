/**
 * Aviso por email "X publicou na comunidade" para um post que a equipa repôs
 * ao reverter uma decisão do agente de moderação.
 *
 * Diferenças para o anúncio normal (`sendCommunityPostEmails`):
 * - não há limite de 30 minutos: o post foi removido logo a seguir a ser
 *   publicado e só agora volta ao ar;
 * - não passa pelo filtro de IA "interessa a todos?": foi a equipa que decidiu;
 * - sai mesmo com SAFE_MODE=1, porque é um envio que o admin pediu de propósito;
 * - envia em lotes de 100 (Resend /emails/batch) para não esgotar o tempo.
 *
 * Mantém as mesmas proteções: um só aviso por membro e por post (email_log),
 * respeita quem desligou estes emails, nunca avisa o próprio autor e nunca
 * anuncia posts de membros silenciados/banidos.
 *
 * Server-only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { emailTemplates, isSafeModeFakeId } from "@/lib/email.server";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const FROM = "MM Club <geral@mmclub.pt>";
const BATCH = 100;
/** Só posts publicados há menos de 7 dias são anunciados ao serem repostos. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type RestoredAnnounceResult = {
  sent: number;
  skipped: number;
  failed: number;
  reason?: "not_found" | "too_old" | "restricted";
};

async function alreadyAnnounced(postId: string): Promise<Set<string>> {
  const seen = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("email_log")
      .select("user_id,provider_id")
      .eq("kind", "community_post")
      .eq("ref", postId)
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

export async function sendRestoredPostAnnouncement(postId: string): Promise<RestoredAnnounceResult> {
  const result: RestoredAnnounceResult = { sent: 0, skipped: 0, failed: 0 };

  const { data: post, error } = await supabaseAdmin
    .from("community_posts")
    .select("id,content,image_url,author_id,category_id,created_at")
    .eq("id", postId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!post) return { ...result, reason: "not_found" };
  if (Date.now() - new Date(post.created_at).getTime() > MAX_AGE_MS) {
    return { ...result, reason: "too_old" };
  }

  const { data: restricted } = await supabaseAdmin.rpc("is_community_restricted", {
    _user_id: post.author_id,
  });
  if (restricted) return { ...result, reason: "restricted" };

  const lovableKey = process.env.LOVABLE_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!lovableKey || !resendKey) throw new Error("Email não configurado (RESEND_API_KEY).");

  const [{ data: author }, { data: category }, { data: authorAdmin }, { data: authorMod }] =
    await Promise.all([
      supabaseAdmin.from("profiles").select("display_name").eq("id", post.author_id).maybeSingle(),
      post.category_id
        ? supabaseAdmin.from("community_categories").select("name").eq("id", post.category_id).maybeSingle()
        : Promise.resolve({ data: null as { name: string } | null }),
      supabaseAdmin.rpc("has_role", { _user_id: post.author_id, _role: "admin" }),
      supabaseAdmin.rpc("has_role", { _user_id: post.author_id, _role: "moderator" }),
    ]);
  const authorName = author?.display_name ?? "Um membro";
  const authorIsStaff = authorAdmin === true || authorMod === true;

  // Marca o post como anunciado, para o fluxo normal nunca voltar a enviar.
  await supabaseAdmin
    .from("community_post_announcements")
    .upsert(
      { post_id: post.id, announce: true, reason: "Reposto pela equipa (decisão do moderador revertida)." },
      { onConflict: "post_id" },
    );

  const { optedOutUserIds } = await import("@/lib/community-email.server");
  const { lapsedUserIds } = await import("@/lib/billing/lapsed-recipients.server");
  const [optedOut, lapsed, seen] = await Promise.all([
    optedOutUserIds("community_posts"),
    lapsedUserIds(),
    alreadyAnnounced(post.id),
  ]);

  const recipients: Array<{ userId: string; email: string; name: string }> = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error: listErr } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (listErr || !data?.users?.length) break;
    for (const u of data.users) {
      if (!u.email || !u.email_confirmed_at) continue;
      if (u.id === post.author_id || optedOut.has(u.id) || seen.has(u.id)) {
        result.skipped += 1;
        continue;
      }
      const name =
        (u.user_metadata as { display_name?: string } | null)?.display_name ??
        u.email.split("@")[0] ??
        "amigo";
      recipients.push({ userId: u.id, email: u.email, name });
    }
    if (data.users.length < 1000) break;
  }

  for (let i = 0; i < recipients.length; i += BATCH) {
    const chunk = recipients.slice(i, i + BATCH);
    const payload = chunk.map((r) => {
      const tpl = emailTemplates.communityPost({
        name: r.name,
        authorName,
        body: authorIsStaff ? (post.content ?? "") : "",
        imageUrl: authorIsStaff ? post.image_url : null,
        postId: post.id,
        categoryLabel: category?.name ?? null,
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
          "x-mm-access-email": "1",
        },
        body: JSON.stringify(payload),
      });
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }

    const body = await res!.text();
    if (!res!.ok) {
      console.error(`[restored-post-announce] resend ${res!.status}: ${body.slice(0, 300)}`);
      result.failed += chunk.length;
      continue;
    }

    let parsed: { id?: string; data?: Array<{ id?: string }> } = {};
    try {
      parsed = JSON.parse(body);
    } catch {}
    if (isSafeModeFakeId(parsed.id)) {
      result.failed += chunk.length;
      continue;
    }

    const ids = parsed.data ?? [];
    result.sent += chunk.length;
    const rows = chunk.map((r, k) => ({
      user_id: r.userId,
      recipient: r.email,
      kind: "community_post",
      ref: post.id,
      provider_id: ids[k]?.id ?? null,
      status: "sent",
    }));
    const { error: logErr } = await supabaseAdmin.from("email_log").insert(rows);
    if (logErr) console.error("[restored-post-announce] email_log insert failed", logErr.message);
  }

  console.log("[restored-post-announce]", { postId: post.id, ...result });
  return result;
}
