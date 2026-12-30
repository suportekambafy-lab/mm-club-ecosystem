import { describe, expect, it } from "vitest";
import { answeredOutcome, canCloseDay, lisbonDayOf } from "./day-close-rules";

describe("fecho do dia", () => {
  const calls = { calls: 3, held: 2, noShow: 0, pending: 1, upcoming: 0 };
  it("closer com calls sem resultado não fecha o dia", () => {
    expect(canCloseDay("closer", calls).ok).toBe(false);
    expect(canCloseDay("closer", calls).reason).toContain("1 call");
    expect(canCloseDay("closer", { ...calls, pending: 0 })).toEqual({ ok: true, reason: null });
  });
  it("calls por acontecer não impedem o fecho", () => {
    expect(canCloseDay("closer", { ...calls, pending: 0, upcoming: 2 }).ok).toBe(true);
  });
  it("SDR fecha sempre", () => {
    expect(canCloseDay("sdr", calls).ok).toBe(true);
  });
  it("atendeu conta como ligação atendida", () => {
    expect(answeredOutcome("atendeu")).toBe(true);
    expect(answeredOutcome("nao_atendeu")).toBe(false);
  });
  it("dia de Lisboa", () => {
    expect(lisbonDayOf(new Date("2026-12-11T23:30:00.000Z"))).toBe("2026-12-11");
  });
});
