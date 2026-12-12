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

describe("planColorSwap", () => {
  it("corta entre as cores no mesmo instante do gesto e põe o detalhe a meio", async () => {
    const { planColorSwap } = await import("./ad-montage.server");
    const shots = planColorSwap([8, 8, 8], { index: 3, duration: 4 });
    const swaps = shots.filter((s) => s.clip !== 3);
    // o tempo de origem avança sempre (a coreografia continua) e a cor muda a cada corte
    for (let i = 2; i < swaps.length; i++) {
      expect(swaps[i].start).toBeGreaterThan(swaps[i - 1].start);
      expect(swaps[i].clip).not.toBe(swaps[i - 1].clip);
    }
    expect(shots.filter((s) => s.clip === 3).length).toBe(2);
    for (const s of shots) expect(s.start + s.dur).toBeLessThanOrEqual(8);
  });
});

describe("cortes ao ritmo da música", () => {
  it("todos os cortes caem em múltiplos da batida", async () => {
    const { beatTiming, planColorSwap } = await import("./ad-montage.server");
    for (const bpm of [100, 112, 140]) {
      const beat = 60 / bpm;
      for (const fast of [false, true]) {
        const tm = beatTiming(beat, fast);
        const shots = planColorSwap([8, 8, 8], { index: 3, duration: 4 }, tm.step, tm);
        let t = 0;
        for (const s of shots.slice(0, -1)) {
          t += s.dur;
          const k = t / (beat / 2);
          expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
        }
        expect(tm.step).toBeGreaterThanOrEqual(fast ? 0.2 : 0.4);
      }
    }
  });
});

describe("faixa e selo fora do rosto", () => {
  it("com rosto em cima, a faixa vai para baixo e o selo não toca no rosto", async () => {
    const { placeBannerBadge } = await import("./ad-montage.server");
    const face = { x1: 0.43, y1: 0.05, x2: 0.6, y2: 0.2 };
    const p = placeBannerBadge([face], 720, 1280, 260);
    expect(p.band.y1).toBeGreaterThan(0.5);
    const inter = Math.max(0, Math.min(p.badge.x2, face.x2) - Math.max(p.badge.x1, face.x1)) * Math.max(0, Math.min(p.badge.y2, face.y2) - Math.max(p.badge.y1, face.y1));
    expect(inter).toBe(0);
  });
  it("sem saber onde está o rosto, a faixa vai para baixo", async () => {
    const { placeBannerBadge } = await import("./ad-montage.server");
    expect(placeBannerBadge(null, 720, 1280, 260).band.y1).toBeGreaterThan(0.5);
  });

  it("o editor escolhe a faixa e o canto do selo, sem o selo tapar a faixa", async () => {
    const { placeBannerBadge } = await import("./ad-montage.server");
    const p = placeBannerBadge(null, 720, 1280, 260, { band: "top", corner: "tr" });
    expect(p.band.y1).toBeLessThan(0.2);
    expect(p.badge.x1).toBeGreaterThan(0.5);
    expect(p.badge.y1).toBeGreaterThanOrEqual(p.band.y2);
    const q = placeBannerBadge(null, 720, 1280, 260, { band: "bottom", corner: "bl" });
    expect(q.badge.x1).toBeLessThan(0.1);
    expect(q.badge.y2).toBeLessThanOrEqual(q.band.y1);
  });
});
