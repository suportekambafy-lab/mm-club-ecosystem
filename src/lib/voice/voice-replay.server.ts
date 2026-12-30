/**
 * Server-only. Jade (agente de voz ElevenLabs): enviar o replay do workshop Marca Milionária por
 * email durante a chamada (pedido do victor, 14/12/2026). Usa o mesmo envio Resend do resto do
 * site (geral@mmclub.pt). Nunca regista o token; nos registos o email vai sempre mascarado.
 */
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  REPLAY_PER_EMAIL_PER_DAY, buildReplayEmail, maskEmail, replayDecision, type ReplayStatus,
} from "./voice-replay-rules";

const LOG_ACTION = "voice.replay_request";
const EMAIL_KIND = "voice_replay";

/** Regista o pedido: só estado, email mascarado e data/hora (automática). */
export async function logReplayRequest(input: { email: string | null; estado: ReplayStatus; detalhe?: string }): Promise<void> {
  const masked = maskEmail(input.email);
  const extra = input.detalhe ? ` detalhe=${input.detalhe}` : "";
  console.log(`[voice.enviar-replay] ${new Date().toISOString()} email=${masked} estado=${input.estado}${extra}`);
  const { error } = await db.from("admin_action_log").insert({
    actor_id: null, actor_email: "agente-voz-jade", action: LOG_ACTION, entity_type: "voice_request",
    entity_id: masked, result: input.estado, after: { email: masked, estado: input.estado },
  });
  if (error) console.error("[voice.enviar-replay] falha ao registar o pedido");
}

/** Lê os contadores e decide se pode enviar (lança erro se não conseguir ler a base). */
async function decide(email: string): Promise<"enviar" | "ja_enviado" | "limite"> {
  const now = Date.now();
  const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const [requests, sent] = await Promise.all([
    db.from("admin_action_log").select("id", { count: "exact", head: true })
      .eq("action", LOG_ACTION).gte("created_at", hourAgo),
    db.from("email_log").select("sent_at")
      .eq("kind", EMAIL_KIND).eq("recipient", email).eq("status", "sent").gte("sent_at", dayAgo)
      .order("sent_at", { ascending: false }).limit(REPLAY_PER_EMAIL_PER_DAY + 1),
  ]);
  if (requests.error || sent.error) throw new Error("replay_limit_read_failed");
  const rows = (sent.data ?? []) as { sent_at: string | null }[];
  const last = rows[0]?.sent_at ? Date.parse(rows[0].sent_at) : null;
  return replayDecision({ requestsLastHour: requests.count ?? 0, sentToEmailLastDay: rows.length, lastSentAt: last }, now);
}

/** Envia o replay e devolve só o estado. */
export async function sendReplayForVoice(input: { email: string; name: string; replayUrl: string }): Promise<ReplayStatus> {
  const decision = await decide(input.email);
  if (decision === "limite") return "limite";
  // Mesmo email há menos de 5 minutos: não envia outra vez, mas o email já seguiu.
  if (decision === "ja_enviado") return "enviado";

  const { subject, html, text } = buildReplayEmail(input.name, input.replayUrl);
  const { sendEmail } = await import("@/lib/email.server");
  const res = await sendEmail({
    to: input.email, subject, html, text, kind: EMAIL_KIND, ref: "voice:replay-workshop",
    // Um único email pedido pela própria pessoa ao telefone: passa o SAFE_MODE, como o do suporte.
    deliverInSafeMode: true,
  });
  if (!res.sent) {
    console.error(`[voice.enviar-replay] envio falhou email=${maskEmail(input.email)} motivo=${res.error ?? (res.skipped ? "retido" : "desconhecido")}`);
    return "erro";
  }
  return "enviado";
}
