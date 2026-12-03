/**
 * "Estamos AO VIVO" — aviso automático quando o host entra em direto.
 * Server-only. Vai para todos os alunos com conta confirmada, passa o SAFE_MODE
 * (pedido do victor, 3/12) e cada pessoa recebe-o uma só vez por live
 * (email_log, kind "live_started"). Usa o mesmo envio dos avisos manuais.
 */
export async function sendLiveStartEmails(liveId: string) {
  const { sendLiveAnnouncement } = await import("@/lib/live-announce.server");
  const r = await sendLiveAnnouncement({ liveId, deliverInSafeMode: true, notice: "live" });
  console.log("[live-start-email]", { liveId, ...r });
  return { sent: r.sent, skipped: r.skipped, failed: r.failed };
}
