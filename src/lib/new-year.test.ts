import { describe, expect, it } from "vitest";
import { NEW_YEAR_ENDS_AT, shouldGreetNewYear } from "./new-year";

const base = { pathname: "/dashboard", now: Date.UTC(2027, 0, 1), seen: false, forced: false };

describe("saudação de Ano Novo", () => {
  it("aparece no Início dos alunos", () => {
    expect(shouldGreetNewYear(base)).toBe(true);
    expect(shouldGreetNewYear({ ...base, pathname: "/dashboard/" })).toBe(true);
  });
  it("não aparece na página pública, pagamentos, lives, Comercial ou Admin", () => {
    for (const pathname of [
      "/",
      "/auth",
      "/pagar/abc",
      "/lives/1/sala",
      "/comercial",
      "/admin",
      "/workshop",
    ]) {
      expect(shouldGreetNewYear({ ...base, pathname, forced: true })).toBe(false);
    }
  });
  it("aparece só uma vez, salvo se for pedida no endereço", () => {
    expect(shouldGreetNewYear({ ...base, seen: true })).toBe(false);
    expect(shouldGreetNewYear({ ...base, seen: true, forced: true })).toBe(true);
  });
  it("desliga-se depois de 6 de janeiro", () => {
    expect(shouldGreetNewYear({ ...base, now: NEW_YEAR_ENDS_AT - 1 })).toBe(true);
    expect(shouldGreetNewYear({ ...base, now: NEW_YEAR_ENDS_AT, forced: true })).toBe(false);
  });
});
