import { describe, expect, it } from "vitest";
import { clubProduct, isProductUnlocked, productOfCourse } from "./products";

describe("produtos MM Club", () => {
  it("cursos atuais de e-commerce ficam no E-commerce", () => {
    expect(productOfCourse({ id: "marca-milionaria-legacy" })).toBe("ecommerce");
  });
  it("afiliados vai para Infoprodutos, incluindo cópias founder", () => {
    expect(productOfCourse({ id: "founder--marca-milionaria--lncamentos-4-em-1" })).toBe("infoprodutos");
  });
  it("Marca Milionária fica no Cash on Delivery", () => {
    expect(productOfCourse({ id: "marca-milionaria" })).toBe("cod");
  });
  it("todos os clubes abertos a quem tem acesso", () => {
    for (const id of ["ecommerce", "infoprodutos", "ia", "cod"] as const) expect(isProductUnlocked(id, new Set(), false)).toBe(true);
  });
});

import { gateStatus, isProductGated } from "./products";

describe("outros clubes só depois do E-commerce", () => {
  const legacy = { id: "marca-milionaria-legacy", modules: [{ lessons: [{ id: "a" }, { id: "b" }] }] };
  const cod = { id: "marca-milionaria", modules: [{ lessons: [{ id: "x" }] }] };
  const done = (m: Record<string, string[]>) => new Map(Object.entries(m).map(([k, v]) => [k, new Set(v)]));

  it("E-commerce a meio tranca os outros clubes, mesmo com aulas vistas lá", () => {
    const g = gateStatus([legacy, cod], done({ "marca-milionaria-legacy": ["a"], "marca-milionaria": ["x"] }));
    expect(g).toEqual({ done: false, lessonsDone: 1, lessonsTotal: 2 });
    expect(isProductGated("cod", { isStaff: false, gateDone: g.done, startedProducts: new Set(["cod"]) })).toBe(true);
    expect(isProductGated("ecommerce", { isStaff: false, gateDone: g.done })).toBe(false);
  });
  it("E-commerce concluído abre tudo", () => {
    const g = gateStatus([legacy, cod], done({ "marca-milionaria-legacy": ["a", "b"] }));
    expect(g.done).toBe(true);
    expect(isProductGated("cod", { isStaff: false, gateDone: g.done })).toBe(false);
  });
  it("admins nunca ficam trancados", () => {
    expect(isProductGated("infoprodutos", { isStaff: true, gateDone: false })).toBe(false);
  });
  it("cópia founder do curso conta como o mesmo curso", () => {
    const copy = { ...legacy, id: "founder--x--marca-milionaria-legacy" };
    const g = gateStatus([legacy, copy], done({ "founder--x--marca-milionaria-legacy": ["a", "b"] }));
    expect(g.done).toBe(true);
  });
  it("cursos em breve não contam", () => {
    const soon = { id: "novo", status: "coming-soon", modules: [{ lessons: [{ id: "z" }] }] };
    expect(gateStatus([soon], new Map()).done).toBe(true);
  });
});
