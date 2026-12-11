import { describe, expect, it } from "vitest";
import { callResult, callTotals, campaignStats, lostReasons, personStats, toExcelCsv, withCommercialSales } from "./performance-rules";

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

describe("calls com a mesma regra em todo o Comercial", () => {
  const now = Date.parse("2026-12-11T14:00:00.000Z");
  it("separa por acontecer de sem resultado pela hora da call", () => {
    expect(callResult({ call_outcome: null, status: "call_marcada", call_scheduled_at: "2026-12-12T10:00:00.000Z" }, now)).toBe("upcoming");
    expect(callResult({ call_outcome: null, status: "call_marcada", call_scheduled_at: "2026-12-10T10:00:00.000Z" }, now)).toBe("pending");
    expect(callResult({ call_outcome: null, status: "fechou", call_scheduled_at: "2026-12-10T10:00:00.000Z" }, now)).toBe("held");
  });
  it("os totais somam sempre o número de calls", () => {
    const t = callTotals([
      { call_outcome: "realizada", status: "call_marcada", call_scheduled_at: "2026-12-09T10:00:00.000Z" },
      { call_outcome: "faltou", status: "call_marcada", call_scheduled_at: "2026-12-09T11:00:00.000Z" },
      { call_outcome: null, status: "call_marcada", call_scheduled_at: "2026-12-09T12:00:00.000Z" },
      { call_outcome: null, status: "call_marcada", call_scheduled_at: "2026-12-20T12:00:00.000Z" },
    ], now);
    expect(t).toEqual({ calls: 4, held: 1, noShow: 1, rescheduled: 0, pending: 1, upcoming: 1 });
    expect(t.held + t.noShow + t.rescheduled + t.pending + t.upcoming).toBe(t.calls);
  });
  it("vendas por pessoa vêm das vendas do Comercial, incluindo as que não têm closer", () => {
    const stats = personStats([lead({ call_outcome: "realizada" }), lead({ call_outcome: "realizada", status: "fechou", sale_amount_cents: 35000 })], "responsavel_id", now);
    const out = withCommercialSales(stats, [{ personId: "victor", cents: 100000 }, { personId: "aquila", cents: 60000 }, { personId: null, cents: 70000 }], true);
    expect(out.map(s => [s.id, s.sales, s.revenueCents])).toEqual([["victor", 1, 100000], [null, 1, 70000], ["aquila", 1, 60000]]);
    expect(out[0].closeRate).toBe(0.5);
    expect(out.reduce((t, s) => t + s.revenueCents, 0)).toBe(230000);
    expect(withCommercialSales(stats, [{ personId: null, cents: 70000 }], false).some(s => s.id === null)).toBe(false);
  });
});

