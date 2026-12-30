import { describe, expect, it } from "vitest";
import { matchesSaleSearch } from "./sale-search";

const sale = { buyer: "João Simões", email: "Joao.S@Example.com", phone: "+351 912 345 678" };

describe("matchesSaleSearch", () => {
  it("vazio encontra tudo", () => expect(matchesSaleSearch(sale, "  ")).toBe(true));
  it("nome sem acentos e sem maiúsculas", () => expect(matchesSaleSearch(sale, "joao sim")).toBe(true));
  it("email", () => expect(matchesSaleSearch(sale, "example.com")).toBe(true));
  it("telefone com ou sem indicativo e espaços", () => {
    expect(matchesSaleSearch(sale, "912345678")).toBe(true);
    expect(matchesSaleSearch(sale, "+351 912")).toBe(true);
    expect(matchesSaleSearch(sale, "345 678")).toBe(true);
  });
  it("número completo com indicativo acha o guardado sem indicativo", () => expect(matchesSaleSearch({ phone: "912 345 678" }, "+351 912 345 678")).toBe(true));
  it("não confunde texto com telefone", () => expect(matchesSaleSearch(sale, "ana 912")).toBe(false));
  it("sem telefone não falha", () => expect(matchesSaleSearch({ buyer: "Ana" }, "912")).toBe(false));
});
