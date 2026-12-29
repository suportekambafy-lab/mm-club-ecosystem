/**
 * Desenhos em pixel art do escritório, todos originais e feitos em código (sem imagens de terceiros).
 * Um azulejo = 16 píxeis de arte. A luz vem de cima e da esquerda.
 */
import type { Look } from "@/lib/commercial/office/look";
import {
  BUILDING,
  CELLS,
  cellAt,
  FOOTPRINT,
  inside,
  type Item,
  MAP_H,
  MAP_W,
  RUGS,
  WALL_ITEMS,
  ZONES,
} from "@/lib/commercial/office/map";

export const T = 16;
type Ctx = CanvasRenderingContext2D;
export type Sprite = { img: HTMLCanvasElement; ox: number; oy: number };

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

/** Clareia (t > 0) ou escurece (t < 0) uma cor, puxando a sombra para o azul e a luz para o creme. */
export function shade(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16),
    to = t > 0 ? [255, 246, 226] : [16, 24, 52],
    k = Math.abs(t);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) =>
    Math.round(v + (to[i] - v) * k),
  );
  return `#${ch.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
export const pen = (g: Ctx) => (x: number, y: number, w: number, h: number, c: string) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

/** Contorno escuro de 1 píxel à volta do que já está desenhado. */
export function outline(g: Ctx, w: number, h: number, color = "#1b2233") {
  const d = g.getImageData(0, 0, w, h).data,
    a = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 200;
  g.fillStyle = color;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1)))
        g.fillRect(x, y, 1, 1);
}

const NAVY = "#0b2a41",
  NAVY2 = "#143a57",
  GOLD = "#b9915b",
  GOLD_L = "#e2bf87",
  CREAM = "#efe6d5",
  WOOD = "#a9723f",
  WOOD_D = "#83542b",
  WOOD_L = "#c8935a";

/* ---------- letras 3x5 para as placas ---------- */
const FONT: Record<string, number[]> = {
  A: [2, 5, 7, 5, 5],
  B: [6, 5, 6, 5, 6],
  C: [3, 4, 4, 4, 3],
  D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7],
  F: [7, 4, 6, 4, 4],
  G: [3, 4, 5, 5, 3],
  H: [5, 5, 7, 5, 5],
  I: [7, 2, 2, 2, 7],
  J: [1, 1, 1, 5, 2],
  L: [4, 4, 4, 4, 7],
  M: [5, 7, 7, 5, 5],
  N: [6, 5, 5, 5, 5],
  O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4],
  R: [6, 5, 6, 5, 5],
  S: [3, 4, 2, 1, 6],
  T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7],
  V: [5, 5, 5, 5, 2],
};
export function pixelText(g: Ctx, s: string, x: number, y: number, c: string) {
  g.fillStyle = c;
  for (const ch of s) {
    FONT[ch]?.forEach((row, j) => {
      for (let i = 0; i < 3; i++) if (row & (4 >> i)) g.fillRect(x + i, y + j, 1, 1);
    });
    x += 4;
  }
}

/* ---------- móveis ---------- */
type Draw = (r: ReturnType<typeof pen>, g: Ctx, v: string, w: number, h: number) => void;
const FABRIC: Record<string, string> = {
  navy: "#24506f",
  gold: "#c99a4e",
  red: "#b04a44",
  teal: "#3f8c7c",
  slate: "#54708c",
  plum: "#7a5f8f",
};

function leaves(r: ReturnType<typeof pen>, pts: [number, number, number, number][], c: string) {
  for (const [x, y, w, h] of pts) {
    r(x, y, w, h, c);
    r(x, y, w, 1, shade(c, 0.25));
    r(x, y + h - 1, w, 1, shade(c, -0.25));
  }
}
function pot(r: ReturnType<typeof pen>, x: number, y: number, w: number, c = "#c46f4b") {
  r(x, y, w, 2, shade(c, 0.2));
  r(x + 1, y + 2, w - 2, 5, c);
  r(x + w - 3, y + 2, 2, 5, shade(c, -0.25));
}
function monitorFront(r: ReturnType<typeof pen>, x: number, y: number) {
  r(x, y, 12, 8, "#20293a");
  r(x + 1, y + 1, 10, 6, "#7fc4e8");
  r(x + 1, y + 1, 10, 1, "#c4e8f7");
  r(x + 2, y + 3, 5, 1, "#fff");
  r(x + 2, y + 5, 3, 1, "#fff");
  r(x + 8, y + 3, 2, 3, "#2fa866");
  r(x + 5, y + 8, 2, 2, "#3c465a");
}
function monitorBack(r: ReturnType<typeof pen>, x: number, y: number) {
  r(x, y, 12, 8, "#e8ebef");
  r(x, y + 7, 12, 1, "#b9c0ca");
  r(x + 5, y + 3, 2, 2, "#b9c0ca");
  r(x + 5, y + 8, 2, 2, "#8c95a3");
}

/** [altura extra acima do chão, desenho]. A largura e a profundidade vêm de FOOTPRINT. */
const FURNITURE: Record<string, [number, Draw]> = {
  desk: [
    12,
    (r, _g, v) => {
      r(0, 12, 32, 9, "#f2ece0");
      r(0, 12, 32, 1, "#fffaf0");
      r(0, 21, 32, 5, "#cfc4b0");
      r(1, 26, 2, 2, "#8c8272");
      r(29, 26, 2, 2, "#8c8272");
      r(20, 21, 9, 4, "#ddd3c0");
      r(24, 22, 2, 1, GOLD);
      if (v === "up") {
        monitorFront(r, 10, 4);
        r(10, 17, 12, 3, "#cbd2da");
        r(11, 18, 10, 1, "#fff");
        r(24, 16, 2, 3, "#aab3be");
        r(3, 13, 3, 4, "#b8433f");
        r(6, 14, 1, 2, "#b8433f");
        r(26, 12, 5, 4, "#fff");
        r(27, 13, 3, 1, "#9db4c8");
      } else {
        monitorBack(r, 10, 5);
        r(3, 14, 5, 4, "#fff");
        r(4, 15, 3, 1, "#9db4c8");
        r(26, 13, 3, 4, "#2f7f6d");
      }
    },
  ],
  bigdesk: [
    12,
    (r, _g, v) => {
      r(0, 12, 48, 9, WOOD_L);
      r(0, 12, 48, 1, shade(WOOD_L, 0.35));
      r(0, 21, 48, 7, WOOD_D);
      r(3, 22, 12, 5, WOOD);
      r(33, 22, 12, 5, WOOD);
      r(8, 24, 2, 1, GOLD_L);
      r(38, 24, 2, 1, GOLD_L);
      r(18, 22, 12, 5, shade(WOOD_D, -0.2));
      if (v === "gold") {
        r(21, 23, 6, 3, GOLD);
        r(22, 23, 1, 3, GOLD_L);
      }
      monitorBack(r, 11, 4);
      monitorBack(r, 24, 4);
      r(40, 13, 5, 5, "#fff");
      r(41, 14, 3, 1, "#9db4c8");
      r(3, 11, 2, 4, "#2f7f6d");
      r(2, 9, 4, 3, "#3f9c6a");
      r(4, 15, 3, 2, "#c46f4b");
    },
  ],
  boothdesk: [
    8,
    (r) => {
      r(0, 10, 16, 6, WOOD_L);
      r(0, 16, 16, 6, WOOD_D);
      r(0, 10, 16, 1, shade(WOOD_L, 0.35));
      r(2, 3, 12, 8, "#20293a");
      r(3, 4, 10, 6, "#8fd0c0");
      r(4, 5, 4, 4, "#e8b48f");
      r(4, 5, 4, 1, "#4a2e20");
      r(9, 6, 3, 1, "#fff");
    },
  ],
  chair: [
    6,
    (r, _g, v) => {
      const c = "#2f3d52",
        l = "#465872";
      r(7, 15, 2, 5, "#1d2634");
      r(4, 19, 8, 1, "#1d2634");
      if (v === "down") {
        r(3, 3, 10, 9, c);
        r(4, 4, 8, 7, l);
        r(3, 12, 10, 4, l);
        r(3, 15, 10, 1, c);
      } else if (v === "up") {
        r(3, 9, 10, 4, l);
      } else {
        const s = v === "right";
        r(s ? 2 : 11, 4, 3, 10, c);
        r(3, 11, 10, 4, l);
        r(3, 14, 10, 1, c);
      }
    },
  ],
  sofa: [
    6,
    (r, _g, v) => {
      const c = FABRIC[v] ?? FABRIC.navy,
        l = shade(c, 0.18),
        d = shade(c, -0.3);
      r(1, 0, 46, 10, c);
      r(1, 0, 46, 2, l);
      r(5, 8, 38, 8, l);
      r(23, 9, 1, 7, d);
      r(5, 15, 38, 3, c);
      r(0, 5, 5, 14, c);
      r(43, 5, 5, 14, c);
      r(0, 5, 5, 2, l);
      r(43, 5, 5, 2, l);
      r(1, 18, 46, 1, d);
      r(2, 19, 3, 2, "#4a3526");
      r(43, 19, 3, 2, "#4a3526");
      r(7, 4, 7, 6, v === "gold" ? "#f4f1ea" : GOLD_L);
      r(7, 9, 7, 1, GOLD);
    },
  ],
  beanbag: [
    2,
    (r, _g, v) => {
      const c = FABRIC[v] ?? FABRIC.gold;
      r(3, 3, 10, 3, shade(c, 0.2));
      r(1, 6, 14, 8, c);
      r(2, 14, 12, 2, shade(c, -0.25));
      r(3, 6, 5, 2, shade(c, 0.3));
    },
  ],
  bench: [
    0,
    (r) => {
      r(1, 4, 30, 6, WOOD_L);
      r(1, 4, 30, 1, shade(WOOD_L, 0.3));
      r(1, 7, 30, 1, WOOD_D);
      r(1, 10, 30, 2, WOOD_D);
      r(3, 12, 2, 3, "#3c465a");
      r(27, 12, 2, 3, "#3c465a");
    },
  ],
  plant: [
    10,
    (r) => {
      pot(r, 4, 18, 8, "#f0e9dc");
      leaves(
        r,
        [
          [5, 8, 6, 10],
          [2, 10, 4, 7],
          [10, 10, 4, 7],
          [4, 4, 4, 6],
          [8, 3, 4, 7],
        ],
        "#3f9c5f",
      );
      r(7, 7, 1, 10, "#2d7a48");
    },
  ],
  palm: [
    18,
    (r) => {
      pot(r, 3, 26, 10, NAVY2);
      r(7, 14, 2, 12, WOOD_D);
      leaves(
        r,
        [
          [1, 9, 6, 3],
          [9, 9, 6, 3],
          [0, 12, 3, 4],
          [13, 12, 3, 4],
          [4, 5, 4, 5],
          [8, 4, 4, 6],
          [6, 1, 3, 9],
          [3, 13, 3, 4],
          [10, 13, 3, 4],
        ],
        "#37895a",
      );
    },
  ],
  lamp: [
    18,
    (r) => {
      r(7, 9, 2, 20, "#3c465a");
      r(4, 29, 8, 2, "#2a3346");
      r(3, 2, 10, 8, "#f7dfa8");
      r(4, 0, 8, 2, "#fdf0cc");
      r(3, 9, 10, 1, GOLD);
      r(11, 2, 2, 7, "#e6c480");
    },
  ],
  shelf: [
    20,
    (r, _g, v) => {
      r(0, 0, 32, 34, WOOD_D);
      r(0, 0, 32, 2, WOOD_L);
      r(2, 3, 28, 29, shade(WOOD_D, -0.45));
      const cols =
        v === "b"
          ? ["#2f7f6d", "#f4f1ea", GOLD, "#4a6fa5", "#b8433f"]
          : ["#b8433f", GOLD, "#4a6fa5", "#f4f1ea", "#2f7f6d", "#6b4f8f"];
      for (let row = 0; row < 3; row++) {
        const y = 3 + row * 10;
        for (let x = 3, i = row * 2; x < 28; i++) {
          const w = 2 + ((i * 7 + row) % 2),
            hh = 6 + ((i * 5 + row * 3) % 3);
          if ((i * 3 + row) % 8 === 6) {
            r(x, y + 5, 5, 4, "#3f9c5f");
            x += 6;
            continue;
          }
          const c = cols[i % cols.length];
          r(x, y + 9 - hh, w, hh, c);
          r(x, y + 9 - hh, 1, hh, shade(c, 0.25));
          x += w;
        }
        r(1, y + 9, 30, 1, WOOD_L);
      }
    },
  ],
  trophy: [
    18,
    (r) => {
      r(0, 0, 32, 32, NAVY);
      r(0, 0, 32, 1, NAVY2);
      r(2, 3, 28, 26, "#1d4a6b");
      r(2, 15, 28, 1, "#8fb7cf");
      for (const [x, y] of [
        [5, 6],
        [14, 5],
        [23, 6],
        [9, 19],
        [19, 19],
      ]) {
        r(x, y, 5, 4, GOLD_L);
        r(x + 1, y + 4, 3, 2, GOLD);
        r(x + 2, y + 6, 1, 1, GOLD);
        r(x, y + 7, 5, 2, "#6d4a24");
        r(x, y, 1, 4, "#fff3d6");
      }
      r(3, 3, 1, 25, "#4d7c9d");
      r(0, 29, 32, 5, WOOD_D);
    },
  ],
  cabinet: [
    14,
    (r) => {
      r(1, 0, 14, 28, "#b9c2cc");
      r(1, 0, 14, 2, "#dfe5eb");
      for (const y of [3, 11, 19]) {
        r(2, y, 12, 7, "#cdd5dd");
        r(6, y + 2, 4, 1, "#6c7889");
      }
    },
  ],
  table: [
    4,
    (r, _g, _v, w) => {
      r(0, 0, w, 28, WOOD);
      r(0, 0, w, 1, shade(WOOD_L, 0.3));
      r(2, 2, w - 4, 22, WOOD_L);
      for (let x = 10; x < w - 12; x += 46) r(x, 6 + (x % 9), 26, 1, WOOD);
      r(0, 28, w, 5, WOOD_D);
      r(6, 33, 4, 3, "#5d3a1e");
      r(w - 10, 33, 4, 3, "#5d3a1e");
      for (let x = 12; x < w - 14; x += 39) {
        r(x, 4, 10, 6, "#dfe5eb");
        r(x + 1, 5, 8, 4, "#7fa3b8");
        r(x + 2, 17, 10, 6, "#fff");
        r(x + 3, 19, 7, 1, "#9db4c8");
        r(x + 3, 21, 5, 1, "#9db4c8");
      }
      r(w / 2 - 6, 9, 12, 7, GOLD);
      r(w / 2 - 5, 10, 10, 5, NAVY);
      r(w / 2 - 2, 11, 4, 3, GOLD_L);
    },
  ],
  round: [
    2,
    (r) => {
      r(4, 1, 24, 14, "#fbf7ee");
      r(2, 3, 28, 10, "#fbf7ee");
      r(4, 14, 24, 2, "#cfc4b0");
      r(2, 12, 2, 2, "#cfc4b0");
      r(28, 12, 2, 2, "#cfc4b0");
      r(14, 16, 4, 2, "#6c7889");
      r(8, 5, 4, 4, "#fff");
      r(9, 6, 2, 2, "#6b3f22");
      r(20, 6, 4, 4, "#fff");
      r(21, 7, 2, 2, "#6b3f22");
      r(14, 4, 4, 4, "#d98aa0");
      r(15, 8, 2, 2, "#3f9c5f");
    },
  ],
  counter: [
    14,
    (r) => {
      r(0, 10, 80, 6, "#f7f2e6");
      r(0, 10, 80, 1, "#fff");
      r(0, 16, 80, 14, NAVY2);
      for (let x = 1; x < 80; x += 16) {
        r(x, 17, 14, 11, "#1d4a6b");
        r(x + 6, 19, 3, 1, GOLD_L);
      }
      r(6, 0, 14, 12, "#3c465a");
      r(8, 2, 10, 4, "#5c687e");
      r(9, 3, 2, 2, "#e05c4a");
      r(10, 8, 6, 4, "#1d2634");
      r(12, 9, 3, 3, "#fff");
      r(26, 6, 3, 5, "#fff");
      r(30, 6, 3, 5, "#e2bf87");
      r(34, 6, 3, 5, "#fff");
      r(44, 10, 18, 5, "#aeb9c4");
      r(46, 11, 14, 3, "#8594a3");
      r(52, 5, 2, 6, "#cbd2da");
      r(52, 5, 5, 2, "#cbd2da");
      r(67, 6, 9, 5, "#d9a23c");
      r(68, 5, 3, 2, "#b8433f");
      r(72, 5, 3, 2, "#3f9c5f");
    },
  ],
  coffee: [
    10,
    (r) => {
      r(0, 10, 32, 5, "#f7f2e6");
      r(0, 15, 32, 11, NAVY2);
      r(2, 16, 13, 8, "#1d4a6b");
      r(17, 16, 13, 8, "#1d4a6b");
      r(4, 0, 11, 12, "#3c465a");
      r(6, 2, 7, 3, "#5c687e");
      r(7, 7, 5, 4, "#1d2634");
      r(20, 7, 3, 4, "#fff");
      r(24, 7, 3, 4, "#fff");
    },
  ],
  fridge: [
    18,
    (r) => {
      r(1, 0, 14, 33, "#dfe5eb");
      r(1, 0, 14, 1, "#fff");
      r(1, 13, 14, 1, "#9ba7b4");
      r(12, 4, 1, 6, "#7d8997");
      r(12, 16, 1, 8, "#7d8997");
      r(3, 16, 3, 3, "#e2bf87");
      r(4, 21, 4, 3, "#d98aa0");
    },
  ],
  vending: [
    18,
    (r) => {
      r(0, 0, 30, 33, "#b8433f");
      r(0, 0, 30, 2, "#d9675f");
      r(3, 4, 17, 20, "#1d2634");
      for (let y = 5; y < 22; y += 5)
        for (let x = 4; x < 19; x += 4)
          r(x, y, 3, 4, ["#7fc4e8", "#d9a23c", "#3f9c5f", "#f4f1ea"][(x + y) % 4]);
      r(22, 6, 6, 8, "#8a2f2c");
      r(23, 7, 4, 2, "#8fd0c0");
      r(4, 26, 15, 4, "#5e1f1d");
    },
  ],
  cooler: [
    14,
    (r) => {
      r(3, 0, 10, 10, "#9fd6ef");
      r(4, 1, 3, 7, "#d7f1fb");
      r(2, 10, 12, 17, "#eef2f5");
      r(2, 26, 12, 2, "#b9c2cc");
      r(5, 13, 2, 2, "#4a6fa5");
      r(9, 13, 2, 2, "#b8433f");
      r(4, 17, 8, 3, "#c5ced7");
    },
  ],
  arcade: [
    20,
    (r) => {
      r(1, 0, 14, 34, "#4b3a7c");
      r(1, 0, 14, 5, "#e2bf87");
      r(3, 1, 10, 3, "#b8433f");
      r(3, 7, 10, 8, "#10202b");
      r(4, 9, 2, 2, "#ffd766");
      r(8, 8, 1, 1, "#fff");
      r(10, 11, 2, 2, "#e05c4a");
      r(6, 13, 3, 1, "#7fc4e8");
      r(1, 17, 14, 4, "#6b54a8");
      r(4, 17, 2, 2, "#e05c4a");
      r(9, 18, 1, 1, "#ffd766");
      r(11, 18, 1, 1, "#7fc4e8");
      r(3, 23, 10, 8, "#3a2c63");
    },
  ],
  // Só a estrutura: o sino, que balança, é desenhado à parte (bellSprite).
  bell: [
    34,
    (r) => {
      r(-6, 44, 44, 5, "#8d8576");
      r(-6, 44, 44, 2, "#b3ab9a");
      r(-5, 5, 4, 40, WOOD_D);
      r(-5, 5, 2, 40, WOOD_L);
      r(33, 5, 4, 40, WOOD_D);
      r(33, 5, 2, 40, WOOD_L);
      r(-7, 2, 46, 5, WOOD_L);
      r(-7, 2, 46, 1, shade(WOOD_L, 0.3));
      r(-7, 6, 46, 1, WOOD_D);
      r(-5, 0, 42, 2, NAVY2);
      r(14, 0, 4, 2, GOLD);
      r(-1, 7, 3, 3, WOOD_D);
      r(30, 7, 3, 3, WOOD_D);
    },
  ],
  podium: [
    10,
    (r) => {
      r(1, 2, 14, 5, WOOD_L);
      r(1, 2, 14, 1, shade(WOOD_L, 0.3));
      r(3, 7, 10, 17, NAVY2);
      r(6, 12, 4, 4, GOLD);
      r(7, 0, 1, 3, "#3c465a");
      r(6, 0, 3, 1, "#3c465a");
    },
  ],
  tree: [
    32,
    (r, _g, v) => {
      const c = v === "b" ? "#4f9a52" : "#3f8a50",
        l = shade(c, 0.22),
        d = shade(c, -0.24);
      r(6, 32, 5, 14, "#7a5230");
      r(6, 32, 2, 14, "#96683f");
      r(0, 4, 16, 26, c);
      r(-4, 9, 24, 17, c);
      r(-6, 13, 28, 9, c);
      r(3, 1, 10, 4, c);
      r(2, 29, 12, 3, d);
      r(-4, 23, 24, 3, d);
      r(0, 26, 16, 3, d);
      r(14, 16, 7, 6, d);
      r(3, 3, 7, 3, l);
      r(-3, 11, 6, 3, l);
      r(5, 10, 6, 2, l);
      r(-1, 18, 4, 2, l);
      r(10, 19, 4, 2, l);
      r(6, 24, 3, 2, c);
    },
  ],
  bush: [
    2,
    (r) => {
      leaves(
        r,
        [
          [0, 6, 16, 9],
          [3, 3, 10, 6],
        ],
        "#4f9a52",
      );
      r(4, 8, 2, 2, "#f0a6b8");
      r(10, 10, 2, 2, "#fff");
      r(8, 5, 2, 2, "#f0a6b8");
    },
  ],
};
const NO_OUTLINE = new Set(["stage", "mat"]);

const cache = new Map<string, Sprite>();
export function furnitureSprite(i: Item): Sprite {
  const key = `${i.k}|${i.v ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [fw, fh] = FOOTPRINT[i.k],
    [up, draw] = FURNITURE[i.k],
    w = fw * T,
    h = fh * T + up,
    pad = 8;
  const [img, g] = makeCanvas(w + pad * 2, h + pad * 2);
  g.translate(pad, pad);
  draw(pen(g), g, i.v ?? "", w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!NO_OUTLINE.has(i.k)) outline(g, img.width, img.height);
  const s = { img, ox: -pad, oy: -up - pad };
  cache.set(key, s);
  return s;
}
/** O sino de latão, inclinado de -4 a 4. O eixo fica em (18, 0) e o badalo vai para o outro lado. */
const bells = new Map<number, HTMLCanvasElement>();
export const BELL_W = 36;
export function bellSprite(tilt: number): HTMLCanvasElement {
  const hit = bells.get(tilt);
  if (hit) return hit;
  const [img, g] = makeCanvas(BELL_W, 34),
    r = pen(g);
  // [linha, metade da largura]: ombro redondo, cintura e boca aberta.
  const half = [3, 5, 6, 7, 7, 7, 7, 7, 8, 8, 8, 8, 9, 9, 10, 11, 12, 12];
  const at = (row: number) => 18 + Math.round((tilt * row) / 14);
  r(at(0) - 1, 1, 2, 3, "#6d4a24");
  r(at(3) - 2, 3, 4, 2, "#b57f22");
  const clap = 18 - Math.round(tilt * 0.6) + Math.round((tilt * 22) / 14);
  r(clap - 1, 21, 2, 4, "#6d4a24");
  r(clap - 2, 24, 4, 3, "#4a3420");
  half.forEach((h, i) => {
    const y = 5 + i,
      x = at(y);
    r(x - h, y, h * 2, 1, "#e8b84b");
    r(x - h + 1, y, Math.max(1, Math.round(h * 0.35)), 1, "#fff0be");
    r(x + h - Math.round(h * 0.55), y, Math.round(h * 0.55), 1, "#c8922f");
    r(x + h - 2, y, 2, 1, "#a06f1c");
  });
  r(at(9) - 7, 9, 14, 1, "#a06f1c");
  r(at(20) - 11, 20, 22, 1, "#a06f1c");
  outline(g, BELL_W, 34);
  bells.set(tilt, img);
  return img;
}
/** Encosto da cadeira vista de trás: desenha-se por cima de quem está sentado de costas. */
let backrest: HTMLCanvasElement | null = null;
export function chairBack(): HTMLCanvasElement {
  if (backrest) return backrest;
  const [img, g] = makeCanvas(18, 16),
    r = pen(g);
  r(3, 2, 12, 9, "#2f3d52");
  r(4, 3, 10, 2, "#465872");
  r(8, 11, 2, 3, "#1d2634");
  outline(g, 18, 16);
  return (backrest = img);
}

/** Onde vai o símbolo do MM Club, em píxeis do mapa: nas placas da parede e no tapete da entrada. */
export const LOGOS = [
  ...WALL_ITEMS.filter((i) => i.k === "logo").map((i) => ({
    x: i.x * T + 5,
    y: i.y * T + 3.5,
    size: 20,
  })),
  ...RUGS.filter((i) => i.k === "mat").map((i) => ({
    x: (i.x + (i.w ?? 1) / 2) * T - 19,
    y: (i.y + (i.h ?? 1) / 2) * T - 19,
    size: 38,
  })),
];

/* ---------- fundo: chão, paredes, tapetes e o que está na parede ---------- */
export function seeded(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const PAVE = ["#d3cdc1", "#cbc4b7"];
/** Passeio da rua, à volta do edifício. */
export function pavement(r: ReturnType<typeof pen>, x: number, y: number) {
  const c = PAVE[(x + y) & 1];
  r(x * T, y * T, T, T, seeded(x, y) > 0.86 ? shade(c, -0.06) : c);
  r(x * T, y * T + 15, T, 1, "#bcb4a5");
  r(x * T + 15, y * T, 1, T, "#bcb4a5");
}

function floorTile(
  r: ReturnType<typeof pen>,
  kind: string,
  [a, b]: [string, string],
  x: number,
  y: number,
) {
  const px = x * T,
    py = y * T;
  if (kind === "wood") {
    for (let i = 0; i < 4; i++) {
      const c = seeded(Math.floor((x + i * 2) / 3), y * 4 + i) > 0.5 ? a : b;
      r(px, py + i * 4, T, 4, c);
      r(px, py + i * 4 + 3, T, 1, shade(b, -0.16));
      if ((x + i * 2) % 3 === 0) r(px, py + i * 4, 1, 3, shade(b, -0.16));
    }
  } else if (kind === "check") {
    r(px, py, T, T, (x + y) % 2 ? a : b);
    r(px, py, T, 1, shade((x + y) % 2 ? a : b, 0.2));
  } else if (kind === "stone") {
    r(px, py, T, T, seeded(x, y) > 0.5 ? a : b);
    r(px, py + 15, T, 1, shade(b, -0.12));
    r(px + (y % 2 ? 15 : 7), py, 1, T, shade(b, -0.12));
  } else {
    r(px, py, T, T, (x + y) % 2 ? a : b);
    for (let i = 0; i < 3; i++)
      r(
        px + Math.floor(seeded(x + i, y) * 15),
        py + Math.floor(seeded(x, y + i) * 15),
        1,
        1,
        shade(a, 0.14),
      );
  }
}

const WALL_DRAW: Record<string, (r: ReturnType<typeof pen>, g: Ctx, v: string) => void> = {
  window: (r) => {
    r(0, 5, 30, 20, "#fff");
    r(2, 7, 26, 16, "#a7dcf2");
    r(2, 7, 26, 5, "#cdeefb");
    r(5, 15, 9, 3, "#fff");
    r(17, 11, 8, 3, "#fff");
    r(2, 19, 26, 4, "#8cc79a");
    r(14, 7, 2, 16, "#fff");
    r(-1, 25, 32, 2, "#d9cdb8");
  },
  facade: (r) => {
    r(0, 5, 30, 18, "#fff");
    r(2, 7, 26, 14, "#ffe2a3");
    r(2, 7, 26, 4, "#fff0c9");
    r(14, 7, 2, 14, "#fff");
    r(-1, 23, 32, 3, "#4f9a52");
    r(3, 22, 2, 2, "#f0a6b8");
    r(12, 22, 2, 2, "#fff");
    r(23, 22, 2, 2, "#f0a6b8");
  },
  // Porta da rua, sempre fechada: o escritório é cá dentro.
  entrance: (r) => {
    r(-2, 1, 36, 31, "#1b2233");
    r(-1, 2, 34, 30, GOLD);
    r(1, 4, 30, 28, "#24506f");
    for (const x of [2, 17]) {
      r(x, 5, 13, 26, "#8fc4dc");
      r(x + 2, 6, 3, 23, "#c9e8f4");
    }
    r(13, 16, 1, 6, GOLD_L);
    r(18, 16, 1, 6, GOLD_L);
  },
  board: (r) => {
    r(0, 3, 44, 22, "#aeb9c4");
    r(2, 5, 40, 18, "#fff");
    r(5, 8, 12, 2, "#24506f");
    r(5, 12, 16, 1, "#9db4c8");
    r(5, 15, 13, 1, "#9db4c8");
    r(25, 8, 5, 5, "#ffe08a");
    r(32, 8, 5, 5, "#f6b3c0");
    r(25, 15, 5, 5, "#a9dcc4");
    r(32, 15, 5, 5, "#ffe08a");
    r(6, 24, 6, 2, "#b8433f");
  },
  tv: (r) => {
    r(0, 1, 76, 26, "#1d2634");
    r(2, 3, 72, 21, "#0f3552");
    for (let i = 0; i < 8; i++) {
      const h = [5, 7, 6, 10, 9, 13, 12, 16][i];
      r(36 + i * 4, 21 - h, 3, h, i === 7 ? GOLD_L : "#4f9ac0");
    }
    r(6, 7, 18, 2, "#fff");
    r(6, 11, 12, 1, "#7fa3b8");
    r(6, 14, 22, 4, "#24506f");
    r(6, 14, 17, 4, GOLD);
  },
  clock: (r) => {
    r(3, 5, 10, 12, "#fff");
    r(2, 7, 12, 8, "#fff");
    r(7, 7, 1, 5, NAVY);
    r(8, 11, 3, 1, NAVY);
    r(3, 17, 10, 1, "#b9ac96");
  },
  // O símbolo verdadeiro desenha-se por cima, no motor (LOGOS), para ficar nítido.
  logo: (r) => {
    r(3, 2, 24, 23, GOLD);
    r(4, 3, 22, 21, NAVY);
  },
  art: (r, _g, v) => {
    r(0, 4, 26, 18, WOOD_D);
    r(2, 6, 22, 14, v === "b" ? "#f3d9b0" : v === "c" ? "#dfe8ee" : "#cfe7e2");
    if (v === "b") {
      r(2, 14, 22, 6, "#c46f4b");
      r(9, 8, 7, 7, "#e8a04b");
      r(4, 16, 18, 2, "#a8482e");
    } else if (v === "c") {
      r(4, 8, 8, 10, NAVY2);
      r(12, 11, 9, 7, GOLD);
      r(8, 13, 6, 6, "#b8433f");
    } else {
      r(2, 15, 22, 5, "#3f8a6c");
      r(5, 10, 6, 6, "#5d7f95");
      r(11, 8, 8, 8, "#476a81");
      r(14, 8, 2, 2, "#fff");
    }
  },
  sign: (r, g, v) => {
    const w = v.length * 4 + 7;
    r(0, 5, w, 13, GOLD);
    r(1, 6, w - 2, 11, NAVY);
    pixelText(g, v, 4, 9, GOLD_L);
  },
  goal: (r) => {
    r(0, 0, 124, 30, "#1d2634");
    r(2, 2, 120, 25, "#0f3552");
  },
};

export function drawBackground(): HTMLCanvasElement {
  const [img, g] = makeCanvas(MAP_W * T, MAP_H * T),
    r = pen(g);
  const lobby = ["#e2d6c1", "#dacdb6"] as [string, string];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      const cell = CELLS[y * MAP_W + x],
        px = x * T,
        py = y * T;
      if (cell === "street") pavement(r, x, y);
      else if (cell === "path") floorTile(r, "stone", ["#d8cbb2", "#cfc1a6"], x, y);
      else if (cell === "floor") {
        const z = ZONES.find((k) => inside(k, x, y));
        floorTile(r, z?.floor ?? "stone", z?.colors ?? lobby, x, y);
      }
    }
  // Tapetes, palco e capacho.
  for (const i of RUGS) {
    const x = i.x * T,
      y = i.y * T,
      w = (i.w ?? 1) * T,
      h = (i.h ?? 1) * T;
    if (i.k === "rug") {
      const c = FABRIC[i.v ?? "navy"];
      r(x, y, w, h, c);
      r(x + 2, y + 2, w - 4, h - 4, shade(c, 0.35));
      r(x + 3, y + 3, w - 6, h - 6, c);
      for (let k = 8; k < w - 10; k += 12) {
        r(x + k, y + 6, 4, 1, shade(c, 0.22));
        r(x + k, y + h - 7, 4, 1, shade(c, 0.22));
      }
      for (let k = 0; k < h; k += 2) {
        r(x - 1, y + k, 1, 1, shade(c, 0.5));
        r(x + w, y + k, 1, 1, shade(c, 0.5));
      }
    }
    if (i.k === "stage") {
      r(x, y, w, h, WOOD_L);
      for (let k = 0; k < w; k += 12) r(x + k, y, 1, h, WOOD);
      r(x, y + h - 5, w, 5, WOOD_D);
      r(x, y + h - 6, w, 1, GOLD_L);
      r(x, y + h, w, 3, "rgba(10,20,40,.25)");
    }
    if (i.k === "plinth") {
      r(x + 4, y, w - 8, h, GOLD);
      r(x, y + 4, w, h - 8, GOLD);
      r(x + 5, y + 1, w - 10, h - 2, NAVY);
      r(x + 1, y + 5, w - 2, h - 10, NAVY);
      r(x + 6, y + 4, w - 12, h - 8, NAVY2);
      r(x + 4, y + 6, w - 8, h - 12, NAVY2);
    }
    if (i.k === "mat") {
      r(x, y, w, h, NAVY);
      r(x + 2, y + 2, w - 4, h - 4, GOLD);
      r(x + 3, y + 3, w - 6, h - 6, NAVY2);
    }
  }
  // Paredes: topo azul-marinho e, onde há chão por baixo, a face clara com rodapé.
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (cellAt(x, y) !== "wall") continue;
      const px = x * T,
        py = y * T,
        open1 = cellAt(x, y + 1) !== "wall",
        open2 = cellAt(x, y + 2) !== "wall";
      if (open1 || open2) {
        const facade = y >= BUILDING.y + BUILDING.h - 2,
          base = facade ? "#d9cbb1" : CREAM;
        r(px, py, T, T, base);
        if (open2 && !open1) {
          r(px, py, T, 2, shade(base, -0.22));
          r(px, py + 2, T, 1, shade(base, 0.4));
        }
        if (open1) {
          r(px, py + 9, T, 1, shade(base, -0.12));
          r(px, py + 11, T, 4, WOOD);
          r(px, py + 11, T, 1, WOOD_L);
          r(px, py + 15, T, 1, shade(WOOD_D, -0.3));
        }
        if (cellAt(x - 1, y) !== "wall") r(px, py, 2, T, shade(base, -0.18));
        if (cellAt(x + 1, y) !== "wall") r(px + 14, py, 2, T, shade(base, -0.28));
      } else {
        r(px, py, T, T, NAVY);
        if (cellAt(x, y - 1) !== "wall") r(px, py, T, 2, "#2b5878");
        if (cellAt(x - 1, y) !== "wall") r(px, py, 2, T, "#2b5878");
        if (cellAt(x + 1, y) !== "wall") r(px + 14, py, 2, T, "#071d2f");
      }
    }
  for (const i of WALL_ITEMS) {
    g.save();
    g.translate(Math.round(i.x * T), i.y * T);
    WALL_DRAW[i.k](r, g, i.v ?? "");
    g.restore();
  }
  // Sombra das paredes no chão e luz das janelas.
  for (let y = 1; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++)
      if (cellAt(x, y) === "floor") {
        if (cellAt(x, y - 1) === "wall") {
          r(x * T, y * T, T, 5, "rgba(20,28,58,.16)");
          r(x * T, y * T + 5, T, 2, "rgba(20,28,58,.08)");
        }
        if (cellAt(x - 1, y) === "wall") r(x * T, y * T, 3, T, "rgba(20,28,58,.13)");
      }
  g.fillStyle = "rgba(255,240,200,.17)";
  for (const i of WALL_ITEMS)
    if (i.k === "window") {
      const x = i.x * T,
        y = 5 * T;
      g.beginPath();
      g.moveTo(x + 2, y);
      g.lineTo(x + 28, y);
      g.lineTo(x + 52, y + 62);
      g.lineTo(x + 26, y + 62);
      g.fill();
    }
  // Vidro das cabines.
  for (const z of ZONES)
    if (z.id.startsWith("cabine")) {
      r(z.x * T, (z.y + z.h) * T - 2, z.w * T, 2, "rgba(190,225,240,.85)");
      const right = z.x > 22;
      r(right ? z.x * T : (z.x + z.w) * T - 2, z.y * T, 2, 14, "rgba(190,225,240,.85)");
      r(right ? z.x * T : (z.x + z.w) * T - 2, (z.y + 2) * T + 4, 2, 12, "rgba(190,225,240,.85)");
    }
  return img;
}

/** Porta de vidro, fechada quando a sala está trancada. */
export function doorSprite(locked: boolean): HTMLCanvasElement {
  const [img, g] = makeCanvas(32, 32),
    r = pen(g);
  if (locked) {
    r(0, 0, 32, 31, "#24506f");
    r(2, 2, 13, 27, "#8fc4dc");
    r(17, 2, 13, 27, "#8fc4dc");
    r(4, 4, 3, 22, "#c9e8f4");
    r(19, 4, 3, 22, "#c9e8f4");
    r(12, 12, 8, 8, GOLD);
    r(13, 13, 6, 6, GOLD_L);
    r(15, 15, 2, 3, NAVY);
  } else {
    r(0, 0, 4, 31, "#24506f");
    r(28, 0, 4, 31, "#24506f");
    r(1, 1, 2, 28, "#c9e8f4");
    r(29, 1, 2, 28, "#c9e8f4");
  }
  return img;
}

/* ---------- bonecos ---------- */
export type Facing = "down" | "up" | "right";
export const AV_W = 20,
  AV_H = 32,
  AV_FEET = 30;
/** Boneco de 17x24 com folga para o penteado e o contorno. frame: 0 parado, 1 e 2 a andar. */
export function avatarSprite(
  look: Look,
  facing: Facing,
  frame: number,
  sitting: boolean,
): HTMLCanvasElement {
  const [img, g] = makeCanvas(AV_W, AV_H),
    r = pen(g);
  g.translate(2, 6);
  const sk = look.skin,
    skD = shade(sk, -0.18),
    hr = look.hairColor,
    hrL = shade(hr, 0.22),
    hrD = shade(hr, -0.3),
    sh = look.shirt,
    shD = shade(sh, sh === "#072135" || sh === "#2b2b30" ? 0.16 : -0.2);
  const suit = look.outfit === "fato",
    pants = suit ? shD : "#33415a",
    shoe = suit ? "#2b1c14" : "#f1ede4",
    by = sitting ? 2 : frame ? -1 : 0;
  const side = facing === "right";
  // Pernas
  if (!sitting) {
    if (side) {
      const a = frame === 1 ? 2 : frame === 2 ? -2 : 0;
      r(6 - a, 19, 3, 3, shade(pants, -0.25));
      r(6 - a, 22, 4, 2, shade(shoe, -0.2));
      r(6 + a, 19, 3, 3, pants);
      r(6 + a, 22, 4, 2, shoe);
    } else {
      r(5, 19, 3, frame === 1 ? 2 : 4, pants);
      r(5, frame === 1 ? 21 : 22, 3, 2, shoe);
      r(9, 19, 3, frame === 2 ? 2 : 4, pants);
      r(9, frame === 2 ? 21 : 22, 3, 2, shoe);
      r(8, 19, 1, 2, shade(pants, -0.3));
    }
  } else {
    r(5, 20, 7, 2, pants);
    if (facing !== "up") {
      r(5, 21, 3, 2, shoe);
      r(9, 21, 3, 2, shoe);
    }
  }
  // Corpo
  const b = 13 + by;
  if (side) {
    r(5, b, 7, 7, sh);
    r(5, b + 5, 7, 2, shD);
    const swing = frame === 1 ? -1 : frame === 2 ? 1 : 0;
    r(7 + swing, b + 1, 3, 5, shD);
    r(7 + swing, b + 5, 3, 2, sk);
    if (look.outfit === "fato") r(11, b, 1, 4, "#fff");
    if (look.outfit === "hoodie") r(4, b, 3, 2, shD);
  } else {
    r(4, b, 9, 7, sh);
    r(4, b + 5, 9, 2, shD);
    const l = frame === 1 ? 1 : 0,
      q = frame === 2 ? 1 : 0;
    r(2, b + 1, 2, 5 - l, shD);
    r(13, b + 1, 2, 5 - q, shD);
    r(2, b + 5 - l, 2, 2, sk);
    r(13, b + 5 - q, 2, 2, sk);
    if (facing === "down") {
      if (suit) {
        r(7, b, 3, 4, "#fff");
        r(8, b + 1, 1, 4, GOLD);
        r(6, b, 1, 4, shD);
        r(10, b, 1, 4, shD);
      }
      if (look.outfit === "camisa") {
        r(6, b, 2, 1, shade(sh, 0.5));
        r(9, b, 2, 1, shade(sh, 0.5));
        r(8, b + 1, 1, 5, shD);
      }
      if (look.outfit === "hoodie") {
        r(5, b, 7, 1, shD);
        r(6, b + 2, 1, 2, "#fff");
        r(10, b + 2, 1, 2, "#fff");
        r(6, b + 4, 5, 2, shD);
      }
      if (look.outfit === "tshirt") r(7, b, 3, 1, sk);
    } else if (look.outfit === "hoodie") r(5, b, 7, 3, shD);
  }
  // Cabeça
  const h = 2 + by;
  r(3, h + 1, 11, 9, sk);
  r(4, h, 9, 11, sk);
  r(4, h + 10, 9, 1, skD);
  if (facing === "down") {
    r(2, h + 5, 1, 3, sk);
    r(14, h + 5, 1, 3, sk);
    r(5, h + 5, 2, 3, "#1d2030");
    r(10, h + 5, 2, 3, "#1d2030");
    r(5, h + 5, 1, 1, "#fff");
    r(10, h + 5, 1, 1, "#fff");
    r(4, h + 8, 1, 1, "#e58f86");
    r(12, h + 8, 1, 1, "#e58f86");
    r(7, h + 9, 3, 1, shade(sk, -0.4));
    if (look.extra === "barba") {
      r(3, h + 8, 1, 2, hr);
      r(13, h + 8, 1, 2, hr);
      r(4, h + 9, 9, 2, hr);
      r(7, h + 9, 3, 1, shade(sk, -0.45));
    }
    if (look.extra === "oculos") {
      for (const x of [4, 9]) {
        r(x, h + 4, 4, 5, "#3a4256");
        r(x + 1, h + 5, 2, 3, "#dceff7");
        r(x + 1, h + 6, 2, 2, "#1d2030");
      }
      r(8, h + 6, 1, 1, "#3a4256");
    }
  } else if (side) {
    r(6, h + 5, 2, 3, skD);
    r(11, h + 5, 2, 3, "#1d2030");
    r(11, h + 5, 1, 1, "#fff");
    r(14, h + 6, 1, 2, sk);
    r(11, h + 9, 2, 1, shade(sk, -0.4));
    if (look.extra === "barba") {
      r(8, h + 9, 6, 2, hr);
      r(7, h + 8, 1, 2, hr);
    }
    if (look.extra === "oculos") {
      r(10, h + 4, 4, 5, "#3a4256");
      r(11, h + 5, 2, 3, "#dceff7");
      r(11, h + 6, 2, 2, "#1d2030");
      r(6, h + 5, 4, 1, "#3a4256");
    }
  }
  // Cabelo
  const st = look.hair,
    back = facing === "up";
  const cap = (c: string) => {
    r(4, h - 1, 9, 2, c);
    r(3, h, 11, 3, c);
  };
  if (st !== "careca" || back) {
    if (st === "careca") {
      r(3, h + 7, 11, 2, shade(sk, -0.12));
    } else if (st === "lenco") {
      const c = sh === "#072135" ? "#b9915b" : shade(sh, 0.12),
        d = shade(c, -0.2);
      r(3, h - 1, 11, 4, c);
      r(2, h + 1, 2, 11, c);
      r(13, h + 1, 2, 11, c);
      if (back) r(3, h, 11, 12, c);
      if (side) r(2, h, 7, 11, c);
      r(4, h + 10, 9, 3, d);
      r(4, h - 1, 7, 1, shade(c, 0.3));
    } else if (st === "bone") {
      const c = shade(sh, 0.05);
      r(4, h - 2, 9, 2, c);
      r(3, h, 11, 3, c);
      r(5, h - 1, 4, 1, shade(c, 0.3));
      if (back) {
        r(3, h + 3, 11, 5, hr);
        r(6, h + 2, 5, 1, sk);
      } else if (side) {
        r(12, h + 2, 5, 1, shade(c, -0.25));
        r(3, h + 3, 4, 5, hr);
      } else {
        r(3, h + 3, 11, 1, shade(c, -0.3));
        r(2, h + 3, 1, 3, hr);
        r(14, h + 3, 1, 3, hr);
      }
    } else {
      cap(hr);
      r(5, h - 1, 5, 1, hrL);
      if (back) {
        r(3, h, 11, 9, hr);
        r(2, h + 2, 1, 5, hr);
        r(14, h + 2, 1, 5, hr);
        r(4, h + 2, 5, 1, hrL);
        r(4, h + 8, 9, 1, hrD);
      } else if (side) {
        r(2, h + 1, 5, 7, hr);
        r(3, h + 7, 3, 1, hrD);
        r(12, h + 2, 2, 1, hr);
      } else {
        r(3, h + 3, 1, 2, hr);
        r(13, h + 3, 1, 2, hr);
        r(5, h + 3, 3, 1, hr);
      }
      if (st === "risco") {
        if (!back) {
          r(4, h + 2, side ? 8 : 6, 2, hr);
          r(5, h, 4, 1, hrL);
        }
        r(4, h - 2, 6, 1, hr);
      }
      if (st === "comprido") {
        if (back) {
          r(2, h + 3, 13, 12, hr);
          r(4, h + 4, 1, 9, hrL);
          r(9, h + 5, 1, 8, hrL);
          r(3, h + 14, 11, 1, hrD);
        } else if (side) {
          r(1, h + 2, 6, 13, hr);
          r(2, h + 4, 1, 9, hrL);
        } else {
          r(1, h + 2, 3, 13, hr);
          r(13, h + 2, 3, 13, hr);
          r(2, h + 4, 1, 9, hrL);
          r(4, h + 2, 4, 2, hr);
        }
      }
      if (st === "coque") {
        r(side ? 1 : 6, h - 4, 5, 4, hr);
        r(side ? 2 : 7, h - 4, 2, 1, hrL);
        if (!back && !side) {
          r(3, h + 3, 1, 4, hr);
          r(13, h + 3, 1, 4, hr);
        }
      }
      if (st === "caracois") {
        for (const [x, y] of [
          [2, 0],
          [5, -2],
          [8, -2],
          [11, -1],
          [13, 1],
          [1, 3],
          [14, 4],
          [1, 6],
        ])
          if (!(side && x > 11 && y > 2)) {
            r(x, h + y, 3, 3, hr);
            r(x, h + y, 1, 1, hrL);
          }
      }
      if (st === "afro") {
        r(3, h - 4, 11, 4, hr);
        r(1, h - 2, 15, 6, hr);
        r(0, h, 17, 4, hr);
        r(4, h - 3, 5, 1, hrL);
        if (!back) {
          r(1, h + 4, side ? 5 : 2, 4, hr);
          if (!side) r(14, h + 4, 2, 4, hr);
        }
      }
      if (st === "trancas") {
        const xs = back ? [3, 6, 9, 12] : side ? [2, 4] : [2, 13];
        for (const x of xs) for (let k = 0; k < 6; k++) r(x, h + 5 + k * 2, 2, 2, k % 2 ? hr : hrL);
        r(4, h + 1, 1, 2, hrD);
        r(8, h, 1, 3, hrD);
        r(12, h + 1, 1, 2, hrD);
      }
    }
  } else {
    r(5, h, 4, 1, shade(sk, 0.35));
  }
  if (look.extra === "auscultadores") {
    r(4, h - 2, 9, 1, "#1d2634");
    r(3, h - 1, 1, 2, "#1d2634");
    r(13, h - 1, 1, 2, "#1d2634");
    if (side) {
      r(5, h + 4, 4, 4, GOLD);
      r(6, h + 5, 2, 2, "#1d2634");
      r(9, h + 8, 3, 1, "#1d2634");
    } else {
      r(1, h + 3, 3, 5, GOLD);
      r(13, h + 3, 3, 5, GOLD);
      r(1, h + 3, 1, 5, "#1d2634");
      r(15, h + 3, 1, 5, "#1d2634");
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(g, AV_W, AV_H);
  return img;
}

/** Onde fica o símbolo MM no peito do robô, a contar do canto do desenho. */
export const ROBOT_LOGO = { x: 7, y: 19.6, size: 7 };

/** O assistente: um robô dourado, para ninguém o confundir com um colega. */
export function robotSprite(facing: Facing, frame: number, sitting: boolean): HTMLCanvasElement {
  const [img, g] = makeCanvas(AV_W, AV_H),
    r = pen(g);
  g.translate(2, 6);
  const body = "#e3b85c",
    dark = "#b07f2e",
    light = "#f8e09a",
    trim = "#fff3cf",
    navy = "#0b2a45",
    eye = "#7fe6ff",
    side = facing === "right",
    by = sitting ? 2 : frame ? -1 : 0,
    b = 13 + by,
    h = 2 + by;
  if (sitting) r(5, 20, 7, 2, dark);
  else if (side) {
    const a = frame === 1 ? 2 : frame === 2 ? -2 : 0;
    r(6 - a, 19, 3, 3, dark);
    r(6 - a, 22, 4, 2, trim);
    r(6 + a, 19, 3, 3, body);
    r(6 + a, 22, 4, 2, trim);
  } else {
    r(5, 19, 3, frame === 1 ? 2 : 4, dark);
    r(5, frame === 1 ? 21 : 22, 3, 2, trim);
    r(9, 19, 3, frame === 2 ? 2 : 4, dark);
    r(9, frame === 2 ? 21 : 22, 3, 2, trim);
  }
  // Corpo
  r(side ? 5 : 4, b, side ? 7 : 9, 7, body);
  r(side ? 5 : 4, b + 5, side ? 7 : 9, 2, dark);
  if (side) r(7 + (frame === 1 ? -1 : frame === 2 ? 1 : 0), b + 1, 3, 5, dark);
  else {
    r(2, b + 1, 2, frame === 1 ? 4 : 5, dark);
    r(13, b + 1, 2, frame === 2 ? 4 : 5, dark);
    if (facing === "down") {
      // Placa azul, onde o motor desenha o símbolo verdadeiro.
      r(4, b, 9, 7, navy);
      r(4, b, 9, 1, dark);
    } else r(6, b + 1, 5, 3, dark);
  }
  // Cabeça, com antena e visor
  r(8, h - 4, 1, 4, dark);
  r(7, h - 6, 3, 3, trim);
  r(3, h + 1, 11, 9, body);
  r(4, h, 9, 11, body);
  r(4, h + 10, 9, 1, dark);
  r(5, h, 6, 1, light);
  r(4, h + 1, 2, 1, light);
  if (facing === "down") {
    r(2, h + 4, 1, 4, trim);
    r(14, h + 4, 1, 4, trim);
    r(4, h + 3, 9, 6, navy);
    r(5, h + 4, 2, 3, eye);
    r(10, h + 4, 2, 3, eye);
    r(7, h + 7, 3, 1, eye);
  } else if (side) {
    r(5, h + 4, 2, 4, trim);
    r(9, h + 3, 5, 6, navy);
    r(11, h + 4, 2, 3, eye);
  } else r(5, h + 3, 7, 5, dark);
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(g, AV_W, AV_H);
  return img;
}
