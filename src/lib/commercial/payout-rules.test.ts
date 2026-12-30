import { describe, expect, it } from "vitest";
import { cleanAccount, isReceiptPath, isValidIban, receiptPath } from "./payout-rules";

const ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

describe("IBAN", () => {
  it("aceita os certos, com ou sem espaços", () => {
    expect(isValidIban("PT50 0002 0123 1234 5678 9015 4")).toBe(true);
    expect(isValidIban("de89370400440532013000")).toBe(true);
  });
  it("recusa números trocados, a mais ou a menos", () => {
    expect(isValidIban("PT50 0002 0123 1234 5678 9051 4")).toBe(false);
    expect(isValidIban("PT50 0002 0123 1234 5678 9015")).toBe(false);
    expect(isValidIban("123")).toBe(false);
  });
});

describe("dados para receber", () => {
  it("arruma o que foi escrito", () => {
    expect(cleanAccount("iban", "pt50000201231234567890154")).toEqual({
      account: "PT50 0002 0123 1234 5678 9015 4",
    });
    expect(cleanAccount("mbway", "912 345 678")).toEqual({ account: "+351912345678" });
    expect(cleanAccount("mbway", "00351 912345678")).toEqual({ account: "+351912345678" });
    expect(cleanAccount("pix", " chave ")).toEqual({ account: "chave" });
  });
  it("diz o que está errado", () => {
    for (const [m, v] of [
      ["iban", "PT50"],
      ["mbway", "12"],
      ["paypal", "sem-email"],
      ["outro", " "],
    ] as const)
      expect(cleanAccount(m, v)).toHaveProperty("error");
  });
});

describe("comprovativo", () => {
  it("só aceita ficheiros da pasta da pessoa e do mês certos", () => {
    const path = receiptPath(ID, "2026-12", ID, "application/pdf");
    expect(isReceiptPath(path, ID, "2026-12")).toBe(true);
    expect(isReceiptPath(path, ID, "2026-11")).toBe(false);
    expect(isReceiptPath(path, ID.replace("3", "4"), "2026-12")).toBe(false);
    expect(isReceiptPath(`${ID}/2026-12-../../x.pdf`, ID, "2026-12")).toBe(false);
  });
});
