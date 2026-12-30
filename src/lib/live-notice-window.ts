/**
 * Quando cada aviso de uma live agendada pode ser enviado (datas de Lisboa).
 * - "scheduled": a qualquer momento antes de a live começar.
 * - "tomorrow": só no dia anterior ao da live.
 * - "today": só no próprio dia, antes de a live começar.
 */
export type LiveNotice = "scheduled" | "tomorrow" | "today" | "live";

export const LIVE_NOTICE_KIND: Record<LiveNotice, string> = {
  scheduled: "live_announcement",
  tomorrow: "live_reminder_tomorrow",
  today: "live_reminder_today",
  live: "live_started",
};

export const LIVE_NOTICE_LABEL: Record<LiveNotice, string> = {
  scheduled: "Agendada",
  tomorrow: "Amanhã temos live",
  today: "Hoje temos live",
  live: "Estamos ao vivo",
};

function lisbonDay(d: Date): string {
  // en-CA dá AAAA-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(d);
}

function addDays(day: string, n: number): string {
  const [y, m, dd] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + n, 12));
  return t.toISOString().slice(0, 10);
}

/** null = pode enviar agora; texto = porque não pode. */
export function liveNoticeBlockedReason(
  notice: LiveNotice,
  startsAt: string,
  now = new Date(),
  status?: string,
): string | null {
  if (notice === "live") return status === "live" ? null : "Só disponível enquanto estás ao vivo.";
  if (status && status !== "scheduled") return "Esta live já não está agendada.";
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return "Data da live inválida.";
  if (start.getTime() <= now.getTime()) return "A live já começou.";
  const today = lisbonDay(now);
  const liveDay = lisbonDay(start);
  if (notice === "tomorrow" && addDays(today, 1) !== liveDay) {
    return "O aviso \"Amanhã temos live\" só fica disponível no dia anterior à live.";
  }
  if (notice === "today" && today !== liveDay) {
    return "O aviso \"Hoje temos live\" só fica disponível no dia da live.";
  }
  return null;
}
