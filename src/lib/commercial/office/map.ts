/**
 * Mapa do Escritório MM Club: zonas, paredes, portas, móveis e lugares, tudo em dados.
 * Unidade: azulejo (16 px de arte). Para mudar uma sala, muda-se aqui e o resto acompanha.
 */
export const MAP_W = 64;
export const MAP_H = 53;

export type Dir = "down" | "up" | "left" | "right";
/** "sala": ouve-se toda a gente que está dentro, e só ela. "aberta": ouve-se quem está perto. "silencio": não se ouve ninguém. */
export type ZoneVoice = "sala" | "aberta" | "silencio";
export type FloorKind = "wood" | "carpet" | "stone" | "check" | "grass";
export type Rect = { x: number; y: number; w: number; h: number };
export type Zone = Rect & {
  id: string;
  name: string;
  voice: ZoneVoice;
  floor: FloorKind;
  colors: [string, string];
  /** Azulejos da porta, quando a sala se pode trancar. */
  door?: Rect;
  capacity?: number;
  sign?: string;
};

export const ZONES: Zone[] = [
  {
    id: "victor",
    name: "Sala do Victor",
    voice: "sala",
    x: 4,
    y: 5,
    w: 13,
    h: 7,
    floor: "wood",
    colors: ["#a87a4f", "#98693f"],
    door: { x: 9, y: 12, w: 2, h: 3 },
  },
  {
    id: "reunioes",
    name: "Sala de reuniões",
    voice: "sala",
    x: 18,
    y: 5,
    w: 28,
    h: 7,
    floor: "carpet",
    colors: ["#6d86a3", "#66809d"],
    door: { x: 31, y: 12, w: 2, h: 3 },
    capacity: 12,
  },
  {
    id: "gestor",
    name: "Sala do gestor",
    voice: "sala",
    x: 47,
    y: 5,
    w: 13,
    h: 7,
    floor: "wood",
    colors: ["#b98f63", "#ab8054"],
    door: { x: 52, y: 12, w: 2, h: 3 },
  },
  {
    id: "sdr",
    name: "SDR",
    voice: "sala",
    x: 4,
    y: 21,
    w: 16,
    h: 8,
    floor: "carpet",
    colors: ["#93b0cd", "#8aa8c7"],
    sign: "SDR",
  },
  {
    id: "closers",
    name: "Closers",
    voice: "sala",
    x: 24,
    y: 21,
    w: 16,
    h: 8,
    floor: "carpet",
    colors: ["#d9bd8c", "#d1b381"],
    sign: "CLOSERS",
  },
  {
    id: "atendimento",
    name: "Atendimento",
    voice: "sala",
    x: 44,
    y: 21,
    w: 16,
    h: 8,
    floor: "carpet",
    colors: ["#93bfb0", "#89b6a7"],
    sign: "ATENDIMENTO",
  },
  {
    id: "palco",
    name: "Palco",
    voice: "sala",
    x: 4,
    y: 38,
    w: 14,
    h: 7,
    floor: "carpet",
    colors: ["#4b6480", "#455d79"],
  },
  {
    id: "cabine1",
    name: "Cabine 1",
    voice: "sala",
    x: 19,
    y: 38,
    w: 3,
    h: 3,
    floor: "carpet",
    colors: ["#c98f7a", "#c28672"],
    capacity: 1,
  },
  {
    id: "cabine2",
    name: "Cabine 2",
    voice: "sala",
    x: 25,
    y: 38,
    w: 3,
    h: 3,
    floor: "carpet",
    colors: ["#7fa3b8", "#779bb0"],
    capacity: 1,
  },
  {
    id: "cabine3",
    name: "Cabine 3",
    voice: "sala",
    x: 19,
    y: 42,
    w: 3,
    h: 3,
    floor: "carpet",
    colors: ["#8fae86", "#87a67e"],
    capacity: 1,
  },
  {
    id: "cabine4",
    name: "Cabine 4",
    voice: "sala",
    x: 25,
    y: 42,
    w: 3,
    h: 3,
    floor: "carpet",
    colors: ["#b59cc0", "#ad93b8"],
    capacity: 1,
  },
  {
    id: "cafe",
    name: "Café",
    voice: "aberta",
    x: 36,
    y: 38,
    w: 12,
    h: 7,
    floor: "check",
    colors: ["#efe3cd", "#d8c09a"],
  },
  {
    id: "foco",
    name: "Sala de foco",
    voice: "silencio",
    x: 49,
    y: 38,
    w: 11,
    h: 7,
    floor: "carpet",
    colors: ["#9d8fb5", "#9587ae"],
  },
];

/** Tudo o que é chão dentro do edifício e não é sala. */
const HALLS: Rect[] = [
  { x: 4, y: 15, w: 56, h: 3 },
  { x: 4, y: 32, w: 56, h: 3 },
  { x: 21, y: 18, w: 2, h: 14 },
  { x: 41, y: 18, w: 2, h: 14 },
  { x: 29, y: 35, w: 6, h: 10 },
  { x: 31, y: 45, w: 2, h: 3 },
  { x: 22, y: 38, w: 3, h: 7 },
  { x: 19, y: 41, w: 9, h: 1 },
];
/** Aberturas nas paredes que não se trancam. */
const GAPS: Rect[] = [
  ...[11, 31, 51].flatMap((x) => [
    { x, y: 18, w: 2, h: 3 },
    { x, y: 29, w: 2, h: 3 },
  ]),
  { x: 14, y: 35, w: 3, h: 3 },
  { x: 22, y: 35, w: 3, h: 3 },
  { x: 39, y: 35, w: 3, h: 3 },
  { x: 53, y: 35, w: 2, h: 3 },
];
export const CORRIDOR: Pick<Zone, "id" | "name" | "voice"> = {
  id: "corredor",
  name: "Corredor",
  voice: "aberta",
};
export const GARDEN: Pick<Zone, "id" | "name" | "voice"> = {
  id: "jardim",
  name: "Jardim",
  voice: "aberta",
};
export const BUILDING: Rect = { x: 3, y: 2, w: 58, h: 46 };

export type Cell = "grass" | "path" | "wall" | "floor";
export const inside = (r: Rect, x: number, y: number) =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

function buildCells(): Cell[] {
  const c: Cell[] = Array.from({ length: MAP_W * MAP_H }, () => "grass");
  const fill = (r: Rect, v: Cell) => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) c[y * MAP_W + x] = v;
  };
  fill({ x: 30, y: 48, w: 4, h: 5 }, "path");
  fill(BUILDING, "wall");
  for (const r of [...HALLS, ...ZONES, ...GAPS, ...ZONES.flatMap((z) => (z.door ? [z.door] : []))])
    fill(r, "floor");
  return c;
}
export const CELLS = buildCells();
export const cellAt = (x: number, y: number): Cell =>
  x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? "wall" : CELLS[y * MAP_W + x];

export function zoneAt(x: number, y: number): Pick<Zone, "id" | "name" | "voice"> & Partial<Zone> {
  const tx = Math.floor(x),
    ty = Math.floor(y);
  return ZONES.find((z) => inside(z, tx, ty)) ?? (inside(BUILDING, tx, ty) ? CORRIDOR : GARDEN);
}

/** O sino das vendas, na entrada. `spot` é onde se fica para o tocar. */
export const BELL = { x: 31, y: 37, spot: { x: 32, y: 39.6 }, reach: 2.4 };
export const nearBell = (p: { x: number; y: number }) =>
  Math.hypot(p.x - BELL.x - 1, p.y - BELL.y - 0.6) <= BELL.reach;

/** Móvel: o canto superior esquerdo do que ocupa no chão. `v` escolhe a variante do desenho. */
export type Item = { k: string; x: number; y: number; w?: number; h?: number; v?: string };
/** [largura, altura] no chão e se impede a passagem. */
export const FOOTPRINT: Record<string, [number, number, boolean]> = {
  desk: [2, 1, true],
  bigdesk: [3, 1, true],
  chair: [1, 1, false],
  sofa: [3, 1, false],
  beanbag: [1, 1, false],
  plant: [1, 1, true],
  palm: [1, 1, true],
  lamp: [1, 1, true],
  shelf: [2, 1, true],
  cabinet: [1, 1, true],
  table: [14, 2, true],
  round: [2, 1, true],
  counter: [5, 1, true],
  fridge: [1, 1, true],
  vending: [2, 1, true],
  cooler: [1, 1, true],
  arcade: [1, 1, true],
  bell: [2, 1, true],
  podium: [1, 1, true],
  boothdesk: [1, 1, true],
  tree: [1, 1, true],
  bush: [1, 1, true],
  bench: [2, 1, false],
  trophy: [2, 1, true],
  coffee: [2, 1, true],
};

const teamDesks = (x0: number): Item[] =>
  [6, 10, 14].flatMap((dx) => {
    const x = x0 + dx - 4;
    return [
      { k: "chair", x: x + 0.5, y: 22, v: "down" },
      { k: "desk", x, y: 23, v: "down" },
      { k: "desk", x, y: 24, v: "up" },
      { k: "chair", x: x + 0.5, y: 25, v: "up" },
    ];
  });

export const ITEMS: Item[] = [
  // Sala do Victor
  { k: "shelf", x: 4, y: 5 },
  { k: "shelf", x: 6, y: 5, v: "b" },
  { k: "chair", x: 10, y: 7, v: "down" },
  { k: "bigdesk", x: 9, y: 8, v: "gold" },
  { k: "chair", x: 9, y: 9.6, v: "up" },
  { k: "chair", x: 11, y: 9.6, v: "up" },
  { k: "sofa", x: 13, y: 5.4, v: "navy" },
  { k: "plant", x: 16, y: 11 },
  { k: "lamp", x: 4, y: 11 },
  { k: "palm", x: 16, y: 7 },
  // Sala de reuniões
  { k: "table", x: 25, y: 7 },
  ...[25.5, 28, 30.4, 32.6, 35, 37.5].flatMap((x) => [
    { k: "chair", x, y: 6, v: "down" },
    { k: "chair", x, y: 9.2, v: "up" },
  ]),
  { k: "palm", x: 18, y: 5 },
  { k: "palm", x: 45, y: 5 },
  { k: "sofa", x: 19, y: 8, v: "gold" },
  { k: "plant", x: 18, y: 11 },
  { k: "plant", x: 45, y: 11 },
  { k: "coffee", x: 42, y: 8 },
  { k: "cooler", x: 44, y: 8 },
  // Sala do gestor
  { k: "shelf", x: 58, y: 5 },
  { k: "trophy", x: 56, y: 5 },
  { k: "chair", x: 53, y: 7, v: "down" },
  { k: "bigdesk", x: 52, y: 8 },
  { k: "chair", x: 52, y: 9.6, v: "up" },
  { k: "chair", x: 54, y: 9.6, v: "up" },
  { k: "sofa", x: 48, y: 5.4, v: "red" },
  { k: "plant", x: 47, y: 11 },
  { k: "palm", x: 59, y: 11 },
  { k: "lamp", x: 47, y: 5 },
  // Equipas
  ...teamDesks(4),
  ...teamDesks(24),
  ...teamDesks(44),
  { k: "plant", x: 4, y: 21 },
  { k: "palm", x: 19, y: 21 },
  { k: "sofa", x: 5, y: 27.6, v: "navy" },
  { k: "plant", x: 19, y: 28 },
  { k: "cabinet", x: 4, y: 24 },
  { k: "cooler", x: 19, y: 25 },
  { k: "palm", x: 24, y: 28 },
  { k: "trophy", x: 37, y: 21 },
  { k: "palm", x: 24, y: 21 },
  { k: "sofa", x: 35, y: 27.6, v: "red" },
  { k: "plant", x: 39, y: 28 },
  { k: "plant", x: 39, y: 21 },
  { k: "shelf", x: 58, y: 21 },
  { k: "palm", x: 44, y: 21 },
  { k: "sofa", x: 45, y: 27.6, v: "teal" },
  { k: "plant", x: 59, y: 28 },
  { k: "cabinet", x: 59, y: 25 },
  // Corredores
  ...[6, 14, 25, 38, 48, 58].map((x) => ({ k: "plant", x, y: 15 })),
  { k: "palm", x: 4, y: 32 },
  { k: "bench", x: 7, y: 32.2 },
  { k: "palm", x: 59, y: 32 },
  { k: "bench", x: 45, y: 32.2 },
  { k: "cooler", x: 29, y: 32 },
  { k: "lamp", x: 34, y: 32 },
  // Entrada, com o sino das vendas ao centro
  { k: "bell", x: BELL.x, y: BELL.y },
  { k: "palm", x: 29, y: 44 },
  // Secretária do Claude
  { k: "chair", x: 33.5, y: 41, v: "down" },
  { k: "desk", x: 33, y: 42, v: "down" },
  { k: "palm", x: 34, y: 44 },
  { k: "plant", x: 29, y: 38 },
  { k: "plant", x: 34, y: 38 },
  // Palco
  { k: "podium", x: 10, y: 39 },
  ...[5, 7, 9, 11].flatMap((x) => [
    { k: "chair", x, y: 41.4, v: "up" },
    { k: "chair", x, y: 43.2, v: "up" },
  ]),
  { k: "palm", x: 4, y: 38 },
  { k: "plant", x: 17, y: 44 },
  // Cabines
  { k: "boothdesk", x: 20, y: 38 },
  { k: "chair", x: 20, y: 39, v: "up" },
  { k: "boothdesk", x: 26, y: 38 },
  { k: "chair", x: 26, y: 39, v: "up" },
  { k: "boothdesk", x: 20, y: 42 },
  { k: "chair", x: 20, y: 43, v: "up" },
  { k: "boothdesk", x: 26, y: 42 },
  { k: "chair", x: 26, y: 43, v: "up" },
  // Café
  { k: "vending", x: 36, y: 38 },
  { k: "counter", x: 42, y: 38 },
  { k: "fridge", x: 47, y: 38 },
  { k: "round", x: 38, y: 41 },
  { k: "chair", x: 37, y: 41, v: "right" },
  { k: "chair", x: 40, y: 41, v: "left" },
  { k: "round", x: 44, y: 42 },
  { k: "chair", x: 43, y: 42, v: "right" },
  { k: "chair", x: 46, y: 42, v: "left" },
  { k: "arcade", x: 36, y: 44 },
  { k: "plant", x: 47, y: 44 },
  // Foco
  { k: "shelf", x: 49, y: 38 },
  { k: "shelf", x: 57, y: 38, v: "b" },
  { k: "desk", x: 50, y: 40, v: "up" },
  { k: "chair", x: 50.5, y: 41, v: "up" },
  { k: "desk", x: 56, y: 40, v: "up" },
  { k: "chair", x: 56.5, y: 41, v: "up" },
  { k: "beanbag", x: 50, y: 43.4, v: "gold" },
  { k: "beanbag", x: 53, y: 43.4, v: "red" },
  { k: "beanbag", x: 56, y: 43.4, v: "teal" },
  { k: "palm", x: 59, y: 44 },
  // Jardim
  ...trees(),
];

/** Árvores à volta do edifício, sempre nos mesmos sítios. */
function trees(): Item[] {
  const out: Item[] = [];
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let x = 0; x < MAP_W; x += 2) {
    out.push({ k: "tree", x: x + (rnd() > 0.5 ? 1 : 0), y: 0, v: rnd() > 0.5 ? "b" : "a" });
    if (x < 28 || x > 34)
      out.push({
        k: rnd() > 0.35 ? "tree" : "bush",
        x: x + (rnd() > 0.5 ? 1 : 0),
        y: rnd() > 0.5 ? 50 : 51,
        v: rnd() > 0.5 ? "b" : "a",
      });
  }
  for (let y = 3; y < 49; y += 3) {
    out.push(
      { k: "tree", x: 0, y: y + Math.round(rnd()), v: rnd() > 0.5 ? "b" : "a" },
      { k: rnd() > 0.4 ? "tree" : "bush", x: 63, y: y + Math.round(rnd()), v: "a" },
    );
  }
  out.push(
    { k: "bush", x: 29, y: 49 },
    { k: "bush", x: 34, y: 49 },
    { k: "bench", x: 26, y: 49 },
    { k: "bench", x: 36, y: 49 },
  );
  return out;
}

/** O que está pendurado nas paredes; `y` é a primeira das duas linhas da parede. */
export const WALL_ITEMS: Item[] = [
  { k: "window", x: 8.5, y: 3 },
  { k: "window", x: 11, y: 3 },
  { k: "logo", x: 14, y: 3 },
  { k: "window", x: 19.5, y: 3 },
  { k: "window", x: 22, y: 3 },
  { k: "board", x: 25, y: 3 },
  { k: "tv", x: 30, y: 3 },
  { k: "clock", x: 35.5, y: 3 },
  { k: "art", x: 37, y: 3, v: "b" },
  { k: "window", x: 39.5, y: 3 },
  { k: "window", x: 42, y: 3 },
  { k: "window", x: 48, y: 3 },
  { k: "window", x: 50.5, y: 3 },
  { k: "board", x: 53, y: 3 },
  ...[5, 25, 45].flatMap((x, i) => [
    { k: "board", x: x + 0.5, y: 19 },
    { k: "sign", x: x + 8.6, y: 19, v: ["SDR", "CLOSERS", "ATENDIMENTO"][i] },
    { k: "clock", x: x + 3.8, y: 19 },
  ]),
  { k: "art", x: 5, y: 13 },
  { k: "art", x: 15, y: 13, v: "b" },
  { k: "art", x: 22, y: 13, v: "c" },
  { k: "art", x: 39, y: 13 },
  { k: "clock", x: 35, y: 13 },
  { k: "art", x: 57, y: 13, v: "c" },
  { k: "art", x: 6, y: 30, v: "c" },
  { k: "art", x: 16, y: 30 },
  { k: "logo", x: 26, y: 30 },
  { k: "art", x: 36, y: 30, v: "b" },
  { k: "art", x: 46, y: 30 },
  { k: "art", x: 56, y: 30, v: "b" },
  { k: "goal", x: 5.5, y: 36 },
  { k: "art", x: 45, y: 36, v: "c" },
  { k: "clock", x: 38, y: 36 },
  { k: "art", x: 51.4, y: 36, v: "b" },
  ...[5, 9, 13, 17, 21, 25, 36, 40, 44, 48, 52, 56].map((x) => ({ k: "facade", x, y: 46 })),
];

/** Tapetes e marcas no chão. */
export const RUGS: Item[] = [
  { k: "rug", x: 8, y: 7, w: 5, h: 4, v: "navy" },
  { k: "rug", x: 51, y: 7, w: 5, h: 4, v: "red" },
  { k: "rug", x: 24, y: 5.6, w: 16, h: 5.2, v: "slate" },
  { k: "stage", x: 5, y: 38, w: 8, h: 2 },
  { k: "plinth", x: 30, y: 36, w: 4, h: 3 },
  { k: "mat", x: 30, y: 40, w: 4, h: 3 },
  { k: "rug", x: 49.5, y: 42.8, w: 8.5, h: 2, v: "plum" },
];

export type Seat = { x: number; y: number; dir: Dir };
/** Lugares sentados, com o centro em azulejos. */
export const SEATS: Seat[] = ITEMS.flatMap((i): Seat[] => {
  if (i.k === "chair") return [{ x: i.x + 0.5, y: i.y + 0.5, dir: (i.v ?? "down") as Dir }];
  if (i.k === "sofa")
    return [0.7, 2.3].map((dx) => ({ x: i.x + dx, y: i.y + 0.6, dir: "down" as Dir }));
  if (i.k === "beanbag") return [{ x: i.x + 0.5, y: i.y + 0.5, dir: "down" }];
  if (i.k === "bench")
    return [0.5, 1.5].map((dx) => ({ x: i.x + dx, y: i.y + 0.5, dir: "down" as Dir }));
  return [];
});

/** Lugar onde cada equipa começa o dia. */
export const seatsIn = (zoneId: string) => SEATS.filter((s) => zoneAt(s.x, s.y).id === zoneId);
export const ENTRANCE = { x: 32, y: 46.5 };
