/**
 * MM Suporte — quem responde a cada mensagem do membro (regras puras, testáveis).
 *
 * - Com um atendente a tratar a conversa e ainda online: só o atendente responde.
 * - Com atendentes disponíveis: a conversa entra na fila da equipa e a IA espera.
 * - Se ninguém pegar na conversa da fila em AI_FALLBACK_SECONDS, a IA responde
 *   (e continua a responder) enquanto a conversa fica na fila para a equipa.
 * - Sem ninguém disponível: a IA responde logo.
 */

export const AGENT_ONLINE_SECONDS = 90;
export const AI_FALLBACK_SECONDS = 90;
/** Uma entrada na fila mais antiga do que isto é tratada como um pedido novo. */
export const STALE_QUEUE_SECONDS = 30 * 60;

export type SupportStatus = "bot" | "queued" | "active" | "closed";

export type SupportThreadState = {
  status: SupportStatus;
  assigned_agent_id: string | null;
  queued_at: string | null;
  ai_fallback_at: string | null;
};

export type AgentPresence = {
  user_id: string;
  active: boolean;
  is_available: boolean;
  last_seen_at: string | null;
};

export function isAgentOnline(agent: AgentPresence, now: number = Date.now()): boolean {
  if (!agent.active || !agent.is_available || !agent.last_seen_at) return false;
  return now - Date.parse(agent.last_seen_at) <= AGENT_ONLINE_SECONDS * 1000;
}

/**
 * O atendente tem o portal aberto (batimento recente), mesmo que se tenha
 * marcado indisponível: continua a ser ele a responder às conversas que assumiu.
 */
export function isAgentPresent(agent: AgentPresence, now: number = Date.now()): boolean {
  if (!agent.active || !agent.last_seen_at) return false;
  return now - Date.parse(agent.last_seen_at) <= AGENT_ONLINE_SECONDS * 1000;
}

export type MemberMessageRoute =
  /** O atendente responsável continua online: a IA fica calada. */
  | { kind: "agent" }
  /** Entra (ou continua) na fila; `announce` = mostrar o aviso "a ligar à equipa". */
  | { kind: "queue"; announce: boolean; resetQueue: boolean }
  /** A IA responde; `keepQueued` = a conversa continua visível na fila da equipa. */
  | { kind: "ai"; keepQueued: boolean };

export function routeMemberMessage(
  thread: SupportThreadState | null,
  agents: AgentPresence[],
  now: number = Date.now(),
): MemberMessageRoute {
  const online = agents.filter((a) => isAgentOnline(a, now));
  const status = thread?.status ?? "bot";

  if (status === "active" && thread?.assigned_agent_id) {
    const owner = agents.find((a) => a.user_id === thread.assigned_agent_id);
    if (owner && isAgentPresent(owner, now)) return { kind: "agent" };
  }

  if (online.length === 0) {
    // Ninguém disponível: a IA responde. Conversas já na fila (ou cujo
    // atendente saiu) ficam na fila para a equipa ver quando voltar.
    return { kind: "ai", keepQueued: status === "queued" || status === "active" };
  }

  if (status === "queued" && thread?.queued_at) {
    const age = now - Date.parse(thread.queued_at);
    if (age <= STALE_QUEUE_SECONDS * 1000) {
      // Ninguém pegou a tempo e a IA já entrou: continua a responder.
      if (thread.ai_fallback_at) return { kind: "ai", keepQueued: true };
      return { kind: "queue", announce: false, resetQueue: false };
    }
  }

  return { kind: "queue", announce: true, resetQueue: true };
}

/** A IA deve entrar numa conversa da fila em que ninguém pegou a tempo? */
export function shouldAiCoverQueue(
  thread: SupportThreadState,
  lastMessageRole: string | null,
  now: number = Date.now(),
): boolean {
  if (thread.status !== "queued" || thread.assigned_agent_id || thread.ai_fallback_at) return false;
  if (!thread.queued_at || lastMessageRole !== "user") return false;
  return now - Date.parse(thread.queued_at) >= AI_FALLBACK_SECONDS * 1000;
}

export const QUEUE_NOTICE =
  "A ligar-te à equipa MM Club. Um atendente responde aqui dentro de momentos.";
export const CLOSED_NOTICE =
  "A equipa encerrou esta conversa. Se precisares de mais alguma coisa, escreve aqui.";
