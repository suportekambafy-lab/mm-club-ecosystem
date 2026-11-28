/**
 * MM Suporte — acesso à base (server-only, service role).
 * Uma conversa por membro em `support_threads`; mensagens em `support_messages`.
 */
import type { AgentPresence, SupportStatus, SupportThreadState } from "./support-routing";

export type StoredThread = SupportThreadState & {
  id: string;
  user_id: string;
  email: string | null;
  last_message_at: string;
  last_member_message_at: string | null;
  agent_read_at: string | null;
  escalated: boolean;
  handled: boolean;
};

export type StoredMessage = {
  id: string;
  client_id: string;
  role: "user" | "assistant" | "agent" | "system";
  content: string;
  created_at: string;
  seq: number;
  sender_id: string | null;
};

const THREAD_COLUMNS =
  "id, user_id, email, status, assigned_agent_id, queued_at, ai_fallback_at, last_message_at, last_member_message_at, agent_read_at, escalated, handled";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function getThreadByUser(userId: string): Promise<StoredThread | null> {
  const { data } = await (
    await db()
  )
    .from("support_threads")
    .select(THREAD_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle();
  return (data as StoredThread | null) ?? null;
}

export async function getThreadById(threadId: string): Promise<StoredThread | null> {
  const { data } = await (
    await db()
  )
    .from("support_threads")
    .select(THREAD_COLUMNS)
    .eq("id", threadId)
    .maybeSingle();
  return (data as StoredThread | null) ?? null;
}

export async function ensureThread(userId: string, email: string | null): Promise<StoredThread> {
  const existing = await getThreadByUser(userId);
  if (existing) return existing;
  const client = await db();
  const { data, error } = await client
    .from("support_threads")
    .insert({ user_id: userId, email })
    .select(THREAD_COLUMNS)
    .single();
  if (error || !data) {
    // Corrida com outro pedido do mesmo membro: a linha já existe.
    const again = await getThreadByUser(userId);
    if (again) return again;
    throw new Error("Não foi possível abrir a conversa de suporte.");
  }
  return data as StoredThread;
}

export async function updateThread(
  threadId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { error } = await (await db()).from("support_threads").update(patch).eq("id", threadId);
  if (error) console.error("[support] thread update failed", error);
}

export async function loadMessages(threadId: string, limit = 200): Promise<StoredMessage[]> {
  const { data, error } = await (
    await db()
  )
    .from("support_messages")
    .select("id, client_id, role, content, created_at, seq, sender_id")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .order("seq", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as StoredMessage[]).reverse();
}

/** Grava uma mensagem; o mesmo `client_id` nunca é gravado duas vezes. */
export async function insertMessage(input: {
  threadId: string;
  userId: string;
  clientId: string;
  role: StoredMessage["role"];
  content: string;
  senderId?: string | null;
}): Promise<void> {
  const content = input.content.trim();
  if (!content) return;
  const { error } = await (await db()).from("support_messages").upsert(
    {
      thread_id: input.threadId,
      user_id: input.userId,
      client_id: input.clientId,
      role: input.role,
      content,
      seq: 0,
      sender_id: input.senderId ?? null,
    },
    { onConflict: "thread_id,client_id", ignoreDuplicates: true },
  );
  if (error) console.error("[support] insert message failed", error);
}

export async function refreshMessageCount(threadId: string): Promise<void> {
  const client = await db();
  const { count } = await client
    .from("support_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", threadId);
  if (typeof count === "number") {
    await client.from("support_threads").update({ message_count: count }).eq("id", threadId);
  }
}

export async function listAgentPresence(): Promise<AgentPresence[]> {
  const { data } = await (
    await db()
  )
    .from("support_agents")
    .select("user_id, active, is_available, last_seen_at");
  return (data ?? []) as AgentPresence[];
}

/**
 * Marca a conversa como "a IA entrou" só se continuar na fila sem atendente.
 * Um único UPDATE condicional: dois pedidos em simultâneo não geram duas respostas.
 */
export async function claimAiCover(threadId: string, queuedBefore: string): Promise<boolean> {
  const { data } = await (
    await db()
  )
    .from("support_threads")
    .update({ ai_fallback_at: new Date().toISOString() })
    .eq("id", threadId)
    .eq("status", "queued")
    .is("assigned_agent_id", null)
    .is("ai_fallback_at", null)
    .lte("queued_at", queuedBefore)
    .select("id");
  return Array.isArray(data) && data.length > 0;
}

export async function profilesById(
  ids: string[],
): Promise<Map<string, { display_name: string | null; avatar_url: string | null }>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data } = await (
    await db()
  )
    .from("profiles")
    .select("id, display_name, avatar_url")
    .in("id", unique);
  return new Map(
    (
      (data ?? []) as Array<{ id: string; display_name: string | null; avatar_url: string | null }>
    ).map((p) => [p.id, { display_name: p.display_name, avatar_url: p.avatar_url }]),
  );
}

/** Nome e apelido (primeiro e último nome), como o aluno deve ver o atendente. */
export function shortName(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Equipa";
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1]}`;
}

export type { SupportStatus };
