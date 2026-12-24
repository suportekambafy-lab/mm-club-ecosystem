import { describe, expect, it } from "vitest";
import {
  costActiveIn,
  costMonthlyEur,
  installmentsDue,
  lastDayOfMonth,
  managerScale,
  nextBilling,
  parseEcb,
  salaryFor,
  scaleBase,
  summarizeYear,
  toEurCents,
  type DueSub,
  type FixedCost,
  type Salary,
} from "./finance-rules";
import { isPartnerClaims } from "./super-admin";

const rates = { BRL: 6.0685, USD: 1.1 };
const cost = (c: Partial<FixedCost>): FixedCost => ({
  id: "c",
  name: "x",
  amount_cents: 12_000,
  currency: "EUR",
  period: "mes",
  category: "Outros",
  billing_day: null,
  payment_method: null,
  starts_on: null,
  ended_on: null,
  ...c,
});

describe("financeiro do Comercial", () => {
  it("converte reais em euros e recusa sem cotação", () => {
    expect(toEurCents(200_000, "BRL", rates)).toBe(32_957);
    expect(toEurCents(500, "EUR", rates)).toBe(500);
    expect(() => toEurCents(500, "USD", { BRL: 6, USD: 0 })).toThrow();
  });
  it("escala do gestor por faixas", () => {
    expect(managerScale(724_811)).toEqual({ percent: 4, cents: 28_992 });
    expect(managerScale(349_999)).toEqual({ percent: 0, cents: 0 });
    expect(managerScale(350_000).percent).toBe(2);
    expect(managerScale(900_000).percent).toBe(5);
  });
  it("a base da escala não conta as vendas do gestor nem as dos fundadores", () => {
    const e = [
      { cents: 100, sellerId: "g" },
      { cents: 200, sellerId: "f" },
      { cents: 300, sellerId: "c" },
      { cents: 50, sellerId: null },
    ];
    expect(scaleBase(e, "g", new Set(["f"]))).toBe(350);
  });
  it("vale o fixo mais recente que já começou", () => {
    const s = (id: string, starts_on: string, ends_on: string | null = null): Salary => ({
      id,
      user_id: "u",
      amount_cents: 1,
      currency: "BRL",
      starts_on,
      ends_on,
      note: null,
    });
    const list = [s("a", "2026-11-01", "2026-12-09"), s("b", "2026-12-10")];
    expect(salaryFor(list, "u", "2026-11")?.id).toBe("a");
    expect(salaryFor(list, "u", "2026-12")?.id).toBe("b");
    expect(salaryFor(list, "u", "2026-10")).toBeNull();
    expect(salaryFor([s("a", "2026-11-01", "2026-12-09")], "u", "2026-12")).toBeNull();
  });
  it("custos: anuais contam 1/12 e só nos meses ativos", () => {
    expect(costMonthlyEur(cost({ period: "ano" }), rates)).toBe(1000);
    const c = cost({ starts_on: "2026-11-01", ended_on: "2026-12-22" });
    expect(["2026-10", "2026-11", "2026-12", "2027-01"].map((m) => costActiveIn(c, m))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(costActiveIn(cost({}), "2025-01")).toBe(true);
  });
  it("próxima cobrança", () => {
    expect(nextBilling(cost({ billing_day: 5 }), "2026-12-22")).toBe("2027-01-05");
    expect(nextBilling(cost({ billing_day: 31 }), "2027-02-10")).toBe("2027-02-28");
    expect(
      nextBilling(cost({ billing_day: 3, period: "ano", starts_on: "2026-03-01" }), "2026-12-22"),
    ).toBe("2027-03-03");
    expect(nextBilling(cost({}), "2026-12-22")).toBeNull();
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29");
  });
  it("parcelas: vencidas e por vencer", () => {
    const s: DueSub = {
      status: "active",
      amountCents: 100,
      totalCents: 400,
      totalCycles: 4,
      schedule: null,
      chargesCount: 1,
      interval: "month",
      intervalCount: 1,
      nextChargeAt: "2026-12-30T10:00:00Z",
      startedAt: "2026-11-30T10:00:00Z",
    };
    const now = new Date("2026-12-22T12:00:00Z");
    expect(installmentsDue(s, now)).toEqual({ overdueCents: 0, upcomingCents: 300 });
    expect(
      installmentsDue({ ...s, status: "past_due", nextChargeAt: "2026-12-23T10:00:00Z" }, now),
    ).toEqual({ overdueCents: 100, upcomingCents: 200 });
    // À mão, em atraso há dois meses e sem próxima data.
    expect(
      installmentsDue(
        { ...s, status: "past_due", nextChargeAt: null, startedAt: "2026-10-15T10:00:00Z" },
        now,
      ),
    ).toEqual({ overdueCents: 200, upcomingCents: 100 });
    expect(installmentsDue({ ...s, totalCycles: null, totalCents: null }, now)).toEqual({
      overdueCents: 0,
      upcomingCents: 100,
    });
    expect(
      installmentsDue(
        {
          ...s,
          totalCycles: null,
          totalCents: null,
          status: "past_due",
          nextChargeAt: null,
          startedAt: null,
        },
        now,
      ),
    ).toEqual({ overdueCents: 100, upcomingCents: 0 });
    expect(installmentsDue({ ...s, chargesCount: 4 }, now)).toEqual({
      overdueCents: 0,
      upcomingCents: 0,
    });
    expect(installmentsDue({ ...s, status: "cancelled" }, now)).toEqual({
      overdueCents: 0,
      upcomingCents: 0,
    });
  });
  it("resumo do ano: média só dos meses fechados desde a primeira venda", () => {
    const m = (
      monthKey: string,
      sales: number,
      grossCents: number,
      netCents: number,
      recurringCents = 0,
    ) => ({ monthKey, sales, grossCents, netCents, recurringCents, goalCents: 1000 });
    expect(
      summarizeYear(
        [
          m("2026-09", 0, 0, 0),
          m("2026-10", 2, 1000, 600, 400),
          m("2026-11", 3, 2000, 900),
          m("2026-12", 1, 500, 500),
        ],
        "2026-12",
      ),
    ).toEqual({
      grossCents: 3500,
      netCents: 2000,
      netPercent: 57,
      averageCents: 1500,
      closedMonths: 2,
      goalsHit: 1,
      best: { monthKey: "2026-11", grossCents: 2000 },
    });
  });
  it("resumo do ano: a prestação soma no mês, mas não repete a venda do mesmo ano no total", () => {
    const base = { sales: 1, netCents: 0, goalCents: 0 };
    const s = summarizeYear(
      [
        { ...base, monthKey: "2026-11", grossCents: 99700, recurringCents: 0 },
        { ...base, monthKey: "2026-12", grossCents: 50000 + 33233, laterCents: 33233, recurringCents: 33233 },
      ],
      "2026-12",
    );
    expect(s.grossCents).toBe(99700 + 50000);
  });
  it("lê a cotação do BCE", () => {
    expect(
      parseEcb(
        `<Cube time='2026-12-22'><Cube currency='USD' rate='1.1'/><Cube currency='BRL' rate='6.0685'/></Cube>`,
      ),
    ).toEqual({ rates, date: "2026-12-22" });
    expect(parseEcb("<html>erro</html>")).toBeNull();
  });
  it("só o fundador e os sócios; o gestor não", () => {
    expect(
      isPartnerClaims({ app_metadata: { commercial_manager: true, commercial_partner: true } }),
    ).toBe(true);
    expect(isPartnerClaims({ app_metadata: { commercial_manager: true } })).toBe(false);
    expect(isPartnerClaims({ app_metadata: { commercial_partner: true } })).toBe(false);
    expect(isPartnerClaims(null)).toBe(false);
  });
});
