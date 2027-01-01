import { describe, expect, it } from "vitest";
import { CODE_LENGTH, checkoutErrorMessage, generateMmpayCode, startKlarnaPaymentSchema, startMmpayCheckoutSchema, validateMmpayLinkInput } from "./rules";

const base = { title: "Mentoria", description: null, amountCents: 49700, coverUrl: null };

describe("MMpay rules", () => {
  it("aceita uma venda válida", () => expect(validateMmpayLinkInput(base)).toBeNull());
  it("exige título", () => expect(validateMmpayLinkInput({ ...base, title: " " })).not.toBeNull());
  it("preço mínimo 1 €", () => expect(validateMmpayLinkInput({ ...base, amountCents: 99 })).not.toBeNull());
  it("preço máximo 50 000 €", () =>
    expect(validateMmpayLinkInput({ ...base, amountCents: 5_000_001 })).not.toBeNull());
  it("capa tem de ser https", () =>
    expect(validateMmpayLinkInput({ ...base, coverUrl: "http://x.pt/a.jpg" })).not.toBeNull());
  it("código com 8 caracteres sem ambiguidades", () => {
    const c = generateMmpayCode();
    expect(c).toHaveLength(CODE_LENGTH);
    expect(c).not.toMatch(/[lo01i]/);
  });
  it.each(["wk149mm7", "wk197mm7", "4q9e2a65"])("o checkout aceita o link %s", (code) => {
    const buyer = { code, email: "cliente@exemplo.pt", name: "Ana Silva", phone: "+351912345678" };
    expect(startMmpayCheckoutSchema.safeParse({ ...buyer, origin: "https://mmclub.pt", method: "card" }).success).toBe(true);
    expect(startKlarnaPaymentSchema.safeParse(buyer).success).toBe(true);
  });
  it("o checkout recusa códigos inválidos", () => {
    const buyer = { email: "cliente@exemplo.pt", name: "Ana Silva", phone: "+351912345678" };
    for (const code of ["WK149MM7", "wk149mm", "wk149-m7"]) expect(startKlarnaPaymentSchema.safeParse({ ...buyer, code }).success).toBe(false);
  });
  it("nunca mostra o erro técnico ao cliente", () => {
    expect(checkoutErrorMessage(new Error('[ { "code": "invalid_string" } ]'), "Tenta novamente.")).toBe("Tenta novamente.");
    expect(checkoutErrorMessage(new Error("O nome é obrigatório."), "x")).toBe("O nome é obrigatório.");
  });
});
