import { describe, expect, it } from "vitest";
import { buildDashboard, daysBetween, formatWait, type DashMessage } from "./support-dashboard";

const range = { fromIso: "2026-11-29T00:00:00.000Z", toIso: "2026-11-30T00:00:00.000Z" };
const m = (thread_id: string, role: string, created_at: string, sender_id: string | null = null): DashMessage => ({ thread_id, role, created_at, sender_id });

describe("buildDashboard", () => {
  it("classifica quem respondeu primeiro e calcula a espera da equipa", () => {
    const d = buildDashboard(
      [
        m("a", "user", "2026-11-29T10:00:00Z"),
        m("a", "agent", "2026-11-29T10:00:40Z", "bruno"),
        m("b", "user", "2026-11-29T11:00:00Z"),
        m("b", "assistant", "2026-11-29T11:01:30Z"),
        m("b", "agent", "2026-11-29T11:05:00Z", "carla"),
        m("c", "user", "2026-11-29T12:00:00Z"),
        m("c", "assistant", "2026-11-29T12:00:05Z"),
        m("d", "user", "2026-11-29T13:00:00Z"),
        m("e", "assistant", "2026-11-29T13:00:00Z"),
      ],
      range,
      "hour",
    );
    expect(d.conversations).toBe(4);
    expect(d.answeredByTeam).toBe(2);
    expect(d.teamFirst).toBe(1);
    expect(d.teamFast).toBe(1);
    expect(d.aiThenTeam).toBe(1);
    expect(d.aiOnly).toBe(1);
    expect(d.noReply).toBe(1);
    expect(d.avgTeamReplySec).toBe(170);
    expect(d.buckets).toHaveLength(24);
    expect(d.buckets[10].team).toBe(1);
    expect(d.buckets[12].ai).toBe(1);
    expect(d.agents.find((a) => a.agentId === "bruno")?.avgFirstReplySec).toBe(40);
    expect(d.agents.find((a) => a.agentId === "carla")?.avgFirstReplySec).toBeNull();
  });

  it("agrupa por dia em Lisboa", () => {
    const d = buildDashboard([m("a", "user", "2026-11-28T23:30:00Z")], { fromIso: "2026-11-27T00:00:00Z", toIso: "2026-11-30T00:00:00Z" }, "day");
    expect(d.buckets.map((b) => b.key)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
    expect(d.buckets[1].waiting).toBe(1);
  });
});

describe("formatWait", () => {
  it("escreve em minutos e segundos", () => {
    expect(formatWait(45)).toBe("45 s");
    expect(formatWait(100)).toBe("1 min 40 s");
    expect(formatWait(7500)).toBe("2 h 5 min");
    expect(formatWait(null)).toBe("—");
  });
});

it("daysBetween conta cada dia uma vez", () => {
  expect(daysBetween("2026-11-29T00:00:00Z", "2026-11-30T00:00:00Z")).toEqual(["2026-11-29"]);
});
