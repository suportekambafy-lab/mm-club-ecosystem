/**
 * Regras dos avisos da app MM Atendimento (puras, testáveis).
 * Os avisos só vão para os aparelhos onde a app MM Atendimento está registada.
 */
import type { AgentPresence } from "./support-routing";

export type SupportPushEvent =
  /** Conversa nova na fila (ou voltou à fila). */
  | { kind: "queued"; threadId: string }
  /** O membro pediu para falar com uma pessoa (a IA passou a conversa à equipa). */
  | { kind: "escalated"; threadId: string }
  /** Nova mensagem do membro numa conversa que ainda está na fila. */
  | { kind: "queue_message"; threadId: string }
  /** Nova mensagem do membro numa conversa já assumida por um atendente. */
  | { kind: "agent_message"; threadId: string; agentId: string };

/**
 * Quem recebe o aviso.
 * - Conversa assumida: só o atendente dessa conversa.
 * - Fila: os atendentes que estão "Disponível" (de turno), mesmo com a app fechada.
 *   Se ninguém estiver de turno e o membro pediu uma pessoa, avisa toda a equipa,
 *   para o pedido não ficar perdido.
 */
export function supportPushRecipients(
  event: SupportPushEvent,
  agents: AgentPresence[],
  staffWithAccess: string[],
): string[] {
  if (event.kind === "agent_message") return [event.agentId];
  const onShift = agents.filter((a) => a.active && a.is_available).map((a) => a.user_id);
  if (onShift.length > 0) return [...new Set(onShift)];
  if (event.kind === "escalated") {
    const everyone = [...agents.filter((a) => a.active).map((a) => a.user_id), ...staffWithAccess];
    return [...new Set(everyone)];
  }
  return [];
}

/** Texto curto do aviso. */
export function supportPushCopy(
  event: SupportPushEvent,
  memberName: string,
  preview: string,
): { title: string; body: string; href: string } {
  const text = preview.replace(/\s+/g, " ").trim();
  const snippet = text.length > 110 ? `${text.slice(0, 107)}…` : text;
  const body = snippet ? `${memberName}: ${snippet}` : memberName;
  switch (event.kind) {
    case "queued":
      return { title: "💬 Nova conversa na fila", body, href: "/atendimento?v=fila" };
    case "escalated":
      return { title: "🙋 Pedido para falar com a equipa", body, href: "/atendimento?v=fila" };
    case "queue_message":
      return { title: "💬 Nova mensagem na fila", body, href: "/atendimento?v=fila" };
    case "agent_message":
      return { title: `💬 ${memberName}`, body: snippet || "Nova mensagem", href: "/atendimento?v=minhas" };
  }
}
