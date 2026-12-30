import { describe, expect, it } from "vitest";
import { saleMoment, scopeChange } from "./sale-scope-rules";

const s = (commercial: boolean, closerId = "", sdrId = "") => ({ commercial, closerId, sdrId });
describe("scopeChange", () => {
  it("regista no Comercial uma venda direta, com ou sem equipa", () => {
    expect(scopeChange(s(false), s(true, "luna", "lysa"))).toBe("register");
    expect(scopeChange(s(false), s(true))).toBe("register");
  });
  it("numa venda já do Comercial só muda a equipa quando ela muda", () => {
    expect(scopeChange(s(true, "luna", "lysa"), s(true, "luna", "lysa"))).toBeNull();
    expect(scopeChange(s(true, "luna"), s(true, "luna", "lysa"))).toBe("people");
  });
  it("tira do Comercial, e não faz nada se já era direta", () => {
    expect(scopeChange(s(true, "luna"), s(false, "luna"))).toBe("direct");
    expect(scopeChange(s(false), s(false))).toBeNull();
  });
});
describe("saleMoment", () => {
  it("contém a venda mesmo com microssegundos e devolve ISO em Z", () => {
    expect(saleMoment("2026-12-24T18:30:05.123456+00:00")).toEqual({ fromIso: "2026-12-24T18:30:05.123Z", toIso: "2026-12-24T18:30:06.123Z" });
  });
});
