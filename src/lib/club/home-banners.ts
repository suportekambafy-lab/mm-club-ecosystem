/** Regras dos banners do Início (sem React, para poderem ser testadas). */

const DAY_MS = 86_400_000;

/** Saudação pela hora de Lisboa. */
export function greetingFor(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Europe/Lisbon",
    }).format(now),
  );
  if (hour < 5) return "Boa noite";
  if (hour < 13) return "Bom dia";
  return hour < 20 ? "Boa tarde" : "Boa noite";
}

/** Conta criada há 14 dias ou menos. */
export function isNewMember(createdAt: string | null | undefined, now = Date.now()): boolean {
  const t = createdAt ? new Date(createdAt).getTime() : NaN;
  return Number.isFinite(t) && now - t <= 14 * DAY_MS;
}

/** Live gravada na última semana. */
export function isNewReplay(startsAt: string, now = Date.now()): boolean {
  return now - new Date(startsAt).getTime() <= 7 * DAY_MS;
}

type ReplayLike = { status: string; recording_video_uid?: string | null };

/** Separa a última live que já tem gravação (vai para o banner) das restantes. */
export function splitReplays<T extends ReplayLike>(replays: T[]): { latest: T | null; rest: T[] } {
  const latest = replays.find((l) => l.status === "published" || !!l.recording_video_uid) ?? null;
  return { latest, rest: replays.filter((l) => l !== latest) };
}
