import { describe, expect, it } from "vitest";
import { baseSaleCents, bumpColumns, bumpOf, soldProduct, validateOrderBump, withBump, type OrderBump } from "./order-bump";
import { saleGivesAccess } from "./deposit-rules";

const lifetime: OrderBump = { title: "Acesso vitalício ao MM Club", description: null, amountCents: 4900, lifetime: true };
const extra: OrderBump = { ...lifetime, title: "Guia de fornecedores", lifetime: false };
const link = { amountCents: 29_700, subscription: false };

describe("order bump", () => {
  it("soma o extra só quando é escolhido", () => {
    expect(withBump(29_700, "Adesão", lifetime)).toEqual({ amountCents: 34_600, title: "Adesão + Acesso vitalício ao MM Club" });
    expect(withBump(29_700, "Adesão", null)).toEqual({ amountCents: 29_700, title: "Adesão" });
  });
  it("exige nome e preço", () => {
    expect(validateOrderBump(lifetime, link)).toBeNull();
    expect(validateOrderBump({ ...extra, title: " " }, link)).not.toBeNull();
    expect(validateOrderBump({ ...extra, amountCents: 99 }, link)).not.toBeNull();
    expect(validateOrderBump({ ...extra, amountCents: Number.NaN }, link)).not.toBeNull();
  });
  it("não funciona em assinaturas", () => {
    expect(validateOrderBump(extra, { ...link, subscription: true })).not.toBeNull();
    expect(bumpOf({ ...bumpColumns(extra), billing_type: "subscription" })).toBeNull();
  });
  it("acesso vitalício só em links que dão acesso", () => {
    expect(validateOrderBump(lifetime, { ...link, amountCents: 5_000 })).toMatch(/197/);
    expect(validateOrderBump(extra, { ...link, amountCents: 5_000 })).toBeNull();
    expect(validateOrderBump(lifetime, { ...link, amountCents: 14_900, code: "wk149mm7" })).toBeNull();
    expect(validateOrderBump(lifetime, { ...link, unlocksFeature: "product.ia" })).not.toBeNull();
  });
  it("guarda e lê o mesmo extra; desligado fica vazio", () => {
    expect(bumpOf({ ...bumpColumns(lifetime), billing_type: "one_time" })).toEqual(lifetime);
    expect(bumpOf(bumpColumns(null))).toBeNull();
    expect(bumpOf({})).toBeNull();
  });
  it("um sinal com extra continua a ser um sinal", () => {
    const paid = { amount_cents: 19_900, bump_amount_cents: 4_900 };
    expect(baseSaleCents(paid)).toBe(15_000);
    expect(saleGivesAccess(baseSaleCents(paid), null)).toBe(false);
    expect(baseSaleCents({ amount_cents: 29_700 })).toBe(29_700);
  });
  it("mostra o extra no nome da venda", () => {
    expect(soldProduct("Adesão", "Vitalício")).toBe("Adesão + Vitalício");
    expect(soldProduct("Adesão", null)).toBe("Adesão");
    expect(soldProduct(null, null)).toBeNull();
  });
});
