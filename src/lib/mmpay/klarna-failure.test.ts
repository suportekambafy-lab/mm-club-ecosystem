import { describe, expect, it } from "vitest";
import { klarnaApiFailure, klarnaClientFailure, klarnaCountryNote, klarnaFieldLabel } from "./klarna-failure";
import { reportKlarnaOutcomeSchema } from "./rules";

describe("motivo da falha Klarna", () => {
  it("separa recusa, janela fechada e Klarna indisponível", () => {
    expect(klarnaClientFailure("declined")).toMatchObject({ code: "klarna_declined", status: "failed" });
    expect(klarnaClientFailure("closed")).toMatchObject({ code: "klarna_closed", status: "canceled" });
    expect(klarnaClientFailure("not_available").reason).toMatch(/não ofereceu/);
  });
  it("traduz os campos que a Klarna pede para corrigir", () => {
    expect(klarnaFieldLabel("billing_address.postal_code")).toBe("código postal");
    expect(klarnaClientFailure("invalid_fields", ["billing_address.postal_code", "billing_address.phone"]).reason).toContain("código postal, telefone");
  });
  it("lê os erros da API por passo", () => {
    expect(klarnaApiFailure("order", "NOT_FOUND").reason).toMatch(/expirou/);
    expect(klarnaApiFailure("session", "UNAUTHORIZED").code).toBe("klarna_session_unauthorized");
    expect(klarnaApiFailure("session", "BAD_VALUE", ["Bad value: purchase_country"]).reason).toContain("purchase_country");
  });
  it("avisa quando o telefone não é de Portugal", () => {
    expect(klarnaCountryNote("PT")).toBeNull();
    expect(klarnaCountryNote("BR", "Brasil")).toContain("(Brasil)");
  });
  it("o navegador só pode mandar motivos da lista", () => {
    const ok = { code: "abcd2345", sessionRef: "kps_1a2b-3c", outcome: "declined" };
    expect(reportKlarnaOutcomeSchema.safeParse(ok).success).toBe(true);
    expect(reportKlarnaOutcomeSchema.safeParse({ ...ok, outcome: "paid" }).success).toBe(false);
    expect(reportKlarnaOutcomeSchema.safeParse({ ...ok, sessionRef: "klo_x" }).success).toBe(false);
  });
});
