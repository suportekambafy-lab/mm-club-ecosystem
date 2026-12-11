import { describe, expect, it } from "vitest";
import { planShots, textWidth, wrapWords } from "./ad-montage.server";

describe("planShots", () => {
  it("lookbook: cortes curtos que alternam entre os planos e somam a duração pedida", () => {
    const shots = planShots("lookbook", [3, 3, 3, 3], 11.5);
    const total = shots.reduce((a, s) => a + s.dur, 0);
    expect(total).toBeCloseTo(11.5, 1);
    expect(Math.max(...shots.map((s) => s.dur))).toBeLessThan(1);
    for (let i = 1; i < shots.length; i++) expect(shots[i].clip).not.toBe(shots[i - 1].clip);
    for (const s of shots) expect(s.start + s.dur).toBeLessThanOrEqual(3 - 0.05);
  });

  it("painel de preço: planos de 1 a 2 s", () => {
    const shots = planShots("price_panel", [3, 4, 3.5], 11.5);
    expect(shots.reduce((a, s) => a + s.dur, 0)).toBeCloseTo(11.5, 1);
    for (const s of shots.slice(0, -1)) expect(s.dur).toBeGreaterThanOrEqual(1);
  });

  it("um só plano usa só o primeiro clipe", () => {
    const shots = planShots("single", [8, 3], 11.5);
    expect(shots).toHaveLength(1);
    expect(shots[0].clip).toBe(0);
    expect(shots[0].dur).toBeLessThanOrEqual(8);
  });

  it("recusa planos curtos demais", () => {
    expect(() => planShots("lookbook", [0.3], 10)).toThrow();
  });
});

describe("texto", () => {
  it("parte o nome do produto em 2 linhas no máximo", () => {
    expect(wrapWords("Camisola de Malha Clássica", 15)).toEqual(["Camisola de", "Malha Clássica"]);
    expect(wrapWords("Um nome muito comprido para caber em duas linhas", 10).length).toBe(2);
  });
  it("mede a largura dos preços", () => {
    expect(textWidth("39 €", 100)).toBeGreaterThan(textWidth("9 €", 100));
  });
});
