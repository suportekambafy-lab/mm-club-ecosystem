/**
 * MM Suporte — conversa do próprio membro: histórico, estado (IA ou equipa) e
 * mensagens novas dos atendentes. O widget chama isto a cada poucos segundos
 * enquanto o chat está aberto.
 *
 * Se a conversa está na fila e nenhum atendente pegou a tempo, é aqui que a IA
 * entra a responder (uma vez, com reserva atómica na base).
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type MySupportMessage = {
  /** Id estável (o mesmo que o chat do browser usa). */
  id: string;
  role: "user" | "assistant";
  /** De onde veio uma resposta: IA, atendente ou aviso automático. */
  kind: "member" | "ai" | "agent" | "system";
  agentName: string | null;
  /** Quem da equipa escreveu (ou entrou na conversa), para mostrar a foto. */
  agentId: string | null;
  agentAvatar: string | null;
  content: string;
  created_at: string;
};

export type MySupportState = {
  messages: MySupportMessage[];
  status: "bot" | "queued" | "active" | "closed" | "new";
  agentName: string | null;
  agentId: string | null;
  agentAvatar: string | null;
  teamOnline: boolean;
};

async function readState(
  userId: string,
  email: string | null,
  origin: string,
): Promise<MySupportState> {
  const store = await import("@/lib/support-store.server");
  const { isAgentOnline, shouldAiCoverQueue, AI_FALLBACK_SECONDS } =
    await import("@/lib/support-routing");
  const [thread, agents] = await Promise.all([
    store.getThreadByUser(userId),
    store.listAgentPresence(),
  ]);
  const teamOnline = agents.some((a) => isAgentOnline(a));
  if (!thread) {
    return {
      messages: [],
      status: "new",
      agentName: null,
      agentId: null,
      agentAvatar: null,
      teamOnline,
    };
  }

  let history = await store.loadMessages(thread.id, 200);
  // O aviso automático "a ligar-te à equipa" não conta como resposta.
  const lastRole = history.filter((m) => m.role !== "system").at(-1)?.role ?? null;
  if (shouldAiCoverQueue(thread, lastRole)) {
    const cutoff = new Date(Date.now() - AI_FALLBACK_SECONDS * 1000).toISOString();
    if (await store.claimAiCover(thread.id, cutoff)) {
      try {
        const { generateSupportReply } = await import("@/lib/support-ai.server");
        const { HUMAN_MARKER } = await import("@/lib/support-messages");
        const reply = await generateSupportReply({ id: userId, email }, history, origin);
        if (reply) {
          await store.insertMessage({
            threadId: thread.id,
            userId,
            clientId: `ai-${crypto.randomUUID()}`,
            role: "assistant",
            content: reply.replace(HUMAN_MARKER, ""),
          });
          await store.updateThread(thread.id, { last_message_at: new Date().toISOString() });
          await store.refreshMessageCount(thread.id);
          history = await store.loadMessages(thread.id, 200);
        }
      } catch (err) {
        console.error("[support] AI cover failed", err);
      }
    }
  }

  const senderIds = history
    .filter((m) => (m.role === "agent" || m.role === "system") && m.sender_id)
    .map((m) => m.sender_id as string);
  if (thread.assigned_agent_id) senderIds.push(thread.assigned_agent_id);
  const profiles = await store.profilesById(senderIds);
  const assigned = thread.assigned_agent_id ? profiles.get(thread.assigned_agent_id) : undefined;

  return {
    messages: history
      .filter((m) => m.content)
      .map((m) => ({
        id: m.client_id,
        role: m.role === "user" ? "user" : "assistant",
        kind: m.role === "user" ? "member" : m.role === "assistant" ? "ai" : m.role,
        agentName:
          m.sender_id && (m.role === "agent" || m.role === "system")
            ? store.firstName(profiles.get(m.sender_id)?.display_name)
            : null,
        agentId: m.sender_id && (m.role === "agent" || m.role === "system") ? m.sender_id : null,
        agentAvatar:
          m.sender_id && (m.role === "agent" || m.role === "system")
            ? (profiles.get(m.sender_id)?.avatar_url ?? null)
            : null,
        content: m.content,
        created_at: m.created_at,
      })),
    status: thread.status,
    agentName:
      thread.status === "active" && assigned ? store.firstName(assigned.display_name) : null,
    agentId: thread.status === "active" ? thread.assigned_agent_id : null,
    agentAvatar: thread.status === "active" ? (assigned?.avatar_url ?? null) : null,
    teamOnline,
  };
}

export const getMySupportState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MySupportState> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    const email = typeof context.claims.email === "string" ? context.claims.email : null;
    return readState(context.userId, email, origin);
  });
