import { describe, expect, it } from "vitest";
import { recurringCashflow, type CashSub } from "./cashflow-rules";

const from = "2026-12-01T00:00:00.000Z", to = "2027-01-01T00:00:00.000Z";
const sub = (over: Partial<CashSub>): CashSub => ({ id: "s", startedAt: "2026-11-23T19:00:00.000Z", status: "active", nextChargeAt: "2026-12-23T19:00:00.000Z", amountCents: 33234, totalCycles: 3, chargesCount: 1, ...over });

describe("caixa dos recorrentes no período", () => {
  it("plano de novembro com prestação marcada para dezembro conta como prevista", () => {
    const r = recurringCashflow([sub({})], [], from, to);
    expect(r).toMatchObject({ receivedOlderCents: 0, pendingOlderCents: 33234, expectedOlderCents: 33234 });
    expect(r.items).toEqual([{ subscriptionId: "s", kind: "prevista", at: "2026-12-23T19:00:00.000Z", cents: 33234, cycle: 2, older: true }]);
  });
  it("depois de paga passa de prevista a recebida e o previsto não muda", () => {
    const r = recurringCashflow([sub({ chargesCount: 2, nextChargeAt: "2027-01-23T19:00:00.000Z" })], [{ subscriptionId: "s", at: "2026-12-23T19:05:00.000Z", cents: 33234, cycle: 2 }], from, to);
    expect(r).toMatchObject({ receivedOlderCents: 33234, pendingOlderCents: 0, expectedOlderCents: 33234 });
  });
  it("venda do próprio mês: a segunda prestação paga no mês fica nas vendas do período", () => {
    const r = recurringCashflow([sub({ id: "m", startedAt: "2026-12-07T16:40:00.000Z", chargesCount: 2, totalCycles: 2, status: "completed", nextChargeAt: null })], [{ subscriptionId: "m", at: "2026-12-11T16:50:00.000Z", cents: 35000, cycle: 2 }], from, to);
    expect(r).toMatchObject({ receivedSameCents: 35000, receivedOlderCents: 0, expectedOlderCents: 0 });
    expect(r.items).toEqual([{ subscriptionId: "m", kind: "recebida", at: "2026-12-11T16:50:00.000Z", cents: 35000, cycle: 2, older: false }]);
  });
  it("em atraso conta no previsto e fica assinalada", () => {
    const r = recurringCashflow([sub({ status: "past_due", nextChargeAt: null })], [], from, to);
    expect(r).toMatchObject({ overdueOlderCents: 33234, expectedOlderCents: 33234 });
    expect(r.items[0].kind).toBe("atraso");
  });
  it("plano concluído ou com a cobrança noutro mês não entra", () => {
    expect(recurringCashflow([sub({ chargesCount: 3 })], [], from, to).expectedOlderCents).toBe(0);
    expect(recurringCashflow([sub({ nextChargeAt: "2027-01-05T10:00:00.000Z" })], [], from, to).expectedOlderCents).toBe(0);
  });
  it("a primeira prestação nunca conta aqui", () => {
    expect(recurringCashflow([sub({})], [{ subscriptionId: "s", at: "2026-12-02T10:00:00.000Z", cents: 33234, cycle: 1 }], from, to).receivedOlderCents).toBe(0);
  });
});
