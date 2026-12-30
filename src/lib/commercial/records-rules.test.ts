import { describe, expect, it } from "vitest";
import { bestPeriod, biggest, periodKey, rankMonth, type Fact } from "./records-rules";

const sales: Fact[] = [
  { at: "2026-11-19T15:00:00.000Z", who: "ana", value: 70000 },
  { at: "2026-12-04T09:00:00.000Z", who: "ana", value: 70000 },
  { at: "2026-12-04T18:00:00.000Z", who: "rui", value: 100000 },
  { at: "2026-12-10T13:00:00.000Z", who: "ana", value: 49700 },
  { at: "2026-12-10T14:00:00.000Z", who: null, value: 60000 },
];

describe("records rules", () => {
  it("uses Lisbon months and days", () => {
    expect(periodKey("2026-12-31T23:30:00.000Z", "month")).toBe("2026-12");
    expect(periodKey("2026-06-30T23:30:00.000Z", "month")).toBe("2026-07");
    expect(periodKey("2026-12-10T13:00:00.000Z", "day")).toBe("2026-12-10");
  });

  it("finds the best month and day for the team and per person", () => {
    expect(bestPeriod(sales, "month", "sum", false)).toEqual({ who: null, period: "2026-12", value: 279700, count: 4 });
    expect(bestPeriod(sales, "month", "sum", true)).toEqual({ who: "ana", period: "2026-12", value: 119700, count: 2 });
    expect(bestPeriod(sales, "day", "sum", true)).toEqual({ who: "rui", period: "2026-12-04", value: 100000, count: 1 });
    expect(bestPeriod(sales, "month", "count", true)).toEqual({ who: "ana", period: "2026-12", value: 119700, count: 2 });
    expect(bestPeriod([], "month", "sum", false)).toBeNull();
  });

  it("keeps the earliest period on a tie and finds the biggest single sale", () => {
    const tie: Fact[] = [{ at: "2026-11-05T10:00:00.000Z", who: "ana", value: 500 }, { at: "2026-12-05T10:00:00.000Z", who: "rui", value: 500 }];
    expect(bestPeriod(tie, "month", "sum", true)?.who).toBe("ana");
    expect(biggest(sales)).toEqual({ at: "2026-12-04T18:00:00.000Z", who: "rui", value: 100000 });
    expect(biggest([])).toBeNull();
  });

  it("ranks people within one month and leaves out sales without a seller", () => {
    expect(rankMonth(sales, "2026-12", "sum")).toEqual([{ who: "ana", value: 119700, count: 2 }, { who: "rui", value: 100000, count: 1 }]);
    expect(rankMonth(sales, "2026-11", "sum")).toEqual([{ who: "ana", value: 70000, count: 1 }]);
    expect(rankMonth(sales, "2026-10", "sum")).toEqual([]);
  });
});
