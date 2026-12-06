/**
 * Avisos push da app MM Atendimento: conversas novas na fila e mensagens de membros.
 * Só vão para os aparelhos da app MM Atendimento (nunca a app dos membros nem a do Comercial).
 * Nunca lançam erro: um aviso que falhe não pode estragar a conversa do membro.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendStaffAppPush } from "@/lib/staff-push-send.server";
import { listAgentPresence, profilesById, shortName } from "@/lib/support-store.server";
import { supportPushCopy, supportPushRecipients, type SupportPushEvent } from "@/lib/support-push";

/** Administradores e moderadores também têm acesso ao portal. */
async function staffWithAccess(): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("user_id, role")
    .in("role", ["admin", "moderator"] as never);
  return [...new Set((data ?? []).map((r) => r.user_id as string))];
}

export async function notifySupportTeam(
  event: SupportPushEvent,
  memberId: string,
  preview: string,
): Promise<void> {
  try {
    const agents = await listAgentPresence();
    const everyone = event.kind === "escalated" ? await staffWithAccess() : [];
    const recipients = supportPushRecipients(event, agents, everyone).filter((id) => id !== memberId);
    if (recipients.length === 0) return;
    const name = shortName((await profilesById([memberId])).get(memberId)?.display_name) || "Membro";
    const copy = supportPushCopy(event, name === "Equipa" ? "Membro" : name, preview);
    await sendStaffAppPush("atendimento", recipients, {
      // A mesma conversa substitui o aviso anterior em vez de encher o ecrã.
      id: `support:${event.threadId}`,
      ...copy,
    });
  } catch (e) {
    console.error("[support-push]", event.kind, e);
  }
}

/** Espera pelo aviso no máximo `ms` (a resposta ao membro não pode ficar presa). */
export async function notifySupportTeamQuick(
  event: SupportPushEvent,
  memberId: string,
  preview: string,
  ms = 2500,
): Promise<void> {
  await Promise.race([
    notifySupportTeam(event, memberId, preview),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
}

/** Notificação de teste só para os aparelhos de quem carregou no botão. */
export function sendSupportTestPush(userId: string) {
  return sendStaffAppPush("atendimento", [userId], {
    id: `support-test:${Date.now()}`,
    title: "✅ Notificações ativas",
    body: "Vais receber aqui as conversas novas e as mensagens dos membros.",
    href: "/atendimento",
  });
}
