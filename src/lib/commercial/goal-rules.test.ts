import { describe, expect, it } from "vitest";
import { activeGoalTier, DEFAULT_MONTHLY_GOAL_EUR_CENTS, goalTiers, monthlyGoalEurCents, monthlyWindow, summarizeGoal } from "./goal-rules";

describe("meta do mês", () => {
  it("tem 20.000 € de objetivo em novembro de 2026", () => {
    expect(monthlyGoalEurCents("2026-11")).toBe(2_000_000);
  });

  it("aplica o objetivo por omissão aos meses sem objetivo próprio", () => {
    expect(monthlyGoalEurCents("2026-12")).toBe(DEFAULT_MONTHLY_GOAL_EUR_CENTS);
    expect(DEFAULT_MONTHLY_GOAL_EUR_CENTS).toBe(2_000_000);
  });

  it("usa o mês de Lisboa com as fronteiras do mês", () => {
    const november = monthlyWindow(new Date("2026-11-06T12:30:00Z"));
    expect(november.monthKey).toBe("2026-11");
    expect(november.startIso).toBe("2026-11-01T00:00:00.000Z");
    expect(november.endIso).toBe("2026-12-01T00:00:00.000Z");
  });

  it("muda de mês à meia-noite de Lisboa, não à de UTC", () => {
    const july = monthlyWindow(new Date("2026-06-30T23:30:00Z"));
    expect(july.monthKey).toBe("2026-07");
    expect(july.startIso).toBe("2026-06-30T23:00:00.000Z");
    expect(july.endIso).toBe("2026-07-31T23:00:00.000Z");
  });

  it("mostra 22% e faltam 15.562 € com 4.438 € de 20.000 €", () => {
    expect(summarizeGoal(443_800, 2_000_000)).toEqual({ percent: 22, remainingCents: 1_556_200, reached: false });
  });

  it("dá a meta como atingida sem passar dos 100%", () => {
    expect(summarizeGoal(2_000_000, 2_000_000)).toEqual({ percent: 100, remainingCents: 0, reached: true });
    expect(summarizeGoal(2_500_000, 2_000_000)).toEqual({ percent: 100, remainingCents: 0, reached: true });
  });

  it("começa em 0% com zero vendas", () => {
    expect(summarizeGoal(0, 2_000_000)).toEqual({ percent: 0, remainingCents: 2_000_000, reached: false });
  });

  it("builds the three monthly goal tiers from the base goal and picks the one in play", () => {
    const tiers = goalTiers(1_000_000);
    expect(tiers).toEqual([1_000_000, 1_200_000, 1_500_000]);
    expect(goalTiers(0)).toEqual([]);
    expect(activeGoalTier(399_400, tiers)).toEqual({ index: 0, goalCents: 1_000_000 });
    expect(activeGoalTier(1_000_000, tiers)).toEqual({ index: 1, goalCents: 1_200_000 });
    expect(activeGoalTier(1_350_000, tiers)).toEqual({ index: 2, goalCents: 1_500_000 });
    expect(activeGoalTier(2_000_000, tiers)).toEqual({ index: 2, goalCents: 1_500_000 });
    expect(activeGoalTier(500, [])).toEqual({ index: 0, goalCents: 0 });
  });
});
