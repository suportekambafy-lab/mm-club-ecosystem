import { SALE_ACCESS_ACTOR_PER_HOUR, SALE_ACCESS_PER_HOUR } from "./sale-access-rules";

/**
 * Server-only. Reenvio manual do acesso a um aluno (Vendas e Utilizadores, pedido do victor 12/12/2026):
 * palavra-passe nova + o email de boas-vindas da compra (club-welcome, passa o SAFE_MODE).
 * Recusa contas da equipa. Limites: 3 por aluno por hora (somando as duas páginas) e 30 por pessoa da equipa.
 * Regista em email_log (kind = logKind) e admin_action_log (actor_id). A palavra-passe nunca sai daqui.
 */
/** Erro com código, para quem chama (ex.: o agente de voz) saber porque falhou sem ler a mensagem. */
export class AccessResendError extends Error {
  constructor(public code: "team_account" | "user_limit" | "actor_limit" | "password_failed" | "email_failed", message: string) { super(message); }
}

export async function resendAccessToUser(input: {
  /** Quem pediu; null = agente de voz (sem pessoa da equipa, sem limite por pessoa). */
  actorId: string | null; actorEmail?: string; userId: string; email: string; name: string | null;
  logKind: "sale_access_resend" | "member_access_resend" | "voice_access_resend"; ref: string; action: string; extra?: Record<string, unknown>;
}): Promise<{ email: string }> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [byUser, byActor, roles, agent] = await Promise.all([
    db.from("email_log").select("id", { count: "exact", head: true }).in("kind", ["sale_access_resend", "member_access_resend", "voice_access_resend"]).eq("user_id", input.userId).eq("status", "sent").gte("sent_at", since),
    input.actorId
      ? db.from("admin_action_log").select("id", { count: "exact", head: true }).in("action", ["sale.resend_access", "member.resend_access"]).eq("actor_id", input.actorId).gte("created_at", since)
      : Promise.resolve({ count: 0 }),
    db.from("user_roles").select("role").eq("user_id", input.userId),
    db.from("support_agents" as never).select("user_id").eq("user_id", input.userId).eq("active", true).maybeSingle(),
  ]);
  if (roles.data?.some(r => r.role !== "user") || agent.data) throw new AccessResendError("team_account", "Esta conta é da equipa: a palavra-passe não muda por aqui.");
  if ((byUser.count ?? 0) >= SALE_ACCESS_PER_HOUR) throw new AccessResendError("user_limit", `Já reenviaste o acesso a este aluno ${SALE_ACCESS_PER_HOUR} vezes na última hora. Espera um pouco.`);
  if ((byActor.count ?? 0) >= SALE_ACCESS_ACTOR_PER_HOUR) throw new AccessResendError("actor_limit", "Chegaste ao limite de reenvios por hora. Espera um pouco.");

  let name = input.name;
  if (!name) {
    const { data: prof } = await db.from("profiles").select("display_name").eq("id", input.userId).maybeSingle();
    name = prof?.display_name ?? null;
  }
  const { resetMemberPassword, sendNewMemberAccess } = await import("@/lib/member-onboarding.server");
  const password = await resetMemberPassword(db, input.userId).catch(() => { throw new AccessResendError("password_failed", "Não foi possível criar uma palavra-passe nova. Tenta outra vez."); });
  let sent = false;
  let failure: string | null = null;
  try {
    const result = await sendNewMemberAccess({
      email: input.email, name, password, eventId: `${input.logKind}-${input.userId}-${Date.now()}`,
      accessDescription: "Voltámos a enviar-te os teus dados de acesso ao MM Club, com uma palavra-passe nova (a anterior deixou de funcionar).",
    });
    sent = result.sent;
    if (!sent) failure = "suppressed";
  } catch (e) {
    failure = e instanceof Error ? e.message.slice(0, 300) : "erro";
    console.error(`[${input.action}] falha no envio`, input.userId);
  }
  await Promise.all([
    db.from("email_log").insert({ kind: input.logKind, ref: input.ref, recipient: input.email, user_id: input.userId, status: sent ? "sent" : "failed", error: failure }),
    db.from("admin_action_log").insert({ actor_id: input.actorId, actor_email: input.actorEmail ?? null, action: input.action, entity_type: "user", entity_id: input.userId, after: { email: input.email, sent, password_reset: true, ...input.extra } as never }),
  ]);
  if (!sent) throw new AccessResendError("email_failed", "A palavra-passe foi renovada, mas o email não saiu. Tenta outra vez daqui a pouco.");
  return { email: input.email };
}
