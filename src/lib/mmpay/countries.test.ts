import { describe, expect, it } from "vitest";
import { buildInternationalPhone, COUNTRIES, countryFlag, findCountry } from "./countries";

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
