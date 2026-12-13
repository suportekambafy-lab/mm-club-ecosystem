import { describe, expect, it } from "vitest";
import { buildInternationalPhone, COUNTRIES, countryFlag, countryFromPhone, findCountry } from "./countries";

describe("países do checkout", () => {
  it("tem todos os países, sem códigos repetidos", () => {
    expect(COUNTRIES.length).toBeGreaterThan(240);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
  });
  it("Portugal, Brasil e Angola com o indicativo certo", () => {
    expect(findCountry("pt")?.dial).toBe("351");
    expect(findCountry("BR")?.dial).toBe("55");
    expect(findCountry("AO")?.dial).toBe("244");
  });
  it("bandeira em emoji", () => expect(countryFlag("PT")).toBe("🇵🇹"));
});

describe("telefone com indicativo", () => {
  it("junta o indicativo do país", () =>
    expect(buildInternationalPhone("PT", "912 345 678")).toBe("+351 912345678"));
  it("respeita quem já escreveu +", () =>
    expect(buildInternationalPhone("PT", "+55 11 91234-5678")).toBe("+5511912345678"));
  it("aceita 00 como +", () =>
    expect(buildInternationalPhone("PT", "00351912345678")).toBe("+351912345678"));
  it("não duplica o indicativo colado", () =>
    expect(buildInternationalPhone("PT", "351912345678")).toBe("+351 912345678"));
  it("tira o 0 nacional", () =>
    expect(buildInternationalPhone("GB", "07700 900123")).toBe("+44 7700900123"));
  it("mantém o 0 em Itália", () =>
    expect(buildInternationalPhone("IT", "06 1234 5678")).toBe("+39 0612345678"));
  it("vazio fica vazio", () => expect(buildInternationalPhone("PT", "  ")).toBe(""));
});

describe("countryFromPhone", () => {
  it("Portugal com espaço", () => expect(countryFromPhone("+351 912345678")?.code).toBe("PT"));
  it("Brasil sem espaço", () => expect(countryFromPhone("+5511987654321")?.code).toBe("BR"));
  it("Angola com 00", () => expect(countryFromPhone("00244923456789")?.code).toBe("AO"));
  it("indicativo 1 = EUA", () => expect(countryFromPhone("+1 2025550123")?.code).toBe("US"));
  it("sem indicativo não sabe", () => expect(countryFromPhone("912345678")).toBeUndefined());
});

describe("telemóvel obrigatório no checkout", () => {
  it("aceita números certos", async () => {
    const { phoneProblem } = await import("./countries");
    expect(phoneProblem(buildInternationalPhone("PT", "912 345 678"))).toBeNull();
    expect(phoneProblem(buildInternationalPhone("BR", "11 98765 4321"))).toBeNull();
    expect(phoneProblem(buildInternationalPhone("AO", "923 456 789"))).toBeNull();
    expect(phoneProblem(buildInternationalPhone("FR", "06 12 34 56 78"))).toBeNull();
    expect(phoneProblem("+41 791234567")).toBeNull();
    expect(phoneProblem(buildInternationalPhone("JP", "90 1234 5678"))).toBeNull();
  });
  it("recusa vazio, incompleto, sem indicativo ou com algarismos a mais", async () => {
    const { phoneProblem } = await import("./countries");
    expect(phoneProblem("")).toMatch(/telemóvel/);
    expect(phoneProblem(buildInternationalPhone("PT", "91234"))).toMatch(/incompleto/);
    expect(phoneProblem(buildInternationalPhone("PT", "9123456789"))).toMatch(/a mais/);
    expect(phoneProblem(buildInternationalPhone("PT", "512345678"))).toMatch(/não parece/);
    expect(phoneProblem("912345678")).toMatch(/indicativo/);
    expect(phoneProblem("+999 123456")).toMatch(/indicativo/);
    expect(phoneProblem("+351 abc")).not.toBeNull();
  });
});
