/**
 * A cidade à volta do escritório: ruas, edifícios, carros e gente a passar. É só cenário, cada
 * navegador faz o seu; o mapa onde se anda continua a acabar no passeio (MAP_W × MAP_H).
 */
import {
  HAIR_COLORS,
  HAIR_STYLES,
  type Look,
  OUTFITS,
  SHIRTS,
  SKINS,
} from "@/lib/commercial/office/look";
import { MAP_H, MAP_W } from "@/lib/commercial/office/map";
import {
  AV_FEET,
  AV_H,
  AV_W,
  avatarSprite,
  type Facing,
  furnitureSprite,
  makeCanvas,
  outline,
  pavement,
  pen,
  pixelText,
  seeded,
  shade,
  T,
} from "./pixel";

type Pen = ReturnType<typeof pen>;
type Ctx = CanvasRenderingContext2D;
export type Layer = { base: number; draw: () => void };

/** Até onde se vê a cidade, em azulejos do mapa. */
export const CITY = { x0: -52, y0: -30, x1: MAP_W + 52, y1: MAP_H + 30 };
const ROAD = 6;
/** Onde começa cada rua; a de cima e a de baixo atravessam as dos lados. */
const ROADS_H = [-ROAD, MAP_H],
  ROADS_V = [-ROAD, MAP_W];

const random = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const pick = <V>(rnd: () => number, list: readonly V[]) => list[Math.floor(rnd() * list.length)];

/* ---------- edifícios ---------- */
const WALLS = [
  ["#c47a5e", "#8a5a4a"],
  ["#e7d9bd", "#b58a5c"],
  ["#7fa3a6", "#5a7a80"],
  ["#d9ab72", "#9a7048"],
  ["#c99590", "#94635f"],
  ["#a3adba", "#6d7888"],
  ["#eee8dc", "#7d8794"],
  ["#8b9fc2", "#5c6d90"],
] as const;
const SHOPS = ["CAFE", "HOTEL", "BANCO", "PADARIA", "LIVRARIA", "CINEMA", "LOJA", "GELADOS"];
let nextShop = 0;
const AWNINGS = ["#b8433f", "#2f7f6d", "#24506f", "#c99a4e", "#7a5f8f"];

/** Um prédio visto de frente e de cima: telhado atrás, fachada à frente. (x, y) é o canto de baixo. */
function building(
  r: Pen,
  g: Ctx,
  rnd: () => number,
  x: number,
  bottom: number,
  w: number,
  h: number,
) {
  const glass = rnd() > 0.72,
    [wall, top] = glass ? (["#5b8fb0", "#3f5870"] as const) : pick(rnd, WALLS),
    ground = 26,
    floors = Math.max(1, Math.floor((h * (0.5 + rnd() * 0.12) - ground) / 20)),
    front = ground + floors * 20 + 4,
    y = bottom - h,
    roof = h - front;
  r(x + w, y + 14, 7, h - 14, "rgba(24,30,54,.22)");
  r(x - 1, y - 1, w + 2, h + 1, "#1b2233");
  // Telhado, com murete à volta.
  r(x, y, w, roof, shade(top, 0.28));
  r(x + 4, y + 4, w - 8, roof - 6, top);
  r(x + 4, y + 4, w - 8, 4, shade(top, -0.25));
  r(x + 4, y + 4, 3, roof - 6, shade(top, -0.18));
  const deck = roof - 14;
  if (deck > 14) {
    const kind = Math.floor(rnd() * 4),
      rx = x + 12,
      ry = y + 11;
    if (kind === 0)
      // Terraço com relva e vasos.
      for (let i = 0; i < 2; i++) {
        const gx = rx + i * Math.floor((w - 20) / 2);
        r(gx, ry, Math.floor((w - 32) / 2), deck, "#6fae5d");
        r(gx, ry, Math.floor((w - 32) / 2), 2, "#8cc474");
        for (let py = 5; py + 6 < deck; py += 11)
          for (let k = 3 + (py % 2) * 4; k < (w - 42) / 2; k += 11) {
            r(gx + k, ry + py, 6, 5, "#3f8a50");
            r(gx + k + 1, ry + py, 3, 2, "#5fae62");
            if ((k + py) % 3 === 0) r(gx + k + 3, ry + py + 2, 2, 2, "#f0a6b8");
          }
      }
    else if (kind === 1)
      // Painéis solares.
      for (let py = 0; py + 10 <= deck; py += 13)
        for (let px = 0; px + 18 <= w - 22; px += 21) {
          r(rx + px, ry + py, 18, 10, "#c5ced8");
          r(rx + px + 1, ry + py + 1, 16, 8, "#23486e");
          r(rx + px + 1, ry + py + 1, 16, 2, "#3d6d9c");
          r(rx + px + 8, ry + py + 1, 1, 8, "#6f95bb");
        }
    else {
      // Ar condicionado e casa das escadas.
      for (let i = 0; i < (w > 110 ? 3 : 2); i++) {
        const px = rx + i * 21;
        r(px + 2, ry + 12, 14, 3, "rgba(20,28,50,.3)");
        r(px, ry, 14, 12, "#dfe4ea");
        r(px, ry + 8, 14, 4, "#aeb7c2");
        r(px + 3, ry + 2, 8, 5, "#7b8794");
        r(px + 5, ry + 3, 4, 3, "#4c5866");
      }
      if (w > 90) {
        r(x + w - 34, ry - 2, 22, Math.min(deck, 22), shade(wall, 0.2));
        r(x + w - 34, ry + Math.min(deck, 22) - 10, 22, 8, shade(wall, -0.2));
        r(x + w - 27, ry + Math.min(deck, 22) - 10, 7, 8, "#3c465a");
      }
    }
  }
  // Fachada.
  const fy = y + roof;
  r(x, fy, w, front, wall);
  r(x, fy, w, 3, shade(wall, 0.35));
  r(x, fy + 3, w, 1, shade(wall, -0.3));
  r(x + w - 4, fy + 4, 4, front - 4, shade(wall, -0.18));
  const step = glass ? 12 : 17,
    n = Math.floor((w - 12) / step),
    off = Math.floor((w - n * step + (glass ? 1 : 6)) / 2);
  for (let f = 0; f < floors; f++)
    for (let i = 0; i < n; i++) {
      const wx = x + off + i * step,
        wy = fy + 8 + f * 20,
        ww = glass ? 11 : 11,
        wh = glass ? 17 : 12,
        lit = rnd() > 0.8;
      if (!glass) r(wx - 1, wy - 1, ww + 2, wh + 2, shade(wall, 0.42));
      r(wx, wy, ww, wh, lit ? "#ffe2a3" : glass ? "#8ec5e0" : "#5f8dab");
      r(wx, wy, ww, 3, lit ? "#fff0c9" : glass ? "#c4e6f4" : "#86b3cc");
      if (glass) r(wx + 2, wy + 5, 2, 7, "#b5dcee");
      else {
        r(wx + 5, wy, 1, wh, shade(wall, 0.42));
        r(wx - 2, wy + wh + 1, ww + 4, 2, shade(wall, -0.25));
      }
    }
  // Rés do chão: loja com toldo ou entrada.
  const gy = bottom - ground;
  r(x, gy, w, ground, shade(wall, -0.3));
  r(x, gy, w, 1, shade(wall, 0.3));
  if (rnd() > 0.3 && w > 70) {
    const name = SHOPS[nextShop++ % SHOPS.length],
      c = pick(rnd, AWNINGS),
      sw = name.length * 4 + 7;
    r(x + 6, gy + 10, w - 12, ground - 13, "#dff0f5");
    r(x + 6, gy + 10, w - 12, 4, "#8fb6c8");
    for (let k = x + 20; k < x + w - 12; k += 18) r(k, gy + 10, 2, ground - 13, "#42526a");
    for (let k = 0; k * 6 < w - 8; k++) {
      const aw = Math.min(6, w - 8 - k * 6);
      r(x + 4 + k * 6, gy + 6, aw, 7, k % 2 ? "#f6f1e6" : c);
      r(x + 4 + k * 6, gy + 12, aw, 2, k % 2 ? "#d8cfbd" : shade(c, -0.25));
    }
    const sx = x + Math.floor((w - sw) / 2);
    r(sx, gy - 4, sw, 10, "#b9915b");
    r(sx + 1, gy - 3, sw - 2, 8, "#0b2a41");
    pixelText(g, name, sx + 4, gy - 2, "#f3dcae");
  } else
    for (let k = x + 10; k + 14 < x + w - 4; k += 26) {
      r(k, gy + 6, 14, ground - 10, "#ffe2a3");
      r(k, gy + 6, 14, 3, "#fff0c9");
      r(k + 6, gy + 6, 1, ground - 10, "#42526a");
    }
  const dx = x + Math.floor(w / 2) - 7;
  r(dx - 1, bottom - 17, 16, 17, "#f0e6d2");
  r(dx, bottom - 16, 14, 16, "#2c3a50");
  r(dx + 1, bottom - 15, 5, 11, "#86b3cc");
  r(dx + 8, bottom - 15, 5, 11, "#86b3cc");
}

function park(r: Pen, x: number, y: number, w: number, h: number) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      r(i * T, j * T, T, T, seeded(i, j) > 0.5 ? "#8cc474" : "#86be6f");
      r(i * T + Math.floor(seeded(i + 9, j) * 13), j * T + 5, 1, 3, "#6fae5d");
      if (seeded(i * 3, j * 7) > 0.9) r(i * T + 6, j * T + 9, 2, 2, "#fff");
    }
  const cx = (x + w / 2) * T,
    cy = (y + h / 2) * T;
  r(x * T, cy - 12, w * T, 24, "#dccfb4");
  r(cx - 12, y * T, 24, h * T, "#dccfb4");
  // Fonte ao centro.
  const disc = (rx: number, ry: number, c: string, dy = 0) => {
    for (let k = -ry; k < ry; k++) {
      const half = Math.round(rx * Math.sqrt(1 - (k / ry) ** 2));
      r(cx - half, cy + k + dy, half * 2, 1, c);
    }
  };
  disc(50, 36, "#dccfb4");
  disc(34, 23, "#1b2233", 2);
  disc(33, 22, "#aeb7c2", 2);
  disc(33, 22, "#dfe4ea");
  disc(28, 18, "#5fb0d4");
  disc(22, 13, "#7cc6e4");
  r(cx - 4, cy - 14, 8, 16, "#c5ced8");
  r(cx + 1, cy - 14, 3, 16, "#9aa5b2");
  disc(11, 4, "#dfe4ea", -15);
  r(cx - 1, cy - 26, 2, 11, "#e6f7ff");
  for (const s of [-1, 1]) {
    r(cx + s * 5 - 1, cy - 23, 2, 6, "#e6f7ff");
    r(cx + s * 9 - 1, cy - 18, 2, 14, "#cdeefb");
  }
}

/** Uma fila de prédios encostados, da esquerda para a direita, com a base na linha `bottom`. */
function row(
  r: Pen,
  g: Ctx,
  rnd: () => number,
  x0: number,
  x1: number,
  bottom: number,
  low: number,
  high: number,
) {
  for (let x = x0; x < x1 - 3; ) {
    let w = 6 + Math.floor(rnd() * 6);
    if (x1 - x - w < 6) w = x1 - x;
    const h = Math.round((low + rnd() * (high - low)) * T);
    building(r, g, rnd, x * T + 2, bottom * T, w * T - 6, h);
    x += w;
  }
}

function drawCity(): HTMLCanvasElement {
  const { x0, y0, x1, y1 } = CITY,
    [img, g] = makeCanvas((x1 - x0) * T, (y1 - y0) * T),
    r = pen(g),
    rnd = random(41);
  g.translate(-x0 * T, -y0 * T);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) pavement(r, x, y);

  // Ruas: alcatrão, lancil, traço do meio.
  const W = (x1 - x0) * T,
    H = (y1 - y0) * T,
    R = ROAD * T;
  const asphalt = "#59606e",
    line = "#e9e4d6";
  for (const y of ROADS_H) r(x0 * T, y * T, W, R, asphalt);
  for (const x of ROADS_V) r(x * T, y0 * T, R, H, asphalt);
  const crossV = (x: number) => ROADS_V.some((v) => x >= v - 2.5 && x < v + ROAD + 2.5),
    crossH = (y: number) => ROADS_H.some((v) => y >= v - 2.5 && y < v + ROAD + 2.5);
  const isV = (x: number) => ROADS_V.some((v) => x >= v && x < v + ROAD),
    isH = (y: number) => ROADS_H.some((v) => y >= v && y < v + ROAD);
  for (const y of ROADS_H)
    for (let x = x0; x < x1; x++) {
      if (!isV(x)) {
        r(x * T, y * T, T, 2, "#efe9dc");
        r(x * T, y * T + 2, T, 2, "#464c59");
        r(x * T, y * T + R - 2, T, 2, "#efe9dc");
        r(x * T, y * T + R - 4, T, 1, "#6a7180");
      }
      if (!crossV(x) && x % 2 === 0) r(x * T, y * T + R / 2 - 1, 18, 2, line);
      if (seeded(x, y) > 0.8)
        r(x * T, (y + 1 + Math.floor(seeded(y, x) * 4)) * T, 12, 2, "#535a68");
    }
  for (const x of ROADS_V)
    for (let y = y0; y < y1; y++) {
      if (!isH(y)) {
        r(x * T, y * T, 2, T, "#efe9dc");
        r(x * T + 2, y * T, 2, T, "#464c59");
        r(x * T + R - 2, y * T, 2, T, "#efe9dc");
      }
      if (!crossH(y) && y % 2 === 0) r(x * T + R / 2 - 1, y * T, 2, 18, line);
    }
  // Passadeiras e linhas de paragem nos quatro cruzamentos, e uma passadeira à porta.
  for (const y of ROADS_H)
    for (const x of ROADS_V) {
      for (const cx of [x - 2, x + ROAD])
        for (let k = 6; k < R - 6; k += 12) r(cx * T + 4, y * T + k, 24, 6, line);
      for (const cy of [y - 2, y + ROAD])
        for (let k = 6; k < R - 6; k += 12) r(x * T + k, cy * T + 4, 6, 24, line);
      r(x * T - 40, y * T + R / 2 + 2, 3, R / 2 - 6, line);
      r((x + ROAD) * T + 37, y * T + 4, 3, R / 2 - 6, line);
      r(x * T + 4, y * T - 40, R / 2 - 6, 3, line);
      r(x * T + R / 2 + 2, (y + ROAD) * T + 37, R / 2 - 6, 3, line);
    }

  // Quarteirões, de trás para a frente.
  const left: [number, number] = [x0, -ROAD - 2],
    middle: [number, number] = [2, MAP_W - 2],
    right: [number, number] = [MAP_W + ROAD + 2, x1];
  for (const [a, b] of [left, middle, right]) {
    row(r, g, rnd, a, b, -20, 9, 10);
    row(r, g, rnd, a, b, -ROAD - 2, 8, 13);
    row(r, g, rnd, a, b, MAP_H + ROAD + 12, 8, 9.6);
    row(r, g, rnd, a, b, MAP_H + ROAD + 24, 8, 11);
  }
  for (const [a, b, px] of [
    [left[0], left[1], left[1] - 20],
    [right[0], right[1], right[0]],
  ]) {
    for (const bottom of [12, 24]) row(r, g, rnd, a, b, bottom, 8, 9.8);
    // O parque ocupa a frente do quarteirão; ao lado dele continuam os prédios.
    park(r, px, 26, 20, 13);
    if (px > a) row(r, g, rnd, a, px, 38, 9, 11);
    else row(r, g, rnd, px + 20, b, 38, 9, 11);
    row(r, g, rnd, a, b, 50, 8, 9.8);
  }
  billboard(r, g);
  return img;
}

/** Cartaz do MM Club no telhado em frente à entrada; o símbolo verdadeiro desenha-o o motor. */
const BILLBOARD = { x: 26.5 * T, y: (MAP_H + ROAD + 2.2) * T, w: 176, h: 50 };
export const CITY_LOGO = { x: BILLBOARD.x + 10, y: BILLBOARD.y + 5, size: 40 };
function billboard(r: Pen, g: Ctx) {
  const { x, y, w, h } = BILLBOARD;
  for (const px of [18, w - 24]) r(x + px, y + h, 6, 16, "#2a3346");
  r(x + 6, y + h + 12, w - 4, 6, "rgba(20,28,50,.35)");
  r(x - 1, y - 1, w + 2, h + 2, "#1b2233");
  r(x, y, w, h, "#b9915b");
  r(x, y, w, 1, "#f3dcae");
  r(x + 3, y + 3, w - 6, h - 6, "#0b2a41");
  g.save();
  g.translate(x + 66, y + 17);
  g.scale(3, 3);
  // O M da letra pequena, a 3 píxeis, parecia um H: aqui tem 5.
  for (const mx of [0, 7])
    [17, 27, 21, 17, 17].forEach((bits, j) => {
      for (let i = 0; i < 5; i++) if (bits & (16 >> i)) r(mx + i, j, 1, 1, "#e2bf87");
    });
  pixelText(g, "CLUB", 16, 0, "#e2bf87");
  g.restore();
}

/* ---------- carros ---------- */
type Kind = "carro" | "taxi" | "carrinha" | "autocarro";
const LENGTH: Record<Kind, number> = { carro: 42, taxi: 42, carrinha: 48, autocarro: 78 };
const PAINT = ["#b8433f", "#2f6f9f", "#f1efe9", "#2b3242", "#3f8c7c", "#d98a3d", "#8f98a6"];

const carCache = new Map<string, HTMLCanvasElement>();
/** Virado para a direita, para baixo ou para cima (para a esquerda, espelha-se). */
function carSprite(kind: Kind, color: string, dir: "side" | "down" | "up"): HTMLCanvasElement {
  const key = `${kind}${color}${dir}`,
    hit = carCache.get(key);
  if (hit) return hit;
  const len = LENGTH[kind],
    big = kind === "autocarro",
    van = kind === "carrinha",
    c = color,
    l = shade(c, 0.32),
    d = shade(c, -0.28),
    pane = "#a9d6ea",
    dark = "#26314a";
  if (dir === "side") {
    const h = big ? 40 : van ? 32 : 27,
      [img, g] = makeCanvas(len + 4, h + 4),
      r = pen(g);
    g.translate(2, 2);
    const y = h - 5;
    if (big || van) {
      r(1, 1, len - 2, y - 1, c);
      r(0, 3, len, y - 4, c);
      r(2, 1, len - 5, 3, l);
      r(0, y - 4, len, 4, d);
      const n = big ? 5 : 1;
      if (big) {
        for (let i = 0; i < n; i++) {
          r(5 + i * 12, 8, 10, 10, dark);
          r(6 + i * 12, 9, 8, 8, pane);
          r(6 + i * 12, 9, 8, 2, "#d8eff8");
        }
        r(0, 21, len, 3, "#f3dcae");
      } else r(4, 9, 22, 8, l);
      r(len - 13, 7, 12, 12, dark);
      r(len - 12, 8, 11, 10, pane);
      r(len - 12, 8, 11, 2, "#d8eff8");
    } else {
      r(8, 2, 23, 10, c);
      r(6, 5, 27, 8, c);
      r(9, 1, 20, 2, l);
      r(9, 5, 9, 7, dark);
      r(20, 5, 11, 7, dark);
      r(10, 5, 8, 6, pane);
      r(20, 5, 9, 6, pane);
      r(1, 11, len - 2, 9, c);
      r(0, 13, len, 6, c);
      r(1, 11, len - 3, 1, l);
      r(0, 18, len, 3, d);
      r(19, 12, 1, 7, d);
      r(16, 14, 2, 1, d);
      if (kind === "taxi") {
        r(15, -1, 9, 3, "#fff3cf");
        for (let k = 0; k < len - 4; k += 6) r(2 + k, 16, 3, 2, dark);
      }
    }
    r(4, y - 1, len - 8, 3, "#1b2233");
    r(len - 3, y - 7, 3, 3, "#fff3bf");
    r(0, y - 7, 2, 3, "#e2504a");
    for (const wx of [6, len - 14]) {
      r(wx, y - 3, 8, 8, "#1b2233");
      r(wx + 1, y - 4, 6, 10, "#1b2233");
      r(wx + 2, y - 1, 4, 4, "#c5ced8");
    }
    outline(g, img.width, img.height);
    carCache.set(key, img);
    return img;
  }
  // De frente ou de trás, visto um pouco de cima.
  const w = big ? 32 : 26,
    h = Math.round(len * 0.78) + (big || van ? 10 : 6),
    [img, g] = makeCanvas(w + 4, h + 4),
    r = pen(g);
  g.translate(2, 2);
  r(1, h - 9, 5, 9, "#1b2233");
  r(w - 6, h - 9, 5, 9, "#1b2233");
  r(1, 0, w - 2, h - 3, c);
  r(0, 3, w, h - 8, c);
  r(0, 3, 2, h - 8, l);
  r(w - 2, 3, 2, h - 8, d);
  const face = big ? 26 : van ? 23 : 12;
  if (big || van) {
    // Tejadilho em cima, frente (ou traseira) em baixo.
    r(4, 3, w - 8, h - face - 6, l);
    if (big) r(9, 8, w - 18, 10, d);
    const y = h - face;
    r(3, y, w - 6, 11, dark);
    r(4, y + 1, w - 8, 9, dir === "down" ? pane : "#7fa9bf");
    r(4, y + 1, w - 8, 2, "#d8eff8");
  } else {
    const down = dir === "down";
    r(3, 1, w - 6, down ? 6 : 7, d);
    r(4, 9, w - 8, 10, l);
    if (kind === "taxi") r(8, 11, 10, 4, "#fff3cf");
    r(3, 19, w - 6, 7, dark);
    r(4, 20, w - 8, 5, down ? pane : "#7fa9bf");
    r(4, 20, w - 8, 1, "#d8eff8");
  }
  r(0, h - 8, w, 5, d);
  const lamp = dir === "down" ? "#fff3bf" : "#e2504a";
  r(2, h - 9, 5, 4, lamp);
  r(w - 7, h - 9, 5, 4, lamp);
  r(w / 2 - 4, h - 7, 8, 3, "#f1efe9");
  outline(g, img.width, img.height);
  carCache.set(key, img);
  return img;
}

/** Uma via: anda-se de `from` para `to` numa linha fixa, com paragem antes de cada cruzamento. */
type Lane = { along: "x" | "y"; at: number; from: number; to: number; stops: number[] };
type Mover = { lane: Lane; s: number; v: number; max: number; len: number };
type Car = Mover & { kind: Kind; color: string };
type Walker = Mover & { look: Look; walked: number };

const lane = (along: "x" | "y", at: number, forward: boolean, before: number): Lane => {
  const [a, b] = along === "x" ? [CITY.x0, CITY.x1] : [CITY.y0, CITY.y1],
    crossings = along === "x" ? ROADS_V : ROADS_H,
    from = (forward ? a - 6 : b + 6) * T,
    to = (forward ? b + 6 : a - 6) * T;
  return {
    along,
    at: at * T,
    from,
    to,
    stops: crossings.map((c) => Math.abs((forward ? c - before : c + ROAD + before) * T - from)),
  };
};
/** Em Portugal conduz-se pela direita. */
const LANES: Lane[] = [
  ...ROADS_H.flatMap((y) => [lane("x", y + 2.35, false, 2.7), lane("x", y + 5.3, true, 2.7)]),
  ...ROADS_V.flatMap((x) => [lane("y", x + 1.5, true, 2.7), lane("y", x + 4.5, false, 2.7)]),
];
const FOOTWAYS: Lane[] = [
  lane("x", -ROAD - 0.5, true, 0.3),
  lane("x", -ROAD - 1.1, false, 0.3),
  lane("x", MAP_H + ROAD + 1, false, 0.3),
  lane("x", MAP_H + ROAD + 1.6, true, 0.3),
];

/** Semáforos: 8 s para um lado, pausa para o cruzamento esvaziar, 8 s para o outro. */
const GREEN = 8,
  CLEAR = 3.5;
export function greenFor(along: "x" | "y", t: number, needs = 0): boolean {
  const p = (((along === "x" ? t : t - GREEN - CLEAR) % (2 * (GREEN + CLEAR))) + 46) % 23;
  return p < GREEN - needs;
}

export class City {
  readonly bg = drawCity();
  private time = 0;
  readonly cars: Car[] = [];
  private walkers: Walker[] = [];
  private props: (Layer & { x: number; y: number })[] = [];
  private lights: { along: "x" | "y"; x: number; y: number }[] = [];
  private looks = new Map<string, HTMLCanvasElement>();

  constructor(private g: Ctx) {
    const rnd = random(97);
    LANES.forEach((l) => {
      const size = Math.abs(l.to - l.from),
        n = l.along === "x" ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const q = rnd(),
          kind: Kind = q > 0.9 ? "autocarro" : q > 0.75 ? "carrinha" : q > 0.6 ? "taxi" : "carro";
        this.cars.push({
          lane: l,
          s: ((i + rnd() * 0.5) / n) * size,
          v: 50,
          max: 52 + rnd() * 26,
          len: LENGTH[kind] * (l.along === "x" ? 1 : 0.8),
          kind,
          color: kind === "taxi" ? "#eac04a" : kind === "autocarro" ? "#24506f" : pick(rnd, PAINT),
        });
      }
    });
    FOOTWAYS.forEach((l) => {
      const size = Math.abs(l.to - l.from);
      for (let i = 0; i < 5; i++)
        this.walkers.push({
          lane: l,
          s: ((i + rnd()) / 5) * size,
          v: 20,
          max: 20 + rnd() * 12,
          len: 0,
          walked: 0,
          look: {
            skin: pick(rnd, SKINS),
            hair: pick(rnd, HAIR_STYLES)[0],
            hairColor: pick(rnd, HAIR_COLORS),
            outfit: pick(rnd, OUTFITS)[0],
            shirt: pick(rnd, SHIRTS),
            extra: "nenhum",
          },
        });
    });
    this.furnish(rnd);
  }

  /** Candeeiros, árvores e semáforos nos passeios do outro lado da rua. */
  private furnish(rnd: () => number) {
    const add = (s: { img: HTMLCanvasElement; ox: number; oy: number }, x: number, y: number) =>
      this.props.push({
        x: x * T,
        y: y * T,
        base: (y + 1) * T,
        draw: () => this.g.drawImage(s.img, x * T + s.ox, y * T + s.oy),
      });
    const lamp = streetLamp(),
      tree = () => furnitureSprite({ k: "tree", x: 0, y: 0, v: rnd() > 0.5 ? "b" : "a" }),
      free = (v: number, roads: number[]) => roads.every((k) => v < k - 3 || v > k + ROAD + 2);
    for (let x = CITY.x0 + 2; x < CITY.x1; x += 5)
      if (free(x, ROADS_V)) {
        const even = (x - CITY.x0) % 2 === 0;
        add(even ? lamp : tree(), x, -ROAD - 1);
        add(even ? tree() : lamp, x, MAP_H + ROAD);
      }
    for (let y = CITY.y0 + 4; y < CITY.y1; y += 5)
      if (free(y, ROADS_H))
        for (const x of [-ROAD - 1.5, MAP_W + ROAD + 0.5]) add(y % 2 ? tree() : lamp, x, y);
    for (const px of [-ROAD - 22, MAP_W + ROAD + 2])
      for (const [i, j] of [
        [2, 2],
        [6, 1],
        [13, 2],
        [17, 1],
        [1, 4],
        [18, 4],
        [2, 9],
        [5, 11],
        [14, 10],
        [17, 9],
        [18, 11],
      ])
        add(tree(), px + i, 26 + j);
    for (const y of ROADS_H)
      for (const x of ROADS_V)
        this.lights.push(
          { along: "x", x: x - 2.6, y: y + ROAD + 0.4 },
          { along: "x", x: x + ROAD + 2.2, y: y - 0.4 },
          { along: "y", x: x - 0.7, y: y - 2.4 },
          { along: "y", x: x + ROAD + 0.3, y: y + ROAD + 2.6 },
        );
  }

  step(dt: number) {
    this.time += dt;
    for (const l of LANES) {
      const cars = this.cars.filter((c) => c.lane === l).sort((a, b) => b.s - a.s);
      cars.forEach((c, i) => {
        const size = Math.abs(l.to - l.from),
          ahead = cars[(i + cars.length - 1) % cars.length],
          gap = cars.length < 2 ? 1e4 : ((ahead.s - c.s + size) % size) - ahead.len / 2 - c.len / 2;
        this.advance(c, dt, gap - 12, c.len / 2, 0);
      });
    }
    for (const w of this.walkers) {
      const before = w.s;
      this.advance(w, dt, 1e4, 0, 4);
      w.walked += Math.max(0, w.s - before);
    }
  }
  private advance(m: Mover, dt: number, room: number, nose: number, needs: number) {
    const { along, stops, from, to } = m.lane;
    let free = room;
    if (!greenFor(along, this.time, needs))
      for (const s of stops) {
        const d = s - (m.s + nose);
        if (d > -2) free = Math.min(free, Math.max(0, d));
      }
    // Trava a tempo de parar e arranca devagar.
    const want = free < 1 ? 0 : Math.min(m.max, Math.sqrt(2 * 90 * free));
    m.v = want < m.v ? want : Math.min(want, m.v + 55 * dt);
    m.s = (m.s + Math.min(m.v * dt, Math.max(0, free))) % Math.abs(to - from);
  }

  layers(view: { x: number; y: number; w: number; h: number }): Layer[] {
    const g = this.g,
      out: Layer[] = [],
      seen = (x: number, y: number, m = 60) =>
        x > view.x - m && x < view.x + view.w + m && y > view.y - m && y < view.y + view.h + m;
    const place = (m: Mover) => {
      const fwd = m.lane.to > m.lane.from,
        p = m.lane.from + (fwd ? m.s : -m.s);
      return m.lane.along === "x"
        ? { x: p, y: m.lane.at, fwd, side: true }
        : { x: m.lane.at, y: p, fwd, side: false };
    };
    for (const p of this.props) if (seen(p.x, p.y)) out.push(p);
    for (const c of this.cars) {
      const { x, y, fwd, side } = place(c);
      if (!seen(x, y, 90)) continue;
      const s = carSprite(c.kind, c.color, side ? "side" : fwd ? "down" : "up"),
        w = s.width,
        h = s.height,
        base = side ? y : y + h / 2;
      out.push({
        base,
        draw: () => {
          g.fillStyle = "rgba(20,26,48,.28)";
          if (side) g.fillRect(x - w / 2 + 2, base - 5, w - 4, 6);
          else g.fillRect(x - w / 2 + 3, base - h + 8, w - 2, h - 7);
          g.save();
          g.translate(Math.round(x * 4) / 4, Math.round(base * 4) / 4);
          if (side && !fwd) g.scale(-1, 1);
          g.drawImage(s, -Math.round(w / 2), -h);
          g.restore();
        },
      });
    }
    for (const p of this.walkers) {
      const { x, y, fwd } = place(p);
      if (!seen(x, y)) continue;
      const frame = p.v > 1 ? [1, 0, 2, 0][Math.floor(p.walked / 7) % 4] : 0,
        s = this.walkerSprite(p.look, "right", frame);
      out.push({
        base: y,
        draw: () => {
          g.fillStyle = "rgba(20,28,58,.2)";
          g.fillRect(x - 6, y - 2, 12, 3);
          g.save();
          g.translate(x, y - AV_FEET);
          if (!fwd) g.scale(-1, 1);
          g.drawImage(s, -AV_W / 2, 0, AV_W, AV_H);
          g.restore();
        },
      });
    }
    for (const l of this.lights) {
      const x = l.x * T,
        y = l.y * T;
      if (!seen(x, y)) continue;
      const go = greenFor(l.along, this.time),
        soon = !go && greenFor(l.along, this.time - 1.5);
      out.push({
        base: y,
        draw: () => {
          const r = pen(g);
          r(x - 1, y - 24, 3, 24, "#2a3346");
          r(x - 4, y - 40, 9, 19, "#1b2233");
          r(x - 2, y - 38, 5, 4, !go && !soon ? "#ff5a4f" : "#5b2f35");
          r(x - 2, y - 33, 5, 4, soon ? "#ffc845" : "#5b4a2a");
          r(x - 2, y - 28, 5, 4, go ? "#4fe08a" : "#24503a");
        },
      });
    }
    return out;
  }
  private walkerSprite(look: Look, facing: Facing, frame: number) {
    const key = `${JSON.stringify(look)}${frame}`;
    let s = this.looks.get(key);
    if (!s) this.looks.set(key, (s = avatarSprite(look, facing, frame, false)));
    return s;
  }
}

let lampSprite: { img: HTMLCanvasElement; ox: number; oy: number } | null = null;
function streetLamp() {
  if (lampSprite) return lampSprite;
  const [img, g] = makeCanvas(24, 58),
    r = pen(g);
  r(10, 12, 3, 42, "#3c465a");
  r(10, 12, 1, 42, "#5c6880");
  r(7, 53, 9, 3, "#2a3346");
  r(5, 10, 13, 3, "#3c465a");
  r(3, 4, 7, 8, "#ffe9ad");
  r(13, 4, 7, 8, "#ffe9ad");
  r(3, 2, 7, 2, "#2a3346");
  r(13, 2, 7, 2, "#2a3346");
  outline(g, 24, 58);
  return (lampSprite = { img, ox: -4, oy: -42 });
}
