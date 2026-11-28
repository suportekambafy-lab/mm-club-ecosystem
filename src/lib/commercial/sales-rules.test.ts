import { describe, expect, it } from "vitest";
import { saleCommissionBrlCents, summarizeSales, type OwnSale } from "./sales-rules";
import { commissionFor, describeRule, parsePercent } from "./commission-rules";

describe("sales commissions", () => {
  it("keeps the legacy rule for people without a configured commission", () => {
    expect(saleCommissionBrlCents(99700)).toBe(15000);
    expect(saleCommissionBrlCents(49700)).toBe(7000);
    expect(saleCommissionBrlCents(99701)).toBeNull();
  });

  it("sums EUR revenue and commissions per currency", () => {
    const base = { nome: "T", sale_closed_at: null, role: "closer" as const };
    const sales: OwnSale[] = [
      { ...base, id: "1", sale_amount_cents: 99700, commission_cents: 15000, commission_currency: "BRL" },
      { ...base, id: "2", sale_amount_cents: 70000, commission_cents: 7000, commission_currency: "EUR" },
      { ...base, id: "3", sale_amount_cents: 25000, commission_cents: null, commission_currency: null },
    ];
    expect(summarizeSales(sales)).toEqual({ count: 3, revenueEurCents: 194700, commissionByCurrency: { BRL: 15000, EUR: 7000 }, undefinedCommissionCount: 1 });
  });

  it("computes percentage and fixed commissions like the database", () => {
    expect(commissionFor({ kind: "percent", percentBp: 1000, fixedCents: null, currency: "EUR" }, 70000, 6)).toBe(7000);
    expect(commissionFor({ kind: "percent", percentBp: 1000, fixedCents: null, currency: "BRL" }, 70000, 6.2)).toBe(43400);
    expect(commissionFor({ kind: "fixed", percentBp: null, fixedCents: 15000, currency: "BRL" }, 70000, 6)).toBe(15000);
  });

  it("parses and describes rules", () => {
    expect(parsePercent("10,5")).toBe(1050);
    expect(parsePercent("101")).toBeNull();
    expect(describeRule(null)).toBe("Sem comissão definida");
    expect(describeRule({ kind: "percent", percentBp: 1050, fixedCents: null, currency: "BRL" })).toBe("10,5% da venda · BRL");
  });
});
