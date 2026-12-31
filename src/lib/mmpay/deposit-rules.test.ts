import { describe, expect, it } from "vitest";
import { depositsComplete, saleGivesAccess } from "./deposit-rules";

const once = { billingType: "one_time", totalCents: null, unlocksFeature: null };
const pay = (id: string, euros: number, day: number) => ({ id, amountCents: euros * 100, paidAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z` });

describe("sinal não dá acesso", () => {
  it("só a partir de 197 €", () => {
    expect(saleGivesAccess(5_000, once)).toBe(false);
    expect(saleGivesAccess(19_699, once)).toBe(false);
    expect(saleGivesAccess(19_700, once)).toBe(true);
    expect(saleGivesAccess(49_700, null)).toBe(true);
  });
  it("um link de sinal nunca dá acesso, mesmo acima de 197 €", () => {
    expect(saleGivesAccess(5_000, { ...once, kind: "sinal" })).toBe(false);
    expect(saleGivesAccess(49_700, { ...once, kind: "sinal" })).toBe(false);
    expect(saleGivesAccess(49_700, { ...once, kind: "comercial" })).toBe(true);
    expect(saleGivesAccess(49_700, { ...once, kind: "webinar" })).toBe(true);
  });
  it("prestações contam pelo total da venda", () => {
    expect(saleGivesAccess(9_900, { ...once, billingType: "subscription", totalCents: 29_700 })).toBe(true);
    expect(saleGivesAccess(2_500, { ...once, billingType: "subscription", totalCents: 5_000 })).toBe(false);
    expect(saleGivesAccess(4_900, { ...once, billingType: "subscription" })).toBe(true);
  });
  it("extras continuam a desbloquear o extra", () => {
    expect(saleGivesAccess(9_700, { ...once, unlocksFeature: "club.cod" })).toBe(true);
  });
  it("o link de 149 € do teste de preços dá acesso; outro pagamento de 149 € é um sinal", () => {
    expect(saleGivesAccess(14_900, { ...once, code: "wk149mm7" })).toBe(true);
    expect(saleGivesAccess(14_900, { ...once, code: "abcd2345" })).toBe(false);
    expect(saleGivesAccess(14_900, once)).toBe(false);
  });
  it("sinal + resto dá acesso ao completar 197 €", () => {
    expect(depositsComplete(pay("b", 147, 2), [pay("a", 50, 1)], new Set())).toBe(true);
    expect(depositsComplete(pay("b", 100, 2), [pay("a", 50, 1)], new Set())).toBe(false);
    // Voltar a confirmar o sinal depois do resto não o transforma em acesso.
    expect(depositsComplete(pay("a", 50, 1), [pay("b", 147, 2)], new Set(["b"]))).toBe(false);
  });
  it("uma compra antiga não conta para um sinal novo", () => {
    expect(depositsComplete(pay("c", 50, 9), [pay("a", 50, 1), pay("b", 147, 2)], new Set(["b"]))).toBe(false);
    expect(depositsComplete(pay("c", 50, 9), [pay("b", 497, 2)], new Set(["b"]))).toBe(false);
  });
});
