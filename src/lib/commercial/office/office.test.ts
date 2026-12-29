import { describe, expect, it } from "vitest";
import { HELPER_STOPS } from "./helper";
import {
  BELL,
  BUILDING,
  ENTRANCE,
  inside,
  MAP_H,
  MAP_W,
  nearBell,
  SEATS,
  seatsIn,
  zoneAt,
  ZONES,
} from "./map";
import { dayScores, type RosterRow } from "./roster";
import { canBeCalled, goalView, hearingVolume, meetLink } from "./rules";
import { findPath, lockedDoors, step, walkable } from "./walk";

const centre = (id: string) => {
  const z = ZONES.find((k) => k.id === id)!;
  return { x: z.x + z.w / 2, y: z.y + z.h / 2 };
};

describe("mapa do escritório", () => {
  it("todas as salas e todas as cadeiras têm caminho desde a entrada", () => {
    for (const z of ZONES)
      expect(findPath(ENTRANCE, { x: z.x + z.w / 2, y: z.y + z.h - 1.4 }), z.id).not.toBeNull();
    for (const s of SEATS) expect(findPath(ENTRANCE, s), `${s.x},${s.y}`).not.toBeNull();
  });
  it("cada sala de trabalho tem lugares", () => {
    for (const id of [
      "victor",
      "reunioes",
      "gestor",
      "sdr",
      "closers",
      "atendimento",
      "cabine1",
      "cabine2",
      "cabine3",
      "cabine4",
      "cafe",
    ])
      expect(seatsIn(id).length, id).toBeGreaterThan(0);
  });
  it("não se atravessam paredes a andar", () => {
    let p = { x: 32, y: 33.4 };
    for (let i = 0; i < 2000; i++) {
      p = step(p.x, p.y, 0.09, 0);
      expect(walkable(p.x, p.y)).toBe(true);
    }
  });
});

describe("porta trancada", () => {
  const door = ZONES.find((z) => z.id === "gestor")!.door!,
    to = { x: door.x + 1, y: door.y - 1.5 },
    locked = new Set(["gestor"]);
  it("ninguém a atravessa, nem para dentro nem para fora; só entra quem foi aceite", () => {
    expect(findPath(ENTRANCE, to, lockedDoors(locked, "corredor"))).toBeNull();
    expect(
      findPath(ENTRANCE, to, lockedDoors(locked, "corredor", new Set(["gestor"]))),
    ).not.toBeNull();
    // Quem está dentro também não a atravessa: destranca primeiro. Mesmo quem foi autorizado a entrar.
    expect(findPath(to, ENTRANCE, lockedDoors(locked, "gestor", new Set(["gestor"])))).toBeNull();
    for (const [zone, y, dy] of [
      ["gestor", 11, 0.3],
      ["corredor", 16, -0.3],
    ] as const) {
      let at: { x: number; y: number } = { x: 53, y };
      for (let i = 0; i < 60; i++) at = step(at.x, at.y, 0, dy, lockedDoors(locked, zone));
      expect(zoneAt(at.x, at.y).id).toBe(zone);
      expect(at.y < 12 || at.y >= 15).toBe(true);
    }
  });
});

describe("quem se ouve", () => {
  it("na mesma sala sim, entre salas e na sala de foco não", () => {
    expect(hearingVolume(centre("closers"), centre("closers"))).toBe(1);
    expect(hearingVolume(centre("closers"), centre("sdr"))).toBe(0);
    expect(hearingVolume(centre("foco"), centre("foco"))).toBe(0);
  });
  it("no corredor só quem está perto", () => {
    const at = (d: number) => hearingVolume({ x: 32, y: 33.4 }, { x: 32 + d, y: 33.4 });
    expect([at(2), at(5), at(8)]).toEqual([1, 0.5, 0]);
  });
  it("só se chama quem está disponível e fora da sala de foco", () => {
    expect(canBeCalled("disponivel", "sdr")).toBe(true);
    expect(canBeCalled("call", "sdr")).toBe(false);
    expect(canBeCalled("disponivel", "foco")).toBe(false);
  });
});

describe("Google Meet da sala", () => {
  it("aceita o link como se copia e só do Google Meet", () => {
    const ok = "https://meet.google.com/abc-defg-hij";
    for (const t of [ok, "meet.google.com/abc-defg-hij", " ABC-defg-hij ", `${ok}?authuser=0`])
      expect(meetLink(t), t).toBe(ok);
    for (const t of [
      "",
      "https://meet.google.com/new",
      "https://zoom.us/j/123",
      "https://mau.pt/meet.google.com/abc-defg-hij",
      "javascript:alert(1)//abc-defg-hij",
    ])
      expect(meetLink(t), t).toBeNull();
  });
});

describe("meta", () => {
  const input = { revenueCents: 21_480_00, baseGoalCents: 20_000_00, sales: 31, daysLeft: 3 };
  it("a equipa nunca recebe valores em euros", () => {
    const team = goalView({ ...input, full: false });
    expect(team.money).toBeUndefined();
    expect(JSON.stringify(team)).not.toMatch(/cents|2148000|2000000/i);
  });
  it("com acesso total vê os euros", () =>
    expect(goalView({ ...input, full: true }).money?.revenueCents).toBe(21_480_00));
});

describe("a rua é só cenário", () => {
  it("ninguém sai do edifício, nem a andar nem com um caminho, e o Max também não", () => {
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++)
        if (!inside(BUILDING, x, y)) expect(walkable(x + 0.5, y + 0.5), `${x},${y}`).toBe(false);
    let at = { ...ENTRANCE };
    for (let i = 0; i < 200; i++) at = step(at.x, at.y, 0, 0.1);
    expect(inside(BUILDING, at.x, at.y)).toBe(true);
    for (const s of HELPER_STOPS) expect(inside(BUILDING, s.x, s.y)).toBe(true);
  });
});

describe("sino das vendas", () => {
  it("chega-se a ele e toca-se do sítio certo, mas não de longe", () => {
    expect(findPath(ENTRANCE, BELL.spot)).not.toBeNull();
    expect(nearBell(BELL.spot)).toBe(true);
    expect(nearBell({ x: 32, y: 33.4 })).toBe(false);
    expect(walkable(BELL.x + 0.5, BELL.y + 0.5)).toBe(false);
  });
});

describe("placar de hoje", () => {
  const row = (id: string, r: Partial<RosterRow>): RosterRow => ({
    id,
    name: id,
    admin: false,
    sdr: false,
    closer: false,
    support: false,
    manager: false,
    partner: false,
    look: null,
    x: null,
    y: null,
    seen: null,
    calls: 0,
    closes: 0,
    ...r,
  });
  it("ordena por quantidade e só mostra quem joga", () => {
    const s = dayScores([
      row("a", { sdr: true, calls: 1 }),
      row("b", { sdr: true, calls: 4 }),
      row("c", { closer: true }),
      row("d", { support: true }),
      row("e", { admin: true, closes: 2 }),
    ]);
    expect(s.calls.map((p) => p.id)).toEqual(["b", "a"]);
    expect(s.closes.map((p) => p.id)).toEqual(["e", "c"]);
  });
});
