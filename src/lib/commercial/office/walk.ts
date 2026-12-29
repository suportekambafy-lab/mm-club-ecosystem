import { CELLS, FOOTPRINT, inside, ITEMS, MAP_H, MAP_W, ZONES } from "./map";

/** Azulejos onde não se passa: paredes, móveis e a rua, que é só cenário. */
export const SOLID: boolean[] = (() => {
  const s = CELLS.map((c) => c !== "floor");
  for (const i of ITEMS) {
    const [w, h, solid] = FOOTPRINT[i.k] ?? [1, 1, false];
    if (!solid) continue;
    for (let y = Math.round(i.y); y < Math.round(i.y) + h; y++)
      for (let x = Math.round(i.x); x < Math.round(i.x) + w; x++)
        if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) s[y * MAP_W + x] = true;
  }
  return s;
})();

/** Bloqueio extra para quem anda, por exemplo as portas trancadas. */
export type Blocked = (x: number, y: number) => boolean;
const never: Blocked = () => false;
export function walkable(x: number, y: number, blocked: Blocked = never): boolean {
  const tx = Math.floor(x),
    ty = Math.floor(y);
  return (
    tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && !SOLID[ty * MAP_W + tx] && !blocked(tx, ty)
  );
}

/**
 * Portas trancadas que esta pessoa não pode atravessar, nem para entrar nem para sair: quem está
 * dentro destranca primeiro. Só passa quem foi autorizado, e a porta fecha-se atrás dessa pessoa.
 */
export function lockedDoors(
  locked: ReadonlySet<string>,
  currentZone: string,
  admitted?: ReadonlySet<string>,
): Blocked {
  const doors = ZONES.filter(
    (z) => z.door && locked.has(z.id) && (z.id === currentZone || !admitted?.has(z.id)),
  ).map((z) => z.door!);
  return doors.length ? (x, y) => doors.some((d) => inside(d, x, y)) : never;
}

const HALF_W = 0.3,
  UP = 0.18,
  DOWN = 0.28;
const fits = (x: number, y: number, b: Blocked) =>
  walkable(x - HALF_W, y - UP, b) &&
  walkable(x + HALF_W, y - UP, b) &&
  walkable(x - HALF_W, y + DOWN, b) &&
  walkable(x + HALF_W, y + DOWN, b);

/** Um passo com colisão; encostado a uma parede, desliza ao longo dela. */
export function step(
  x: number,
  y: number,
  dx: number,
  dy: number,
  blocked: Blocked = never,
): { x: number; y: number } {
  // Quem ficou preso (ex.: levantou-se de uma cadeira encostada) pode sempre sair.
  const free = !fits(x, y, blocked);
  const ok = (nx: number, ny: number) => (free ? walkable(nx, ny, blocked) : fits(nx, ny, blocked));
  if (ok(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  if (dx && ok(x + dx, y)) return { x: x + dx, y };
  if (dy && ok(x, y + dy)) return { x, y: y + dy };
  return { x, y };
}

export type Point = { x: number; y: number };
/** Caminho mais curto por azulejos (A*), sem cortar esquinas. Devolve os centros a percorrer, ou null. */
export function findPath(from: Point, to: Point, blocked: Blocked = never): Point[] | null {
  const sx = Math.floor(from.x),
    sy = Math.floor(from.y);
  let gx = Math.floor(to.x),
    gy = Math.floor(to.y),
    exact = true;
  if (!walkable(gx, gy, blocked)) {
    // Destino ocupado: vai para o azulejo livre mais próximo.
    let best = Infinity,
      found: Point | null = null;
    for (let y = gy - 3; y <= gy + 3; y++)
      for (let x = gx - 3; x <= gx + 3; x++) {
        if (!walkable(x, y, blocked)) continue;
        const d = Math.hypot(x + 0.5 - to.x, y + 0.5 - to.y);
        if (d < best) {
          best = d;
          found = { x, y };
        }
      }
    if (!found) return null;
    gx = found.x;
    gy = found.y;
    exact = false;
  }
  const id = (x: number, y: number) => y * MAP_W + x;
  const goal = id(gx, gy),
    start = id(sx, sy);
  const g = new Map<number, number>([[start, 0]]),
    came = new Map<number, number>(),
    done = new Set<number>();
  const h = (x: number, y: number) => {
    const a = Math.abs(x - gx),
      b = Math.abs(y - gy);
    return Math.max(a, b) + 0.4 * Math.min(a, b);
  };
  const open: { n: number; f: number }[] = [{ n: start, f: h(sx, sy) }];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0].n;
    if (cur === goal) {
      const path: Point[] = [];
      for (let n: number | undefined = cur; n !== undefined && n !== start; n = came.get(n))
        path.unshift({ x: (n % MAP_W) + 0.5, y: Math.floor(n / MAP_W) + 0.5 });
      if (exact) {
        if (path.length) path[path.length - 1] = { x: to.x, y: to.y };
        else path.push({ x: to.x, y: to.y });
      }
      return path;
    }
    if (done.has(cur)) continue;
    done.add(cur);
    const cx = cur % MAP_W,
      cy = Math.floor(cur / MAP_W);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || !walkable(cx + dx, cy + dy, blocked)) continue;
        if (dx && dy && (!walkable(cx + dx, cy, blocked) || !walkable(cx, cy + dy, blocked)))
          continue;
        const n = id(cx + dx, cy + dy),
          cost = g.get(cur)! + (dx && dy ? 1.4 : 1);
        if (cost >= (g.get(n) ?? Infinity)) continue;
        g.set(n, cost);
        came.set(n, cur);
        open.push({ n, f: cost + h(cx + dx, cy + dy) });
      }
  }
  return null;
}
