import { accessTitle } from "../access-rules";
import { EXTRAS, HAIR_COLORS, HAIR_STYLES, type Look, OUTFITS, SHIRTS, SKINS } from "./look";
import { ENTRANCE } from "./map";
import { type Point, walkable } from "./walk";

/** Uma pessoa tal como vem da base (função office_roster). Nunca traz emails nem euros. */
export type RosterRow = {
  id: string;
  name: string | null;
  admin: boolean;
  sdr: boolean;
  closer: boolean;
  support: boolean;
  manager: boolean;
  partner: boolean;
  look: unknown;
  x: number | null;
  y: number | null;
  seen: string | null;
  calls: number;
  closes: number;
};
export type Roster = {
  /** Falso enquanto o SQL do escritório não tiver corrido. */
  ready: boolean;
  people: RosterRow[];
  locked: string[];
  admitted: string[];
  /** Google Meet de cada sala onde posso entrar. */
  meets?: Record<string, string>;
};

const has = <T extends string>(list: readonly (readonly [T, string])[], v: unknown): v is T =>
  list.some(([k]) => k === v);
const color = (list: readonly string[], v: unknown): v is string =>
  typeof v === "string" && list.includes(v);

/** Só aceita aparências que o editor sabe fazer: o que vem da rede não é de confiança. */
export function parseLook(v: unknown): Look | null {
  const l = v as Partial<Look> | null;
  if (!l || typeof l !== "object") return null;
  return color(SKINS, l.skin) &&
    color(HAIR_COLORS, l.hairColor) &&
    color(SHIRTS, l.shirt) &&
    has(HAIR_STYLES, l.hair) &&
    has(OUTFITS, l.outfit) &&
    has(EXTRAS, l.extra)
    ? {
        skin: l.skin,
        hair: l.hair,
        hairColor: l.hairColor,
        outfit: l.outfit,
        shirt: l.shirt,
        extra: l.extra,
      }
    : null;
}

/** Quem ainda não escolheu tem um boneco neutro, sempre igual, com a cor da roupa a distinguir. */
export function startingLook(id: string): Look {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return {
    skin: SKINS[2],
    hair: "bone",
    hairColor: HAIR_COLORS[0],
    outfit: "hoodie",
    shirt: SHIRTS[h % SHIRTS.length],
    extra: "nenhum",
  };
}

export function rosterTitle(r: RosterRow): string {
  const t = accessTitle({
    founder: false,
    partner: r.partner && r.manager,
    manager: r.manager,
    closer: r.closer,
    sdr: r.sdr,
    support: r.support,
  });
  return r.admin && !r.manager && !r.sdr && !r.closer && !r.support ? "Direção" : t;
}

/** Quantidades de hoje que fazem sentido para o cargo. */
export function todayCounts(r: RosterRow): { label: string; value: number }[] {
  return [
    ...(r.sdr || r.calls ? [{ label: "Calls marcadas", value: r.calls }] : []),
    ...(r.closer || r.closes ? [{ label: "Fechos", value: r.closes }] : []),
  ];
}

export type Score = { id: string; name: string; value: number };
/** Placar de hoje, só em quantidade: SDRs por calls marcadas, closers por fechos. */
export function dayScores(rows: RosterRow[]): { calls: Score[]; closes: Score[] } {
  const list = (value: (r: RosterRow) => number, plays: (r: RosterRow) => boolean) =>
    rows
      .filter((r) => plays(r) || value(r) > 0)
      .map((r) => ({ id: r.id, name: r.name || "Colega", value: value(r) }))
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "pt"));
  return {
    calls: list(
      (r) => r.calls,
      (r) => r.sdr,
    ),
    closes: list(
      (r) => r.closes,
      (r) => r.closer,
    ),
  };
}

export function seenLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "ainda não entrou";
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 2) return "saiu agora";
  if (min < 60) return `visto há ${min} min`;
  if (min < 24 * 60) return `visto há ${Math.floor(min / 60)} h`;
  const days = Math.floor(min / 1440);
  return days === 1 ? "visto ontem" : `visto há ${days} dias`;
}

/** Volta ao sítio onde ficou, se saiu há pouco; senão entra pela porta, sem ficar em cima dos outros. */
export function startingPoint(
  r: Pick<RosterRow, "x" | "y" | "seen"> | undefined,
  blocked: (p: Point) => boolean,
  now = Date.now(),
  random = Math.random,
): Point {
  if (r?.x != null && r.y != null && r.seen && now - Date.parse(r.seen) < 3 * 3600_000) {
    const p = { x: r.x, y: r.y };
    if (walkable(p.x, p.y) && !blocked(p)) return p;
  }
  return { x: ENTRANCE.x + (random() - 0.5) * 2, y: ENTRANCE.y - random() * 1.5 };
}
