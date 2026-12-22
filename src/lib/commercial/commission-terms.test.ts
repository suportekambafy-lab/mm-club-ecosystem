import { describe, expect, it } from "vitest";
import {
  commissionWith,
  liveRule,
  ruleOn,
  totalCommissions,
  totalOn,
  EDA_ID,
  withEda,
  type RatePeriod,
} from "./commission-terms";
import type { CommissionRule } from "./commission-rules";
import { installmentCommissions } from "./installment-commission-rules";

const pct = (bp: number, currency: "EUR" | "BRL" = "EUR"): CommissionRule => ({
  kind: "percent",
  percentBp: bp,
  fixedCents: null,
  currency,
});
// O caso pedido: 10% até 5 de dezembro, 5% a partir de dia 6.
const periods: RatePeriod[] = [
  { userId: "sdr", startsOn: "2026-11-30", rule: pct(1000) },
  { userId: "sdr", startsOn: "2026-12-06", rule: pct(500) },
];
const sale = (at: string, override: Partial<{ percentBp: number | null }> | null = null) =>
  commissionWith(
    {
      userId: "sdr",
      at,
      baseCents: 100_000,
      recorded: { cents: 777, currency: "EUR" },
      override: override && {
        entryKey: "k",
        userId: "sdr",
        sourceMonth: "2026-11",
        payMonth: "2026-12",
        percentBp: null,
        ...override,
      },
    },
    periods,
    6,
  );

describe("condições de comissão", () => {
  it("usa a taxa do dia da venda, em hora de Lisboa", () => {
    expect(sale("2026-12-05T23:59:00Z").cents).toBe(10_000);
    expect(sale("2026-12-06T00:00:00Z").cents).toBe(5_000);
  });
  it("antes da primeira taxa fica o que estava gravado", () => {
    expect(sale("2026-11-10T12:00:00Z")).toEqual({ cents: 777, currency: "EUR", percentBp: null });
    expect(ruleOn(periods, "outro", "2026-12-10")).toBeNull();
  });
  it("a percentagem própria de uma venda ganha à taxa; sem ela, só muda o mês", () => {
    expect(sale("2026-12-20T12:00:00Z", { percentBp: 1000 }).cents).toBe(10_000);
    expect(sale("2026-12-20T12:00:00Z", { percentBp: 0 }).cents).toBe(0);
    expect(sale("2026-11-30T12:00:00Z", { percentBp: null }).cents).toBe(10_000);
  });
  it("converte para reais quando a pessoa recebe em reais", () => {
    const brl = [{ userId: "sdr", startsOn: "2026-12-01", rule: pct(500, "BRL") }];
    expect(
      commissionWith(
        {
          userId: "sdr",
          at: "2026-12-10T12:00:00Z",
          baseCents: 100_000,
          recorded: { cents: null, currency: null },
          override: null,
        },
        brl,
        6,
      ),
    ).toEqual({ cents: 30_000, currency: "BRL", percentBp: 500 });
  });
  it("prestações: taxa do dia em que foram pagas", () => {
    const charge = (id: string, at: string) => ({
      id,
      subscriptionId: "s",
      at,
      cents: 10_000,
      cycle: 2,
      soldAt: null,
      buyer: null,
      product: null,
      closerId: null,
      sdrId: "sdr",
    });
    expect(
      installmentCommissions(
        [charge("a", "2026-12-02T10:00:00Z"), charge("b", "2026-12-08T10:00:00Z")],
        (id, at) => liveRule(periods, {}, id, at),
        6,
      ).map((c) => c.cents),
    ).toEqual([1000, 500]);
    expect(liveRule([], { sdr: pct(700) }, "sdr", "2026-12-08T10:00:00Z")).toEqual(pct(700));
  });
});

describe("comissão sobre tudo o que é pago no Comercial", () => {
  const totals = [
    { userId: "pablo", startsOn: "2026-12-01", percentBp: 500 },
    { userId: "pablo", startsOn: "2027-01-01", percentBp: null },
  ];
  it("conta cada pagamento de toda a equipa a partir do dia de início", () => {
    const paid = [
      { at: "2026-11-30T12:00:00Z", cents: 100 },
      { at: "2026-12-01T12:00:00Z", cents: 100_000 },
      { at: "2026-12-20T12:00:00Z", cents: 33_233 },
      { at: "2027-01-02T12:00:00Z", cents: 100 },
    ];
    expect(
      totalCommissions(paid, totals).map((c) => [c.userId, c.payment.cents, c.percentBp]),
    ).toEqual([
      ["pablo", 100_000, 500],
      ["pablo", 33_233, 500],
    ]);
  });
  it("sem percentagem sobre o total, a pessoa ganha só nas vendas dela", () => {
    expect(totalOn(totals, "lysa", "2026-12-10")).toBeNull();
    expect(totalOn(totals, "pablo", "2027-01-01")).toBeNull();
    expect(totalOn(totals, "pablo", "2026-12-31")).toBe(500);
  });
});

describe("EDA", () => {
  it("recebe 20% desde 1 de dezembro, até se guardar outra percentagem", () => {
    expect(totalOn(withEda([]), EDA_ID, "2026-11-30")).toBeNull();
    expect(totalOn(withEda([]), EDA_ID, "2026-12-01")).toBe(2000);
    const later = withEda([{ userId: EDA_ID, startsOn: "2027-01-01", percentBp: 1000 }]);
    expect(totalOn(later, EDA_ID, "2026-12-31")).toBe(2000);
    expect(totalOn(later, EDA_ID, "2027-01-01")).toBe(1000);
    const same = withEda([{ userId: EDA_ID, startsOn: "2026-12-01", percentBp: 1500 }]);
    expect(totalOn(same, EDA_ID, "2026-12-10")).toBe(1500);
  });
});
