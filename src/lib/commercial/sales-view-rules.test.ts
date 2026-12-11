import { describe, expect, it } from "vitest";
import { daysToRange, monthChoices, payKind, payLabel, periodDays, saleMonth, saleState, summarizeSales } from "./sales-view-rules";

const now = new Date("2026-12-11T13:30:00.000Z"); // sexta-feira
const sale = (over: Partial<Parameters<typeof payKind>[0]> = {}) => ({ kind: "mmpay", cents: 49700, grossCents: 49700, method: "klarna", plan: null, ...over });

describe("períodos da página Vendas", () => {
  it("este mês é o mês inteiro e o mês passado também", () => {
    expect(periodDays("month", now)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodDays("lastMonth", now)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });
  it("semana de segunda a domingo", () => {
    expect(periodDays("week", now)).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(periodDays("lastWeek", now)).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });
  it("hoje e últimos 30 dias", () => {
    expect(periodDays("today", now)).toEqual({ from: "2026-12-11", to: "2026-12-11" });
    expect(periodDays("30", now)).toEqual({ from: "2026-11-12", to: "2026-12-11" });
  });
  it("janeiro: o mês passado é dezembro do ano anterior", () => {
    expect(periodDays("lastMonth", new Date("2027-01-05T10:00:00.000Z"))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("dias → intervalo ISO de Lisboa, fim exclusivo", () => {
    expect(daysToRange("2026-12-01", "2026-12-31")).toEqual({ fromIso: "2026-12-01T00:00:00.000Z", toIso: "2027-01-01T00:00:00.000Z" });
    expect(daysToRange("2026-12-31", "2026-12-01")).toBeNull();
    expect(daysToRange("", "2026-12-01")).toBeNull();
  });
  it("lista de meses começa no mês atual", () => {
    const list = monthChoices(now, 3);
    expect(list.map(m => m.key)).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(list[1]).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(list[0].label).toBe("Dezembro de 2026");
  });
  it("mês da venda em Lisboa", () => {
    expect(saleMonth("2026-12-10T18:24:00.000Z")).toEqual({ key: "2026-12", label: "DEZEMBRO 2026" });
  });
});

describe("estado e pagamento de cada venda", () => {
  it("à vista paga", () => {
    expect(payKind(sale())).toBe("avista");
    expect(payLabel(sale())).toBe("À vista · Klarna");
    expect(saleState(sale())).toBe("pago");
  });
  it("recorrente com prestações por pagar", () => {
    const s = sale({ cents: 35000, grossCents: 70000, method: "card", plan: { paid: 1, cycles: 2, status: "active" } });
    expect(payKind(s)).toBe("recorrente");
    expect(payLabel(s)).toBe("Recorrente 1/2 · Cartão");
    expect(saleState(s)).toBe("parcial");
    expect(saleState({ ...s, plan: { paid: 1, cycles: 2, status: "past_due" } })).toBe("atraso");
  });
  it("recorrente já toda paga fica Pago", () => {
    expect(saleState(sale({ cents: 70000, grossCents: 70000, plan: { paid: 2, cycles: 2, status: "completed" } }))).toBe("pago");
  });
  it("lead fechado sem pagamento MMpay é registo à mão", () => {
    const s = sale({ kind: "lead", method: null });
    expect(payKind(s)).toBe("manual");
    expect(payLabel(s)).toBe("Registada à mão");
  });
  it("somas do topo: bruto, recebido e por receber", () => {
    const t = summarizeSales([sale(), sale({ cents: 35000, grossCents: 70000, plan: { paid: 1, cycles: 2 } }), sale({ kind: "lead", cents: 100000, grossCents: 100000, method: null })]);
    expect(t).toMatchObject({ grossCents: 219700, receivedCents: 184700, pendingCents: 35000, count: 3, avista: 1, recorrente: 1, manual: 1, partial: 1 });
  });
});
