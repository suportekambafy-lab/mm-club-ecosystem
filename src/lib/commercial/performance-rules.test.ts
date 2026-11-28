import { describe, expect, it } from "vitest";
import { campaignStats, lostReasons, personStats, toExcelCsv } from "./performance-rules";

const lead = (o: Partial<Parameters<typeof personStats>[0][number]>) => ({ call_scheduled_by: "lysa", responsavel_id: "victor", call_outcome: null, status: "call_marcada", sale_amount_cents: null, ...o });

describe("performance", () => {
  it("computes show and close rates per closer", () => {
    const [v] = personStats([
      lead({ status: "fechou", sale_amount_cents: 70000 }),
      lead({ call_outcome: "realizada", status: "perdido" }),
      lead({ call_outcome: "faltou" }),
      lead({ call_outcome: "remarcada" }),
      lead({}),
    ], "responsavel_id");
    expect(v).toMatchObject({ id: "victor", calls: 5, held: 2, noShow: 1, rescheduled: 1, pending: 1, sales: 1, revenueCents: 70000 });
    expect(v.showRate).toBeCloseTo(2 / 3);
    expect(v.closeRate).toBe(0.5);
  });

  it("groups campaigns", () => {
    const r = campaignStats([
      { utm_campaign: "bf", utm_source: "fb", call_booked_at: "x", status: "fechou", sale_amount_cents: 100 },
      { utm_campaign: "bf", utm_source: "fb", call_booked_at: null, status: "novo", sale_amount_cents: null },
      { utm_campaign: null, utm_source: null, call_booked_at: null, status: "novo", sale_amount_cents: null },
    ]);
    expect(r[0]).toMatchObject({ campaign: "bf", leads: 2, calls: 1, sales: 1, revenueCents: 100, callRate: 0.5 });
    expect(r[1].campaign).toBe("Sem campanha");
  });

  it("counts lost reasons and builds a safe Excel CSV", () => {
    expect(lostReasons([{ lost_reason: "A" }, { lost_reason: "A" }, { lost_reason: null }])[0]).toEqual({ reason: "A", count: 2 });
    expect(toExcelCsv([["a;b", "=1+1"], [1, 2]])).toBe('﻿"a;b";\'=1+1\r\n1;2');
  });
});
