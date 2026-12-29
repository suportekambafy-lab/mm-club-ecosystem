import { activeGoalTier, goalTiers } from "../goal-rules";
import { zoneAt } from "./map";

export const NEAR_TILES = 7;
type At = { x: number; y: number };
/** Está comigo: na mesma sala, ou por perto numa zona aberta. Na sala de foco ninguém está com ninguém. */
export function isWithMe(me: At, other: At): boolean {
  const a = zoneAt(me.x, me.y),
    b = zoneAt(other.x, other.y);
  if (a.voice === "silencio" || b.voice === "silencio") return false;
  if (a.voice === "sala" || b.voice === "sala") return a.id === b.id;
  return Math.hypot(me.x - other.x, me.y - other.y) <= NEAR_TILES;
}

/** Aceita o link do Google Meet como as pessoas o copiam, ou só o código. Devolve o link limpo, ou null. */
export function meetLink(text: string): string | null {
  const m =
    /^(?:(?:https?:\/\/)?meet\.google\.com\/)?([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[/?#].*)?$/i.exec(
      text.trim(),
    );
  return m ? `https://meet.google.com/${m[1].toLowerCase()}` : null;
}

export const STATUSES = ["disponivel", "call", "ocupado", "almoco", "ausente"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_INFO: Record<Status, { label: string; color: string }> = {
  disponivel: { label: "Disponível", color: "#2fa866" },
  call: { label: "Em call", color: "#d64545" },
  ocupado: { label: "Ocupado", color: "#d64545" },
  almoco: { label: "Almoço", color: "#e09a2b" },
  ausente: { label: "Ausente", color: "#8b97a3" },
};
/** Em call, ocupado ou na sala de foco não chegam sons nem chamadas. */
export const canBeCalled = (status: Status, zoneId: string, inMeet = false) =>
  status === "disponivel" && zoneId !== "foco" && !inMeet;
/** O sino e os toques calam-se nas mesmas alturas, e num Meet, para não entrarem pelo microfone; ao almoço ou ausente continuam a ouvir-se. */
export const canHearSounds = (status: Status, zoneId: string, inMeet = false) =>
  !inMeet && status !== "call" && status !== "ocupado" && zoneId !== "foco";
export const STATUS_MESSAGE_MAX = 60;

export type GoalView = {
  percent: number;
  tier: number;
  tiers: number;
  missingPercent: number;
  steps: { reached: boolean; active: boolean; cents?: number }[];
  money?: {
    revenueCents: number;
    goalCents: number;
    missingCents: number;
    perDayCents: number;
    sales: number;
  };
};
/**
 * Meta do mês tal como cada pessoa a pode ver. Os euros só existem na resposta de quem tem acesso total:
 * corre no servidor, e o navegador da equipa nunca os recebe.
 */
export function goalView(input: {
  revenueCents: number;
  baseGoalCents: number;
  sales: number;
  daysLeft: number;
  full: boolean;
}): GoalView {
  const tiers = goalTiers(input.baseGoalCents);
  const { index, goalCents } = activeGoalTier(input.revenueCents, tiers);
  const percent = goalCents ? Math.min(100, Math.floor((input.revenueCents / goalCents) * 100)) : 0;
  const missingCents = Math.max(0, goalCents - input.revenueCents);
  return {
    percent,
    tier: index + 1,
    tiers: tiers.length,
    missingPercent: 100 - percent,
    steps: tiers.map((cents, i) => ({
      reached: input.revenueCents >= cents,
      active: i === index,
      ...(input.full ? { cents } : {}),
    })),
    ...(input.full
      ? {
          money: {
            revenueCents: input.revenueCents,
            goalCents,
            missingCents,
            perDayCents: Math.ceil(missingCents / Math.max(1, input.daysLeft)),
            sales: input.sales,
          },
        }
      : {}),
  };
}
