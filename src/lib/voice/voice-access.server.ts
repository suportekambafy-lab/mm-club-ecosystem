/**
 * Server-only. Agente de voz da CloudTalk: reenviar o acesso ao MM Club durante a chamada
 * (pedido do victor, 12/12/2026). Usa exatamente o mesmo fluxo do botão "Reenviar acesso" das
 * Vendas/Utilizadores (resendAccessToUser: palavra-passe nova + email club-welcome, recusa equipa,
 * 3 reenvios por aluno/hora). Nunca reativa acessos. Nunca regista o token nem palavras-passe.
 */
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  VOICE_PER_EMAIL_PER_HOUR, VOICE_PER_IP_PER_HOUR, hasActiveAccess, type VoiceStatus,
} from "./voice-access-rules";

const LOG_ACTION = "voice.resend_request";

/** Procura a conta pelo email (sem distinguir maiúsculas), rápido para caber no tempo da chamada. */
async function findAccountByEmail(email: string): Promise<{ id: string; name: string | null } | null> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // 1. Filtro direto na API de administração do Supabase Auth (uma só chamada).
  if (url && key) {
    try {
      const headers: Record<string, string> = { apikey: key };
      if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=50&filter=${encodeURIComponent(email)}`, {
        headers, signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const body = (await res.json()) as { users?: { id: string; email?: string | null; user_metadata?: Record<string, unknown> }[] };
        const hit = body.users?.find((u) => (u.email ?? "").toLowerCase() === email);
        if (hit) return { id: hit.id, name: (hit.user_metadata?.display_name as string | undefined) ?? null };
        // Se o filtro funcionou e devolveu uma lista, a conta não existe.
        if (Array.isArray(body.users) && body.users.length < 50) return null;
      }
    } catch {
      // segue para a procura paginada
    }
  }
  // 2. Recurso: a mesma procura usada nas Vendas.
  const { findUserIdByEmail } = await import("@/lib/billing/guest.server");
  const id = await findUserIdByEmail(email);
  return id ? { id, name: null } : null;
}

async function countSince(column: "entity_id" | "ip", value: string, since: string): Promise<number> {
  const { count, error } = await db.from("admin_action_log").select("id", { count: "exact", head: true })
    .eq("action", LOG_ACTION).eq(column, value).gte("created_at", since);
  if (error) throw new Error("rate_limit_read_failed");
  return count ?? 0;
}

/** Regista o pedido (data/hora automática, email, estado, IP). */
export async function logVoiceRequest(input: { email: string | null; status: VoiceStatus; ip: string }): Promise<void> {
  console.log(`[voice.reenviar-acesso] ${new Date().toISOString()} email=${input.email ?? "-"} status=${input.status}`);
  const { error } = await db.from("admin_action_log").insert({
    actor_id: null, actor_email: "agente-voz-cloudtalk", action: LOG_ACTION, entity_type: "voice_request",
    entity_id: input.email, ip: input.ip, result: input.status, after: { email: input.email, status: input.status },
  });
  if (error) console.error("[voice.reenviar-acesso] falha ao registar o pedido");
}

/** true se este email ou IP já passou o limite na última hora. */
export async function overVoiceLimit(email: string | null, ip: string): Promise<boolean> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [byIp, byEmail] = await Promise.all([
    countSince("ip", ip, since),
    email ? countSince("entity_id", email, since) : Promise.resolve(0),
  ]);
  return byIp >= VOICE_PER_IP_PER_HOUR || byEmail >= VOICE_PER_EMAIL_PER_HOUR;
}

/** Faz o trabalho e devolve só o estado (nada de dados do aluno). */
export async function resendAccessForVoice(email: string): Promise<VoiceStatus> {
  const account = await findAccountByEmail(email);
  if (!account) return "nao_encontrado";

  const [grants, roles] = await Promise.all([
    db.from("entitlement_grants").select("expires_at").eq("user_id", account.id).eq("feature_key", "academy.access").is("revoked_at", null),
    db.from("user_roles").select("role").eq("user_id", account.id),
  ]);
  if (grants.error || roles.error) throw new Error("access_read_failed");
  // Contas da equipa: o botão também recusa (não muda a palavra-passe da equipa).
  if (roles.data?.some((r) => r.role !== "user")) return "conta_equipa";
  if (!hasActiveAccess(grants.data ?? [])) return "acesso_inativo";

  const { resendAccessToUser, AccessResendError } = await import("@/lib/commercial/access-resend.server");
  try {
    await resendAccessToUser({
      actorId: null, actorEmail: "agente-voz-cloudtalk", userId: account.id, email, name: account.name,
      logKind: "voice_access_resend", ref: `voice:${account.id}`, action: "voice.resend_access",
    });
    return "reenviado";
  } catch (e) {
    if (e instanceof AccessResendError) {
      if (e.code === "team_account") return "conta_equipa";
      if (e.code === "user_limit" || e.code === "actor_limit") return "limite";
    }
    throw e;
  }
}
