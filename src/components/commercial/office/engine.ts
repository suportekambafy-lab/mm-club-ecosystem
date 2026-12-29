import mmIconGold from "@/assets/mm-icon-gold.png";
import { STRIKE_GAP } from "./bell";
import { City, CITY, CITY_LOGO, type Layer } from "./city";
import { HELPER, helperStop, helperVisit } from "@/lib/commercial/office/helper";
import type { Look } from "@/lib/commercial/office/look";
import {
  BELL,
  FOOTPRINT,
  inside,
  type Dir,
  ITEMS,
  nearBell,
  type Seat,
  SEATS,
  zoneAt,
  ZONES,
  STREET,
} from "@/lib/commercial/office/map";
import {
  canTalk,
  HEARING_TILES,
  hearingVolume,
  type Status,
  STATUS_INFO,
} from "@/lib/commercial/office/rules";
import { findPath, lockedDoors, type Point, step, walkable } from "@/lib/commercial/office/walk";
import {
  AV_FEET,
  AV_H,
  AV_W,
  avatarSprite,
  LOGOS,
  ROBOT_LOGO,
  bellSprite,
  chairBack,
  doorSprite,
  drawBackground,
  type Facing,
  furnitureSprite,
  robotSprite,
  T,
} from "./pixel";

export type Person = {
  id: string;
  name: string;
  title: string;
  look: Look;
  status: Status;
  message: string;
  mic: boolean;
  cam: boolean;
  /** Está a partilhar o ecrã. */
  screen: boolean;
  hand: boolean;
  x: number;
  y: number;
  dir: Dir;
  seat: Seat | null;
  /** Quantidades de hoje, nunca euros. */
  today: { label: string; value: number }[];
};
type Motion = {
  path: Point[];
  sitAt: Seat | null;
  /** Direção em que um colega vai com as teclas, tal como chegou pela rede. */
  going: Point | null;
  goingUntil: number;
  /** Diferença para a posição que ele enviou, gasta aos poucos para não haver saltos. */
  drift: Point;
  walked: number;
  moving: boolean;
  speakUntil: number;
  reaction: { emoji: string; at: number } | null;
  bubble: { text: string; until: number } | null;
};
type Confetti = { x: number; y: number; vx: number; vy: number; c: string; s: number; r: number };

/** O que os outros precisam de saber do meu andar: só quando começo, viro ou paro. */
export type Move =
  | { k: "path"; x: number; y: number; path: Point[]; sit: boolean }
  | { k: "go"; x: number; y: number; vx: number; vy: number }
  | { k: "stop"; x: number; y: number; dir: Dir; sit: boolean };

export type OfficeEvents = {
  /** Algo que os painéis mostram mudou (sala, sentado, quem ouço...). */
  onChange: () => void;
  onPerson: (id: string) => void;
  onLockedDoor: (zoneId: string) => void;
  /** Clicou no sino, ou carregou em E ao lado dele. */
  onBell: () => void;
  onMove?: (m: Move) => void;
};

const SPEED = 5.2;
/** Com uma tecla carregada, repete-se o aviso de vez em quando; sem ele, o colega para aqui. */
const KEEP_GOING_MS = 2000;
const SNAP_TILES = 6;
/** De quão longe se vê o assistente chegar quando é chamado. */
const COMING_TILES = 14;
const ZOOMS = [1, 1.5, 2, 2.5, 3, 4];
const FONT = '600 12px Inter, "Plus Jakarta Sans", system-ui, sans-serif';

/** Desenha o escritório e move os bonecos. Não sabe de onde vêm os dados: isso é de quem o usa. */
export class OfficeEngine {
  people = new Map<string, Person>();
  locked = new Set<string>();
  admitted = new Set<string>();
  zoom = 2;
  goalText: { big: string; small: string; percent: number } = { big: "", small: "", percent: 0 };
  private motion = new Map<string, Motion>();
  private ctx: CanvasRenderingContext2D;
  private bg = drawBackground();
  private city: City;
  private logo = Object.assign(new Image(), { src: mmIconGold });
  private doors = { open: doorSprite(false), shut: doorSprite(true) };
  private statics = ITEMS.map((i) => ({
    s: furnitureSprite(i),
    x: Math.round(i.x * T),
    y: Math.round(i.y * T),
    base: (i.y + FOOTPRINT[i.k][1]) * T,
    back: i.k === "chair" && i.v === "up",
    seat: i.k === "chair",
  })).sort((a, b) => a.base - b.base);
  private sprites = new Map<string, HTMLCanvasElement>();
  private keys = new Set<string>();
  private cam = { x: 0, y: 0, free: false, ready: false };
  private insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private confetti: Confetti[] = [];
  private raf = 0;
  private last = 0;
  private lastEmit = 0;
  private signature = "";
  private pointers = new Map<number, Point>();
  private drag: { x: number; y: number; moved: boolean; pinch: number } | null = null;
  private off: (() => void)[] = [];
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(
    private canvas: HTMLCanvasElement,
    public meId: string,
    private ev: OfficeEvents,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.city = new City(this.ctx);
    const w = window.innerWidth;
    this.zoom = w < 1100 ? 2 : devicePixelRatio >= 2 ? 2.5 : w > 1600 ? 3 : 2;
    const on = <K extends keyof WindowEventMap>(
      t: EventTarget,
      k: K,
      f: (e: WindowEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, "keydown", (e) => this.key(e, true));
    on(window, "keyup", (e) => this.key(e, false));
    on(window, "blur", () => this.keys.clear());
    on(
      canvas,
      "wheel",
      (e) => {
        e.preventDefault();
        this.wheel += e.deltaY;
        if (Math.abs(this.wheel) > 60) {
          this.zoomBy(this.wheel > 0 ? -1 : 1);
          this.wheel = 0;
        }
      },
      { passive: false },
    );
    on(canvas, "pointerdown", (e) => this.down(e));
    on(canvas, "pointermove", (e) => this.move(e));
    on(canvas, "pointerup", (e) => this.up(e));
    on(canvas, "pointercancel", (e) => {
      this.pointers.delete(e.pointerId);
      this.drag = null;
    });
    this.raf = requestAnimationFrame(this.frame);
    // Com o separador escondido o navegador não desenha, mas as pessoas continuam a andar e os avisos a chegar.
    this.idle = setInterval(() => document.hidden && this.catchUp(), 500);
  }
  private wheel = 0;
  private idle: ReturnType<typeof setInterval>;
  /** Avança o tempo que passou sem fotogramas. */
  catchUp() {
    const now = performance.now();
    if (now - this.last < 200) return;
    let left = Math.min(20, (now - this.last) / 1000);
    this.last = now;
    for (; left > 0; left -= 0.05) this.simulate(Math.min(0.05, left));
    this.emit(now);
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    clearInterval(this.idle);
    this.off.forEach((f) => f());
  }

  get me() {
    return this.people.get(this.meId)!;
  }
  add(p: Person) {
    this.people.set(p.id, p);
    this.motion.set(p.id, {
      path: [],
      sitAt: null,
      going: null,
      goingUntil: 0,
      drift: { x: 0, y: 0 },
      walked: 0,
      moving: false,
      speakUntil: 0,
      reaction: null,
      bubble: null,
    });
    if (p.seat) {
      p.x = p.seat.x;
      p.y = p.seat.y;
      p.dir = p.seat.dir;
    }
  }
  remove(id: string) {
    this.people.delete(id);
    this.motion.delete(id);
    this.dropSprites(id);
    this.ev.onChange();
  }
  private dropSprites(id: string) {
    for (const k of [...this.sprites.keys()]) if (k.startsWith(`${id}|`)) this.sprites.delete(k);
  }
  /** Aplica o andar de um colega que chegou pela rede. */
  follow(id: string, move: Move) {
    const p = this.people.get(id),
      m = this.motion.get(id);
    if (!p || !m || id === this.meId) return;
    const away = Math.hypot(move.x - p.x, move.y - p.y);
    if (away > SNAP_TILES) {
      p.x = move.x;
      p.y = move.y;
    }
    m.going = null;
    m.drift = { x: 0, y: 0 };
    if (move.k === "go") {
      p.seat = null;
      m.path = [];
      m.sitAt = null;
      m.going = { x: move.vx, y: move.vy };
      m.goingUntil = performance.now() + KEEP_GOING_MS * 2;
      if (away <= SNAP_TILES) m.drift = { x: move.x - p.x, y: move.y - p.y };
      return;
    }
    const end = move.k === "path" ? move.path.at(-1)! : { x: move.x, y: move.y };
    if (move.k === "stop" && Math.hypot(end.x - p.x, end.y - p.y) < 0.08) {
      m.path = [];
      m.sitAt = null;
      p.x = end.x;
      p.y = end.y;
      p.dir = move.dir;
      p.seat = move.sit ? this.seatAt(end) : null;
      return;
    }
    p.seat = null;
    m.path = move.k === "path" ? move.path.map((q) => ({ ...q })) : [end];
    m.sitAt = move.sit ? this.seatAt(end) : null;
  }
  private seatAt(at: Point) {
    return SEATS.find((s) => Math.hypot(s.x - at.x, s.y - at.y) < 0.3) ?? null;
  }
  /** Onde estou, para quem entra depois de mim. */
  get spot(): Move {
    const { x, y, dir, seat } = this.me;
    return { k: "stop", x, y, dir, sit: Boolean(seat) };
  }
  private sent = { vx: 0, vy: 0, at: 0 };
  private tellGoing(now: number) {
    const vx = (this.keys.has("r") ? 1 : 0) - (this.keys.has("l") ? 1 : 0),
      vy = (this.keys.has("d") ? 1 : 0) - (this.keys.has("u") ? 1 : 0),
      s = this.sent;
    const same = vx === s.vx && vy === s.vy;
    if (same && (!(vx || vy) || now - s.at < KEEP_GOING_MS)) return;
    this.sent = { vx, vy, at: now };
    if (vx || vy) this.ev.onMove?.({ k: "go", x: this.me.x, y: this.me.y, vx, vy });
    // Largou as teclas: o "parou" sai no fim deste passo, já sentado se parou numa cadeira.
    else this.stopped = true;
  }
  update(id: string, patch: Partial<Person>) {
    const p = this.people.get(id);
    if (p) {
      Object.assign(p, patch);
      if (patch.look) this.dropSprites(id);
      this.ev.onChange();
    }
  }
  setInsets(i: Partial<OfficeEngine["insets"]>) {
    Object.assign(this.insets, i);
  }
  zoneOf(id: string) {
    const p = this.people.get(id)!;
    return zoneAt(p.x, p.y);
  }
  isMoving(id: string) {
    return Boolean(this.motion.get(id)?.moving);
  }
  isSpeaking(id: string) {
    return (this.motion.get(id)?.speakUntil ?? 0) > performance.now();
  }
  /** Quem eu ouço (e me ouve), do mais perto para o mais longe. */
  hearing(): { person: Person; volume: number }[] {
    if (!canTalk(this.me.status)) return [];
    return [...this.people.values()]
      .filter((p) => p.id !== this.meId && p.id !== HELPER.id && canTalk(p.status))
      .map((person) => ({ person, volume: hearingVolume(this.me, person) }))
      .filter((h) => h.volume > 0.02)
      .sort((a, b) => b.volume - a.volume);
  }
  nearby = () => this.hearing().map((h) => h.person);

  zoomBy(d: number) {
    const i = ZOOMS.findIndex((z) => z >= this.zoom);
    this.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 2 : i) + d))];
  }
  centre() {
    this.cam.free = false;
  }
  /** Leva alguém até um ponto. Perto de uma cadeira livre, senta-se. Devolve falso se não houver caminho. */
  walkTo(id: string, to: Point, opts: { sit?: boolean } = {}): boolean {
    const p = this.people.get(id)!,
      m = this.motion.get(id)!;
    const seat = opts.sit === false ? null : this.freeSeat(to, id);
    const target = seat ? this.approach(seat) : to;
    const path = findPath(p, target, this.blockedFor(id));
    if (!path) return false;
    p.seat = null;
    m.path = seat ? [...path, { x: seat.x, y: seat.y }] : path;
    m.sitAt = seat;
    if (id === this.meId) {
      this.cam.free = false;
      this.ev.onMove?.({ k: "path", x: p.x, y: p.y, path: [...m.path], sit: Boolean(seat) });
    }
    return true;
  }
  walkToPerson(id: string, otherId: string) {
    const o = this.people.get(otherId)!;
    const spots = [
      [1.2, 0],
      [-1.2, 0],
      [0, 1.3],
      [1.2, 1],
      [-1.2, 1],
      [0, -1.2],
      [2, 1],
      [-2, 1],
      [2, 0],
      [-2, 0],
    ].map(([dx, dy]) => ({ x: o.x + dx, y: o.y + dy }));
    const spot = spots.find(
      (s) =>
        walkable(s.x, s.y) &&
        zoneAt(s.x, s.y).id === zoneAt(o.x, o.y).id &&
        ![...this.people.values()].some(
          (q) => q.id !== id && Math.hypot(q.x - s.x, q.y - s.y) < 0.8,
        ),
    );
    return this.walkTo(id, spot ?? o, { sit: false });
  }
  face(id: string, otherId: string) {
    const p = this.people.get(id)!,
      o = this.people.get(otherId)!;
    if (p.seat) return;
    const dx = o.x - p.x,
      dy = o.y - p.y;
    p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  }
  react(id: string, emoji: string) {
    this.motion.get(id)!.reaction = { emoji, at: performance.now() };
  }
  say(id: string, text: string, ms = 3500) {
    const m = this.motion.get(id)!;
    m.bubble = { text, until: performance.now() + ms };
    m.speakUntil = performance.now() + Math.min(ms, 2600);
  }
  speak(id: string, ms: number) {
    this.motion.get(id)!.speakUntil = performance.now() + ms;
  }
  /** O sino balança durante um bocado; cada nova pancada volta a dar-lhe balanço. */
  ringBell(strikes: number) {
    this.bell = { at: performance.now(), strikes };
  }
  /** O Max está parado perto de mim, à espera de conversa. */
  get atHelper() {
    const c = this.people.get(HELPER.id);
    return Boolean(
      c &&
      !this.isMoving(c.id) &&
      Math.hypot(c.x - this.me.x, c.y - this.me.y) <= HELPER.reach &&
      zoneAt(c.x, c.y).id === zoneAt(this.me.x, this.me.y).id,
    );
  }
  /** Enquanto falo com ele, vem ter comigo e acompanha-me; no fim volta a passear. */
  holdHelper(on: boolean) {
    this.helperHeld = on;
    if (!on) {
      this.helperTurn = -1;
      return;
    }
    this.centre();
    const c = this.people.get(HELPER.id),
      m = this.motion.get(HELPER.id);
    if (!c || !m) return;
    // Larga o que ia fazer e vem já.
    m.path = [];
    m.sitAt = null;
    if (Math.hypot(c.x - this.me.x, c.y - this.me.y) > HELPER.reach) this.callHelper(c);
  }
  /** O que o assistente diz ao chegar a cada sítio. */
  helperSays: ((turn: number) => string | undefined) | null = null;
  private helperSaid = -1;
  private helperHeld = false;
  private helperTurn = -1;
  /** Quando entro, ele vem primeiro dar-me as boas-vindas. */
  private helperGreets = true;
  /** Chama-o para o pé de mim. Se vier de longe, aparece já perto, a andar. */
  private callHelper(c: Person) {
    if (!this.walkToPerson(c.id, this.meId)) return;
    const m = this.motion.get(c.id)!,
      skip = m.path[m.path.length - 1 - COMING_TILES];
    if (!skip) return;
    c.x = skip.x;
    c.y = skip.y;
    m.path = m.path.slice(-COMING_TILES);
  }
  private roam() {
    const c = this.people.get(HELPER.id);
    if (!c || !this.me) return;
    const { turn, to } = helperStop(Date.now()),
      still = !this.isMoving(c.id) && !this.motion.get(c.id)!.path.length;
    if (this.helperHeld || this.helperGreets) {
      const near = Math.hypot(c.x - this.me.x, c.y - this.me.y) <= HELPER.reach;
      if (!near) {
        if (still && !this.isMoving(this.meId)) this.callHelper(c);
      } else if (still) {
        this.face(c.id, this.meId);
        if (this.helperGreets) {
          this.say(c.id, `Olá, ${this.me.name.split(" ")[0]}! Clica em mim para falarmos.`, 7000);
          this.helperTurn = this.helperSaid = turn;
        }
        this.helperGreets = false;
      }
      return;
    }
    if (turn !== this.helperTurn) {
      this.helperTurn = turn;
      const visit = helperVisit(
        turn,
        [...this.people.values()]
          .filter((p) => {
            const z = zoneAt(p.x, p.y);
            return (
              p.id !== c.id &&
              canTalk(p.status) &&
              z.voice !== "silencio" &&
              z.capacity !== 1 &&
              !this.locked.has(z.id)
            );
          })
          .map((p) => p.id),
      );
      const who = visit && this.people.get(visit);
      // Se já está ao lado dessa pessoa, segue o passeio em vez de ficar parado.
      const away = who && Math.hypot(c.x - who.x, c.y - who.y) > HELPER.reach;
      if (away && this.walkToPerson(c.id, visit)) return;
      if (Math.hypot(c.x - to.x, c.y - to.y) > 0.3)
        this.walkTo(c.id, to, { sit: to === HELPER.seat });
      return;
    }
    if (!still) return;
    if (!c.seat) c.dir = "down";
    if (turn !== this.helperSaid) {
      this.helperSaid = turn;
      const line = this.helperSays?.(turn);
      if (line) this.say(c.id, line, 6500);
    }
  }
  get atBell() {
    return nearBell(this.me);
  }
  private bell = { at: -1e6, strikes: 0 };
  private bellTilt(now: number) {
    const t = (now - this.bell.at) / 1000,
      hold = this.bell.strikes * STRIKE_GAP;
    if (this.calm || t > hold + 4) return 0;
    return Math.round(
      4 * Math.sin((Math.PI * t) / STRIKE_GAP) * (t < hold ? 1 : Math.exp(-(t - hold) * 1.2)),
    );
  }
  celebrate() {
    for (const p of this.people.values())
      if (p.status !== "ausente") setTimeout(() => this.react(p.id, "🎉"), Math.random() * 700);
    if (this.calm) return;
    const w = this.canvas.clientWidth,
      colors = ["#e2bf87", "#b9915b", "#ffffff", "#24506f", "#d64545", "#2fa866"];
    for (let i = 0; i < 170; i++)
      this.confetti.push({
        x: Math.random() * w,
        y: -20 - Math.random() * 260,
        vx: (Math.random() - 0.5) * 60,
        vy: 130 + Math.random() * 190,
        c: colors[i % 6],
        s: 5 + Math.random() * 6,
        r: Math.random() * 6,
      });
  }

  private blockedFor(id: string) {
    // Quando sou eu a chamá-lo, o assistente entra mesmo com a porta trancada.
    if (id === HELPER.id && (this.helperHeld || this.helperGreets)) return () => false;
    return lockedDoors(
      this.locked,
      this.zoneOf(id).id,
      id === this.meId ? this.admitted : undefined,
    );
  }
  private freeSeat(to: Point, id: string) {
    const s = SEATS.map((seat) => ({ seat, d: Math.hypot(seat.x - to.x, seat.y - to.y) }))
      .filter((k) => k.d < 0.75)
      .sort((a, b) => a.d - b.d)[0]?.seat;
    return s &&
      ![...this.people.values()].some(
        (p) => p.id !== id && p.seat && Math.hypot(p.seat.x - s.x, p.seat.y - s.y) < 0.3,
      )
      ? s
      : null;
  }
  private approach(s: Seat): Point {
    return walkable(s.x, s.y) ? { x: Math.floor(s.x) + 0.5, y: Math.floor(s.y) + 0.5 } : s;
  }

  /* ---------- teclado, rato e dedo ---------- */
  private key(e: KeyboardEvent, on: boolean) {
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = (
      {
        ArrowUp: "u",
        KeyW: "u",
        ArrowDown: "d",
        KeyS: "d",
        ArrowLeft: "l",
        KeyA: "l",
        ArrowRight: "r",
        KeyD: "r",
      } as Record<string, string>
    )[e.code];
    if (e.code === "KeyE" && on && !e.repeat && this.atBell) {
      e.preventDefault();
      this.ev.onBell();
      return;
    }
    if (!k) return;
    if (
      e.code.startsWith("Arrow") &&
      t?.closest?.('[role="tablist"],[role="menu"],[role="dialog"]')
    )
      return;
    e.preventDefault();
    if (on) {
      this.keys.add(k);
      this.cam.free = false;
    } else this.keys.delete(k);
  }
  private at(e: PointerEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private world(p: Point): Point {
    return { x: (p.x / this.zoom + this.cam.x) / T, y: (p.y / this.zoom + this.cam.y) / T };
  }
  private down(e: PointerEvent) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.pointers.set(e.pointerId, this.at(e));
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* o dedo já saiu */
    }
    this.drag = { ...this.at(e), moved: this.pointers.size > 1, pinch: this.spread() };
  }
  private spread() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  private move(e: PointerEvent) {
    const p = this.at(e);
    if (!this.pointers.has(e.pointerId) || !this.drag) {
      this.canvas.style.cursor = this.pick(p) || this.overBell(p) ? "pointer" : "default";
      return;
    }
    const before = this.pointers.get(e.pointerId)!;
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size > 1) {
      const s = this.spread();
      if (Math.abs(s - this.drag.pinch) > 45) {
        this.zoomBy(s > this.drag.pinch ? 1 : -1);
        this.drag.pinch = s;
      }
      return;
    }
    if (!this.drag.moved && Math.hypot(p.x - this.drag.x, p.y - this.drag.y) < 9) return;
    this.drag.moved = true;
    this.cam.free = true;
    this.cam.x -= (p.x - before.x) / this.zoom;
    this.cam.y -= (p.y - before.y) / this.zoom;
  }
  private up(e: PointerEvent) {
    const p = this.at(e),
      d = this.drag;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size) return;
    this.drag = null;
    if (!d || d.moved) return;
    const who = this.pick(p);
    if (who) {
      this.ev.onPerson(who);
      return;
    }
    if (this.overBell(p)) {
      this.ev.onBell();
      return;
    }
    const w = this.world(p),
      zone = zoneAt(w.x, w.y);
    const door = ZONES.find(
      (z) =>
        z.door &&
        this.locked.has(z.id) &&
        !this.admitted.has(z.id) &&
        z.id !== this.zoneOf(this.meId).id &&
        (z.id === zone.id || inside(z.door, Math.floor(w.x), Math.floor(w.y))),
    );
    if (door) {
      this.ev.onLockedDoor(door.id);
      return;
    }
    // A rua é só para ver.
    if (zone.id !== STREET.id) this.walkTo(this.meId, w);
  }
  private overBell(p: Point) {
    const w = this.world(p);
    return w.x > BELL.x - 0.4 && w.x < BELL.x + 2.4 && w.y > BELL.y - 2.1 && w.y < BELL.y + 1;
  }
  private pick(p: Point): string | null {
    const w = this.world(p);
    return (
      [...this.people.values()]
        .filter(
          (q) =>
            q.id !== this.meId && Math.abs(q.x - w.x) < 0.65 && w.y > q.y - 1.8 && w.y < q.y + 0.4,
        )
        .sort((a, b) => b.y - a.y)[0]?.id ?? null
    );
  }

  /* ---------- um fotograma ---------- */
  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.simulate(dt);
    this.draw(now, dt);
    this.emit(now);
    this.raf = requestAnimationFrame(this.frame);
  };
  private emit(now: number) {
    if (now - this.lastEmit > 250) {
      this.lastEmit = now;
      this.roam();
      const sig =
        [...this.people.values()]
          .map(
            (p) => `${p.id}${zoneAt(p.x, p.y).id}${p.seat ? 1 : 0}${this.isSpeaking(p.id) ? 1 : 0}`,
          )
          .join() +
        this.nearby()
          .map((p) => p.id)
          .join() +
        (this.atBell ? "b" : "") +
        (this.atHelper ? "c" : "");
      if (sig !== this.signature) {
        this.signature = sig;
        this.ev.onChange();
      }
    }
  }

  private simulate(dt: number) {
    if (this.me) this.tellGoing(performance.now());
    for (const p of this.people.values()) {
      const m = this.motion.get(p.id)!;
      let dx = 0,
        dy = 0;
      if (p.id === this.meId && this.keys.size) {
        dx = (this.keys.has("r") ? 1 : 0) - (this.keys.has("l") ? 1 : 0);
        dy = (this.keys.has("d") ? 1 : 0) - (this.keys.has("u") ? 1 : 0);
        if (dx || dy) {
          m.path = [];
          m.sitAt = null;
          p.seat = null;
          const n = Math.hypot(dx, dy);
          const s = step(
            p.x,
            p.y,
            (dx / n) * SPEED * dt,
            (dy / n) * SPEED * dt,
            this.blockedFor(p.id),
          );
          m.moving = s.x !== p.x || s.y !== p.y;
          p.x = s.x;
          p.y = s.y;
        }
      } else if (m.going && performance.now() < m.goingUntil) {
        dx = m.going.x;
        dy = m.going.y;
        const n = Math.hypot(dx, dy) || 1,
          k = Math.min(1, dt * 7),
          s = step(p.x, p.y, (dx / n) * SPEED * dt, (dy / n) * SPEED * dt);
        p.x = s.x + m.drift.x * k;
        p.y = s.y + m.drift.y * k;
        m.drift = { x: m.drift.x * (1 - k), y: m.drift.y * (1 - k) };
        m.moving = true;
      } else if (m.path.length) {
        let left =
          SPEED *
          dt *
          (p.id === HELPER.id
            ? this.helperHeld || this.helperGreets
              ? 1.1
              : 0.8
            : this.ev.onMove || p.id === this.meId
              ? 1.1
              : 0.8);
        while (left > 0 && m.path.length) {
          const t = m.path[0],
            d = Math.hypot(t.x - p.x, t.y - p.y);
          dx = t.x - p.x;
          dy = t.y - p.y;
          if (d <= left) {
            p.x = t.x;
            p.y = t.y;
            m.path.shift();
            left -= d;
          } else {
            p.x += (dx / d) * left;
            p.y += (dy / d) * left;
            left = 0;
          }
        }
        m.moving = true;
        if (!m.path.length) {
          m.moving = false;
          if (m.sitAt) {
            const s = this.freeSeat(m.sitAt, p.id);
            if (s) {
              p.seat = s;
              p.dir = s.dir;
              dx = dy = 0;
            }
            m.sitAt = null;
          }
          if (p.id === this.meId) this.stopped = true;
        }
      } else if (m.moving && p.id !== this.meId && this.ev.onMove) {
        // Um colega parou: onde e se está sentado é ele que diz.
        m.moving = false;
      } else if (m.moving) {
        m.moving = false;
        if (p.id === this.meId) this.stopped = true;
        // Parou em cima de uma cadeira livre: senta-se.
        const s = this.freeSeat(p, p.id);
        if (s && Math.hypot(s.x - p.x, s.y - p.y) < 0.45) {
          p.seat = s;
          p.x = s.x;
          p.y = s.y;
          p.dir = s.dir;
        }
      }
      if (dx || dy)
        p.dir =
          Math.abs(dx) >= Math.abs(dy) - 0.01
            ? dx > 0
              ? "right"
              : "left"
            : dy > 0
              ? "down"
              : "up";
      m.walked = m.moving ? m.walked + dt : 0;
    }
    if (this.stopped) {
      this.stopped = false;
      this.ev.onMove?.(this.spot);
    }
  }
  private stopped = false;

  private sprite(p: Person, m: Motion): HTMLCanvasElement {
    const facing: Facing = p.dir === "left" ? "right" : p.dir;
    const f = m.moving ? [1, 0, 2, 0][Math.floor(m.walked * 9) % 4] : 0,
      key = `${p.id}|${facing}|${f}|${p.seat ? 1 : 0}`;
    let s = this.sprites.get(key);
    if (!s)
      this.sprites.set(
        key,
        (s =
          p.id === HELPER.id
            ? robotSprite(facing, f, Boolean(p.seat))
            : avatarSprite(p.look, facing, f, Boolean(p.seat))),
      );
    return s;
  }

  private draw(now: number, dt: number) {
    const c = this.canvas,
      g = this.ctx,
      dpr = Math.min(3, devicePixelRatio || 1),
      W = c.clientWidth,
      H = c.clientHeight,
      me = this.people.get(this.meId);
    if (!W || !H || !me) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    const z = this.zoom,
      i = this.insets,
      vw = W / z,
      vh = H / z;
    if (!this.cam.free) {
      const tx = me.x * T - (i.left + (W - i.left - i.right) / 2) / z,
        ty = me.y * T - 8 - (i.top + (H - i.top - i.bottom) / 2) / z,
        k = this.cam.ready && !this.calm ? 1 - Math.exp(-dt * 7) : 1;
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (ty - this.cam.y) * k;
      this.cam.ready = true;
    }
    const lim = (v: number, view: number, a: number, b: number) =>
      b - a <= view ? (a + b - view) / 2 : Math.max(a, Math.min(b - view, v));
    this.cam.x = lim(this.cam.x, vw, CITY.x0 * T, CITY.x1 * T);
    this.cam.y = lim(this.cam.y, vh, CITY.y0 * T, CITY.y1 * T);
    const px = z * dpr,
      cx = Math.round(this.cam.x * px) / px,
      cy = Math.round(this.cam.y * px) / px;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#59606e";
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(px, 0, 0, px, -cx * px, -cy * px);
    g.drawImage(this.city.bg, CITY.x0 * T, CITY.y0 * T);
    g.drawImage(this.bg, 0, 0);
    if (this.logo.complete && this.logo.naturalWidth) {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      for (const l of [...LOGOS, CITY_LOGO]) g.drawImage(this.logo, l.x, l.y, l.size, l.size);
      g.imageSmoothingEnabled = false;
    }
    this.drawGoalScreen(g);

    const zone = zoneAt(me.x, me.y);
    // Até onde chega a minha voz, enquanto há alguém por perto numa zona aberta.
    if (zone.voice === "aberta" && this.me.mic && this.nearby().length) {
      g.beginPath();
      g.ellipse(this.me.x * T, this.me.y * T, HEARING_TILES * T, HEARING_TILES * T, 0, 0, 7);
      g.fillStyle = "rgba(226,191,135,.13)";
      g.fill();
      g.strokeStyle = "rgba(185,145,91,.6)";
      g.lineWidth = 1;
      g.setLineDash([4, 4]);
      g.stroke();
      g.setLineDash([]);
    }
    // Tudo o que tem altura, de trás para a frente.
    if (!this.calm) this.city.step(dt);
    const layers: Layer[] = this.city.layers({ x: cx, y: cy, w: vw, h: vh });
    for (const s of this.statics) {
      if (s.x > cx + vw + 60 || s.x + 260 < cx || s.y > cy + vh + 60 || s.y + 60 < cy) continue;
      layers.push({
        base: s.seat ? s.base - 14 : s.base,
        draw: () => g.drawImage(s.s.img, s.x + s.s.ox, s.y + s.s.oy),
      });
      if (s.back)
        layers.push({ base: s.base + 3, draw: () => g.drawImage(chairBack(), s.x - 1, s.y + 3) });
    }
    layers.push({
      base: (BELL.y + 1) * T + 0.5,
      draw: () =>
        g.drawImage(bellSprite(this.bellTilt(now)), (BELL.x + 1) * T - 18, BELL.y * T - 29),
    });
    for (const q of ZONES)
      if (q.door)
        layers.push({
          base: (q.door.y + q.door.h) * T,
          draw: () =>
            g.drawImage(
              this.locked.has(q.id) ? this.doors.shut : this.doors.open,
              q.door!.x * T,
              (q.door!.y + 1) * T,
            ),
        });
    for (const p of this.people.values()) {
      const m = this.motion.get(p.id)!;
      layers.push({
        base: p.y * T + (p.seat ? 6 : 4),
        draw: () => {
          const x = Math.round(p.x * T * px) / px,
            y = Math.round((p.y * T + (p.seat ? 5 : 5)) * px) / px;
          if (!p.seat) {
            g.fillStyle = "rgba(16,24,52,.26)";
            g.beginPath();
            g.ellipse(x, y - 1, 6.5, 2.4, 0, 0, 7);
            g.fill();
          }
          if (p.id === this.meId) {
            g.strokeStyle = "#e2bf87";
            g.lineWidth = 1.2;
            g.beginPath();
            g.ellipse(x, y - 1, 9, 3.8, 0, 0, 7);
            g.stroke();
          }
          g.save();
          g.translate(x, y - AV_FEET);
          if (p.dir === "left") g.scale(-1, 1);
          if (p.status === "ausente") g.globalAlpha = 0.6;
          g.drawImage(this.sprite(p, m), -AV_W / 2 + 0.5, 0, AV_W, AV_H);
          if (p.id === HELPER.id && p.dir === "down" && this.logo.naturalWidth) {
            // O símbolo verdadeiro ao peito, a acompanhar o balanço do andar.
            const { x: lx, y: ly, size } = ROBOT_LOGO,
              bob = p.seat ? 2 : m.moving && [1, 0, 2, 0][Math.floor(m.walked * 9) % 4] ? -1 : 0;
            g.imageSmoothingEnabled = true;
            g.drawImage(this.logo, -AV_W / 2 + 0.5 + lx, ly + bob, size, size);
            g.imageSmoothingEnabled = false;
          }
          g.restore();
        },
      });
    }
    layers.sort((a, b) => a.base - b.base).forEach((l) => l.draw());

    // A sala onde estou fica iluminada; o resto escurece um pouco.
    if (zone.voice !== "aberta") {
      const q = ZONES.find((k) => k.id === zone.id)!;
      g.fillStyle = "rgba(7,20,40,.42)";
      g.beginPath();
      g.rect(cx - 5, cy - 5, vw + 10, vh + 10);
      g.rect(q.x * T, (q.y - 2) * T, q.w * T, (q.h + 2) * T);
      g.fill("evenodd");
      g.strokeStyle = "#e2bf87";
      g.lineWidth = 1.5;
      g.strokeRect(q.x * T, (q.y - 2) * T, q.w * T, (q.h + 2) * T);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLabels(g, now, (x, y) => [(x * T - cx) * z, (y * T - cy) * z], zone.id);
    this.drawConfetti(g, dt, H);
  }

  private drawGoalScreen(g: CanvasRenderingContext2D) {
    const x = 5.5 * T + 2,
      y = 36 * T + 2,
      t = this.goalText;
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillStyle = "#e2bf87";
    g.font = "800 11px Inter, sans-serif";
    g.fillText(t.big, x + 5, y + 12);
    g.fillStyle = "#cfe0ec";
    g.font = "600 5.5px Inter, sans-serif";
    g.textAlign = "right";
    g.fillText(t.small, x + 115, y + 10);
    g.fillStyle = "#24506f";
    g.fillRect(x + 5, y + 16, 110, 5);
    g.fillStyle = "#b9915b";
    g.fillRect(x + 5, y + 16, 1.1 * t.percent, 5);
    g.textAlign = "left";
  }

  private drawLabels(
    g: CanvasRenderingContext2D,
    now: number,
    at: (x: number, y: number) => [number, number],
    myZone: string,
  ) {
    const pill = (x: number, y: number, w: number, h: number, c: string, r = h / 2) => {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.font = FONT;
    if (this.zoom >= 1.5)
      for (const q of ZONES) {
        if (q.sign && this.zoom >= 3) continue;
        const n = [...this.people.values()].filter((p) =>
            inside(q, Math.floor(p.x), Math.floor(p.y)),
          ).length,
          [x, y] = at(q.x + q.w / 2, q.id.startsWith("cabine") ? q.y + q.h : q.y - 0.1);
        const text = `${this.locked.has(q.id) ? "Trancada · " : ""}${q.name}${n ? ` · ${n}` : ""}`,
          w = g.measureText(text).width + 18;
        pill(
          x - w / 2,
          y - 11,
          w,
          22,
          q.id === myZone ? "#b9915b" : n ? "rgba(7,33,53,.92)" : "rgba(7,33,53,.6)",
        );
        g.fillStyle = q.id === myZone ? "#fff" : n ? "#f3e3c6" : "#d6dfe7";
        g.fillText(text, x - w / 2 + 9, y + 0.5);
      }
    if (this.zoom >= 1.5) {
      const [x, y] = at(BELL.x + 1, BELL.y - 2.2),
        text = "Sino das vendas",
        w = g.measureText(text).width + 18,
        near = this.atBell;
      pill(x - w / 2, y - 22, w, 22, near ? "#b9915b" : "rgba(7,33,53,.92)");
      g.fillStyle = near ? "#fff" : "#f3e3c6";
      g.fillText(text, x - w / 2 + 9, y - 10.5);
    }
    // Os balões ficam por cima de todos os nomes.
    const bubbles: { text: string; x: number; y: number }[] = [];
    const used: { x: number; y: number; w: number }[] = [];
    for (const p of [...this.people.values()].sort(
      (a, b) => a.y - b.y || (a.id === this.meId ? 1 : -1),
    )) {
      const m = this.motion.get(p.id)!,
        [x, y0] = at(p.x, p.y),
        top = y0 - (p.seat ? 23 : 25) * this.zoom;
      const label = p.id === this.meId ? `${p.name.split(" ")[0]} (tu)` : p.name.split(" ")[0],
        tw = g.measureText(label).width,
        ai = p.id === HELPER.id,
        muted = !p.mic && !ai,
        w = tw + 27 + (muted ? 15 : 0);
      let y = top - 13;
      for (
        let k = 0;
        k < 4 && used.some((u) => Math.abs(u.x - x) < (u.w + w) / 2 && Math.abs(u.y - y) < 21);
        k++
      )
        y -= 22;
      used.push({ x, y, w });
      const talking = m.speakUntil > now;
      if (talking) {
        g.strokeStyle = "#35c27b";
        g.lineWidth = 2;
        g.beginPath();
        g.roundRect(x - w / 2 - 2, y - 13, w + 4, 26, 13);
        g.stroke();
      }
      pill(
        x - w / 2,
        y - 11,
        w,
        22,
        p.id === this.meId ? "#b9915b" : ai ? "#8a6a34" : "rgba(17,26,38,.88)",
      );
      g.fillStyle = STATUS_INFO[p.status].color;
      g.beginPath();
      g.arc(x - w / 2 + 11, y, 4.5, 0, 7);
      g.fill();
      g.strokeStyle = "rgba(255,255,255,.85)";
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = "#fff";
      g.fillText(label, x - w / 2 + 20, y + 0.5);
      if (muted) {
        const mx = x + w / 2 - 14;
        g.strokeStyle = "#ff9b93";
        g.lineWidth = 1.5;
        g.beginPath();
        g.roundRect(mx + 1.5, y - 5, 4, 7, 2);
        g.stroke();
        g.beginPath();
        g.moveTo(mx - 1, y - 5);
        g.lineTo(mx + 8, y + 5);
        g.stroke();
      }
      if (p.hand) {
        g.font = "20px sans-serif";
        g.fillText("✋", x + w / 2 + 3, y);
        g.font = FONT;
      }
      if (m.reaction) {
        const t = (now - m.reaction.at) / 2200;
        if (t >= 1) m.reaction = null;
        else {
          g.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
          g.font = `${Math.round(24 * Math.min(1, t * 8 + 0.3))}px sans-serif`;
          g.textAlign = "center";
          g.fillText(m.reaction.emoji, x, y - 28 - (this.calm ? 0 : t * 26));
          g.textAlign = "left";
          g.font = FONT;
          g.globalAlpha = 1;
        }
      } else if (m.bubble) {
        if (m.bubble.until < now) m.bubble = null;
        else bubbles.push({ text: m.bubble.text, x, y });
      }
    }
    for (const { text, x, y } of bubbles) {
      const bw = g.measureText(text).width + 24;
      pill(x - bw / 2, y - 45, bw, 28, "#fff", 10);
      g.beginPath();
      g.moveTo(x - 6, y - 18);
      g.lineTo(x + 6, y - 18);
      g.lineTo(x, y - 12);
      g.fill();
      g.fillStyle = "#122438";
      g.fillText(text, x - bw / 2 + 12, y - 30.5);
    }
  }
  private drawConfetti(g: CanvasRenderingContext2D, dt: number, H: number) {
    this.confetti = this.confetti.filter((c) => c.y < H + 20);
    for (const c of this.confetti) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += dt * 5;
      g.save();
      g.translate(c.x, c.y);
      g.rotate(c.r);
      g.fillStyle = c.c;
      g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2);
      g.restore();
    }
  }
}
