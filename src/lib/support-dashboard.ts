/**
 * Painel do atendimento: números calculados a partir das mensagens do período.
 *
 * Uma "conversa" no período = uma conversa com pelo menos uma mensagem do
 * membro no período; começa na primeira dessas mensagens. Quem respondeu
 * primeiro diz se foi a equipa (dentro de 90 s ou não) ou a IA.
 */
import { AI_FALLBACK_SECONDS } from "@/lib/support-routing";

export type DashMessage = {
  thread_id: string;
  role: string;
  created_at: string;
  sender_id: string | null;
};

export type DashBucket = { key: string; label: string; team: number; ai: number; waiting: number };

export type DashAgentStat = {
  agentId: string;
  conversations: number;
  messages: number;
  avgFirstReplySec: number | null;
};

export type SupportDashboard = {
  conversations: number;
  /** Conversas em que a equipa respondeu (em algum momento). */
  answeredByTeam: number;
  /** A primeira resposta foi da equipa. */
  teamFirst: number;
  /** A primeira resposta foi da equipa, dentro dos 90 s. */
  teamFast: number;
  aiThenTeam: number;
  aiOnly: number;
  noReply: number;
  avgTeamReplySec: number | null;
  buckets: DashBucket[];
  agents: DashAgentStat[];
};

const TZ = "Europe/Lisbon";

function lisbonDay(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ });
}
function lisbonHour(iso: string): number {
  return Number(
    new Date(iso).toLocaleString("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }),
  ) % 24;
}

/** Lista de dias (AAAA-MM-DD, Lisboa) entre dois instantes, [from, to). */
export function daysBetween(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  const end = Date.parse(toIso);
  // Ao meio-dia de cada dia evita saltos de hora de verão.
  let t = Date.parse(fromIso) + 12 * 3600_000;
  while (t < end) {
    const d = lisbonDay(new Date(t).toISOString());
    if (out.at(-1) !== d) out.push(d);
    t += 24 * 3600_000;
  }
  return out;
}

export function buildDashboard(
  messages: DashMessage[],
  range: { fromIso: string; toIso: string },
  by: "hour" | "day",
): SupportDashboard {
  const sorted = [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const byThread = new Map<string, DashMessage[]>();
  for (const m of sorted) {
    const list = byThread.get(m.thread_id);
    if (list) list.push(m);
    else byThread.set(m.thread_id, [m]);
  }

  const buckets: DashBucket[] =
    by === "hour"
      ? Array.from({ length: 24 }, (_, h) => ({
          key: String(h),
          label: `${String(h).padStart(2, "0")}h`,
          team: 0,
          ai: 0,
          waiting: 0,
        }))
      : daysBetween(range.fromIso, range.toIso).map((d) => ({
          key: d,
          label: d,
          team: 0,
          ai: 0,
          waiting: 0,
        }));
  const bucketIndex = new Map(buckets.map((b, i) => [b.key, i]));

  const agents = new Map<string, { threads: Set<string>; messages: number; firstReplies: number[] }>();
  const agentOf = (id: string) => {
    let a = agents.get(id);
    if (!a) agents.set(id, (a = { threads: new Set(), messages: 0, firstReplies: [] }));
    return a;
  };

  let conversations = 0,
    answeredByTeam = 0,
    teamFirst = 0,
    teamFast = 0,
    aiThenTeam = 0,
    aiOnly = 0,
    noReply = 0;
  const teamWaits: number[] = [];

  for (const [threadId, list] of byThread) {
    for (const m of list) {
      if (m.role === "agent" && m.sender_id) {
        const a = agentOf(m.sender_id);
        a.messages += 1;
        a.threads.add(threadId);
      }
    }
    const startIdx = list.findIndex((m) => m.role === "user");
    if (startIdx < 0) continue;
    conversations += 1;
    const start = list[startIdx];
    const after = list.slice(startIdx + 1);
    const firstReply = after.find((m) => m.role === "agent" || m.role === "assistant");
    const firstAgent = after.find((m) => m.role === "agent");
    const key = by === "hour" ? String(lisbonHour(start.created_at)) : lisbonDay(start.created_at);
    const b = buckets[bucketIndex.get(key) ?? -1];

    if (firstAgent) {
      answeredByTeam += 1;
      const wait = (Date.parse(firstAgent.created_at) - Date.parse(start.created_at)) / 1000;
      teamWaits.push(wait);
      if (firstReply?.role === "agent") {
        teamFirst += 1;
        if (wait <= AI_FALLBACK_SECONDS) teamFast += 1;
        if (firstAgent.sender_id) agentOf(firstAgent.sender_id).firstReplies.push(wait);
      } else aiThenTeam += 1;
      if (b) b.team += 1;
    } else if (firstReply) {
      aiOnly += 1;
      if (b) b.ai += 1;
    } else {
      noReply += 1;
      if (b) b.waiting += 1;
    }
  }

  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
  return {
    conversations,
    answeredByTeam,
    teamFirst,
    teamFast,
    aiThenTeam,
    aiOnly,
    noReply,
    avgTeamReplySec: avg(teamWaits),
    buckets,
    agents: [...agents.entries()]
      .map(([agentId, a]) => ({
        agentId,
        conversations: a.threads.size,
        messages: a.messages,
        avgFirstReplySec: avg(a.firstReplies),
      }))
      .sort((x, y) => y.conversations - x.conversations),
  };
}

/** "1 min 40 s", "45 s", "2 h 5 min". */
export function formatWait(sec: number | null): string {
  if (sec == null) return "—";
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
