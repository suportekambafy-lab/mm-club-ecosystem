import mmIconGold from "@/assets/mm-icon-gold.png";
import { STRIKE_GAP } from "./bell";
import { City, CITY, CITY_LOGO, type Layer } from "./city";
import { HELPER, helperStop, helperVisit } from "@/lib/commercial/office/helper";
import type { Look } from "@/lib/commercial/office/look";
import {
  BELL,
  BUILDING,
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
  /** Para onde fica virado quando chegar, dito por ele. */
  face: Dir | null;
  walked: number;
  moving: boolean;
  /** Desde quando está parado; 0 enquanto anda. */
  still: number;
  speakUntil: number;
  reaction: { emoji: string; at: number } | null;
  bubble: { text: string; until: number } | null;
};
/** Uma etiqueta por cima do mapa, com o que já lá está escrito para só mexer no que mudou. */
type Tag = { el: HTMLElement; cls: string; text: string; at: string; w: number; turn: number };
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
  /** Quis sair de uma sala trancada: tem de a destrancar primeiro. */
  onShutIn: () => void;
  /** Clicou no sino, ou carregou em E ao lado dele. */
  onBell: () => void;
  onMove?: (m: Move) => void;
};

const SPEED = 6.4;
const KEYS: Record<string, string> = {
  ArrowUp: "u",
  KeyW: "u",
  ArrowDown: "d",
  KeyS: "d",
  ArrowLeft: "l",
  KeyA: "l",
  ArrowRight: "r",
  KeyD: "r",
};
/** Píxeis por píxel de desenho no mapa: mais do que isto não se nota e pesa muito em ecrãs bons. */
const MAX_DETAIL = 3;
/** Intervalo mínimo entre desenhos: 60 por segundo a andar, 30 quando só passam carros. */
const FAST_MS = 12,
  EASY_MS = 29;
/** Com uma tecla carregada, repete-se o aviso de vez em quando; sem ele, o colega para aqui. */
const KEEP_GOING_MS = 2000;
const SNAP_TILES = 6;
const REACTION_MS = 2200;
/** De quão longe se vê o assistente chegar quando é chamado. */
const COMING_TILES = 14;
const ZOOMS = [1, 1.5, 2, 2.5, 3, 4];

/** Desenha o escritório e move os bonecos. Não sabe de onde vêm os dados: isso é de quem o usa. */
export class OfficeEngine {
  people = new Map<string, Person>();
  locked = new Set<string>();
  admitted = new Set<string>();
  zoom = 2;
  goalText: { big: string; small: string; percent: number } = { big: "", small: "", percent: 0 };
  private motion = new Map<string, Motion>();
  /** O mapa tem a sua própria tela, por baixo e com menos píxeis; a de cima recebe os cliques e a festa. */
  private map = document.createElement("canvas");
  private mapCtx = this.map.getContext("2d", { alpha: false })!;
  private ctx: CanvasRenderingContext2D;
  /** Nomes, salas e balões são texto normal da página: nítido e quase de graça. */
  private tags = document.createElement("div");
  private tagOf = new Map<string, Tag>();
  private size = { w: 0, h: 0 };
  /** O que está desenhado em cada tela, para não repetir um desenho igual. */
  private drawn = { map: "", labels: "" };
  private rev = 0;
  private busy = true;
  private logos = new Map<string, HTMLCanvasElement>();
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
  private insets = { left: 0, right: 0, top: 0, bottom: 0, hud: 0 };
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
    this.city = new City(this.mapCtx, () => void this.rev++);
    this.map.className = "of-map";
    this.map.setAttribute("aria-hidden", "true");
    this.tags.className = "of-tags";
    this.tags.setAttribute("aria-hidden", "true");
    canvas.before(this.map, this.tags);
    const measure = () => {
      this.size = { w: canvas.clientWidth, h: canvas.clientHeight };
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(canvas);
    this.off.push(() => {
      sizes.disconnect();
      this.map.remove();
      this.tags.remove();
    });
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
    // Letra ou logótipo que chegaram depois: desenha-se outra vez.
    const again = () => void this.rev++;
    for (const [t, k] of [
      [document.fonts, "loadingdone"],
      [this.logo, "load"],
    ] as const) {
      t?.addEventListener(k, again);
      this.off.push(() => t?.removeEventListener(k, again));
    }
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
      face: null,
      walked: 0,
      moving: false,
      still: 0,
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
    this.rev++;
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
    m.face = move.k === "stop" && !move.sit ? move.dir : null;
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
    const before = this.zoom;
    this.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 2 : i) + d))];
    if (!this.cam.free) return;
    // Quem arrastou o mapa aproxima o que está a ver, e não o canto do ecrã.
    const part = (1 / before - 1 / this.zoom) / 2;
    this.cam.x += this.size.w * part;
    this.cam.y += this.size.h * part;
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
    if (!path) {
      if (id === this.meId) this.tellShutIn();
      return false;
    }
    p.seat = null;
    m.path = seat ? [...path, { x: seat.x, y: seat.y }] : path;
    m.sitAt = seat;
    if (id === this.meId) {
      this.cam.free = false;
      this.ev.onMove?.({ k: "path", x: p.x, y: p.y, path: [...m.path], sit: Boolean(seat) });
    }
    return true;
  }
  get shutIn() {
    return this.locked.has(this.zoneOf(this.meId).id);
  }
  private toldShutIn = -1e6;
  private tellShutIn() {
    const now = performance.now();
    if (!this.shutIn || now - this.toldShutIn < 3000) return;
    this.toldShutIn = now;
    this.ev.onShutIn();
  }
  /** A porta trancada em cujo vão está este ponto. */
  private shutDoorAt(at: Point) {
    return ZONES.find(
      (z) => z.door && this.locked.has(z.id) && inside(z.door, Math.floor(at.x), Math.floor(at.y)),
    );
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
      // Nunca se vê atravessar uma porta trancada: aparece já do meu lado.
      door = m.path.map((q) => Boolean(this.shutDoorAt(q))).lastIndexOf(true),
      from = Math.max(m.path.length - 1 - COMING_TILES, door < 0 ? -1 : door + 1),
      skip = m.path[from];
    if (!skip) return;
    c.x = skip.x;
    c.y = skip.y;
    m.path = m.path.slice(from + 1);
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
    const w = this.size.w,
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
    if (!on) {
      // Largar conta sempre, mesmo que entretanto se tenha passado para uma caixa de texto.
      if (e.key === "Meta") this.keys.clear();
      const up = KEYS[e.code];
      if (up) this.keys.delete(up);
      return;
    }
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = KEYS[e.code];
    if (e.code === "KeyE" && !e.repeat && this.atBell) {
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
    this.keys.add(k);
    this.cam.free = false;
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
    this.raf = requestAnimationFrame(this.frame);
    const quick = this.busy || this.keys.size || this.drag || this.confetti.length;
    if (now - this.last < (quick ? FAST_MS : EASY_MS)) return;
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.simulate(dt);
    this.draw(now, dt);
    this.emit(now);
  };
  private emit(now: number) {
    if (now - this.lastEmit > 250) {
      this.lastEmit = now;
      this.roam();
      this.makeRoom(now);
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

  private madeRoom = 0;
  /** Dois que chegam ao mesmo sítio não ficam um em cima do outro: afasta-se quem chegou depois. */
  private makeRoom(now: number) {
    const me = this.me,
      mine = me && this.motion.get(me.id)!;
    if (!mine?.still || me.seat || this.keys.size || this.madeRoom === mine.still) return;
    if (now - mine.still < 400) return;
    for (const p of this.people.values()) {
      const { still } = this.motion.get(p.id)!;
      if (p.id === me.id || p.id === HELPER.id || p.seat || !still || now - still < 400) continue;
      if (Math.hypot(p.x - me.x, p.y - me.y) > 0.55) continue;
      const later = mine.still - still,
        tie = Math.abs(later) < 500 || now - Math.max(mine.still, still) > 3000;
      if (tie ? me.id < p.id : later < 0) continue;
      this.madeRoom = mine.still;
      this.walkToPerson(me.id, p.id);
      return;
    }
  }
  /** A porta trancou-se enquanto eu ia a caminho: paro, e se estava no vão fico do lado de fora. */
  private mindDoors() {
    const { me } = this,
      m = this.motion.get(me.id)!,
      z = this.shutDoorAt(me),
      blocked = this.blockedFor(me.id);
    if (z?.door && !this.admitted.has(z.id)) {
      me.y = z.door.y + z.door.h + 0.5;
    } else if (!m.path.some((q) => blocked(Math.floor(q.x), Math.floor(q.y)))) return;
    m.path = [];
    m.sitAt = null;
    m.moving = false;
    this.stopped = true;
  }
  private simulate(dt: number) {
    if (this.me) this.tellGoing(performance.now());
    if (this.me && this.locked.size) this.mindDoors();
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
          const door = ZONES.find((k) => k.id === this.zoneOf(p.id).id)?.door;
          if (!m.moving && dy > 0 && door && inside(door, Math.floor(p.x), Math.floor(p.y) + 1))
            this.tellShutIn();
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
          else if (m.face && !p.seat) {
            p.dir = m.face;
            dx = dy = 0;
          }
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
      m.still = m.moving ? 0 : m.still || performance.now();
    }
    if (this.stopped) {
      this.stopped = false;
      this.ev.onMove?.(this.spot);
    }
  }
  private stopped = false;

  private sprite(p: Person, m: Motion): HTMLCanvasElement {
    const facing: Facing = p.dir === "left" ? "right" : p.dir;
    const f = this.step4(m),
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
    const c = this.map,
      g = this.mapCtx,
      dpr = Math.min(3, devicePixelRatio || 1),
      { w: W, h: H } = this.size,
      me = this.people.get(this.meId);
    if (!W || !H || !me) return;
    const z = this.zoom,
      i = this.insets,
      vw = W / z,
      vh = H / z;
    if (!this.cam.free) {
      const tx = me.x * T - (i.left + (W - i.left - i.right) / 2) / z,
        ty = me.y * T - 8 - (i.top + (H - i.top - i.bottom) / 2) / z,
        k = this.cam.ready && !this.calm ? 1 - Math.exp(-dt * 9) : 1;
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
    // O mapa desenha-se com menos píxeis e o navegador amplia-o; o que sobra acerta-se a deslocar a tela.
    const k = px < 2 ? px : Math.min(MAX_DETAIL, Math.floor(px)),
      mx = Math.floor(cx * k) / k,
      my = Math.floor(cy * k) / k,
      mw = Math.ceil(vw * k) + 2,
      mh = Math.ceil(vh * k) + 2;
    if (!this.calm) this.city.step(dt);
    const seen = [...this.people.values()].filter(
      (p) =>
        Math.abs(p.x * T - cx - vw / 2) < vw / 2 + 60 &&
        Math.abs(p.y * T - cy - vh / 2) < vh / 2 + 60,
    );
    const zone = zoneAt(me.x, me.y),
      reach = zone.voice === "aberta" && me.mic && this.nearby().length > 0,
      tilt = this.bellTilt(now),
      outside =
        cx < BUILDING.x * T ||
        cy < BUILDING.y * T ||
        cx + vw > (BUILDING.x + BUILDING.w) * T ||
        cy + vh > (BUILDING.y + BUILDING.h) * T;
    const who = seen
      .map((p) => {
        const m = this.motion.get(p.id)!;
        return [p.id, p.x, p.y, p.dir, p.seat ? 1 : 0, p.status, this.step4(m)].join();
      })
      .join(";");
    const base = [
        this.rev,
        W,
        H,
        ...Object.values(this.insets),
        z,
        dpr,
        zone.id,
        [...this.locked],
        who,
      ].join("|"),
      mapKey = [base, mx, my, k, tilt, reach, outside && !this.calm ? now : 0]
        .concat(Object.values(this.goalText))
        .join("|"),
      view = `${cx}|${cy}`;
    this.busy = seen.some((p) => this.motion.get(p.id)!.moving) || view !== this.view || tilt !== 0;
    this.view = view;
    if (c.width !== mw || c.height !== mh) {
      c.width = mw;
      c.height = mh;
      this.drawn.map = "";
    }
    const css = c.style;
    css.width = `${(mw * z) / k}px`;
    css.height = `${(mh * z) / k}px`;
    css.transform = `translate(${(mx - cx) * z}px, ${(my - cy) * z}px)`;
    if (this.drawn.map !== mapKey) {
      this.drawn.map = mapKey;
      this.drawMap(g, { x: mx, y: my, w: vw + 1, h: vh + 1 }, k, { seen, me, zone, reach, tilt });
    }
    this.drawOver(now, base, { cx, cy, zone: zone.id });
    this.drawConfetti(dt);
  }
  private view = "";
  /** Passo do boneco: parado, um pé, parado, o outro. */
  private step4 = (m: Motion) => (m.moving ? [1, 0, 2, 0][Math.floor(m.walked * 9) % 4] : 0);

  private turn = 0;
  /** Põe uma etiqueta num ponto do ecrã. `x` é o meio e `y` o cimo. */
  private tag(key: string, cls: string, text: string, x: number, y: number): Tag | null {
    const { w: W, h: H } = this.size;
    if (x < -160 || x > W + 160 || y < -60 || y > H + 60) return null;
    let t = this.tagOf.get(key);
    if (!t) {
      t = { el: document.createElement("span"), cls: "", text: "", at: "", w: 0, turn: 0 };
      this.tagOf.set(key, t);
      this.tags.append(t.el);
    }
    if (t.cls !== cls) t.el.className = t.cls = cls;
    if (t.text !== text) {
      t.el.textContent = t.text = text;
      t.w = 0;
    }
    this.moveTag(t, x, y);
    t.turn = this.turn;
    return t;
  }
  private moveTag(t: Tag, x: number, y: number) {
    const d = devicePixelRatio || 1,
      at = `translate(${Math.round(x * d) / d}px, ${Math.round(y * d) / d}px) translateX(-50%)`;
    if (t.at !== at) t.el.style.transform = t.at = at;
  }
  /** Só se volta a passar por aqui quando algo muda. */
  private drawOver(now: number, base: string, v: { cx: number; cy: number; zone: string }) {
    const z = this.zoom,
      say = [...this.people.values()].map((p) => {
        const m = this.motion.get(p.id)!;
        if (m.reaction && now - m.reaction.at > REACTION_MS) m.reaction = null;
        if (m.bubble && m.bubble.until < now) m.bubble = null;
        return [
          p.name,
          zoneAt(p.x, p.y).id,
          p.mic,
          p.hand,
          m.speakUntil > now,
          m.bubble?.text,
          m.reaction?.at,
        ].join();
      }),
      key = [base, v.cx, v.cy, this.atBell, ...say].join("|");
    if (key === this.drawn.labels) return;
    this.drawn.labels = key;
    this.turn++;
    this.drawLabels(now, (x, y) => [(x * T - v.cx) * z, (y * T - v.cy) * z], v.zone);
    for (const [k, t] of this.tagOf)
      if (t.turn !== this.turn) {
        t.el.remove();
        this.tagOf.delete(k);
      }
  }

  /** O logótipo original já no tamanho certo, em vez de o reduzir em cada desenho. */
  private logoAt(g: CanvasRenderingContext2D, x: number, y: number, size: number, k: number) {
    if (!this.logo.complete || !this.logo.naturalWidth) return;
    const n = Math.round(size * k),
      key = `${n}`;
    let s = this.logos.get(key);
    if (!s) {
      s = document.createElement("canvas");
      s.width = s.height = n;
      const q = s.getContext("2d")!;
      q.imageSmoothingQuality = "high";
      q.drawImage(this.logo, 0, 0, n, n);
      this.logos.set(key, s);
    }
    g.drawImage(s, x, y, size, size);
  }

  private drawMap(
    g: CanvasRenderingContext2D,
    v: { x: number; y: number; w: number; h: number },
    k: number,
    s: {
      seen: Person[];
      me: Person;
      zone: ReturnType<typeof zoneAt>;
      reach: boolean;
      tilt: number;
    },
  ) {
    const { x: cx, y: cy, w: vw, h: vh } = v,
      { me, zone } = s;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#59606e";
    g.fillRect(0, 0, this.map.width, this.map.height);
    g.setTransform(k, 0, 0, k, -cx * k, -cy * k);
    if (this.city.bg) g.drawImage(this.city.bg, CITY.x0 * T, CITY.y0 * T);
    g.drawImage(this.bg, 0, 0);
    for (const l of [...LOGOS, CITY_LOGO]) this.logoAt(g, l.x, l.y, l.size, k);
    this.drawGoalScreen(g);

    // Até onde chega a minha voz, enquanto há alguém por perto numa zona aberta.
    if (s.reach) {
      g.beginPath();
      g.ellipse(me.x * T, me.y * T, HEARING_TILES * T, HEARING_TILES * T, 0, 0, 7);
      g.fillStyle = "rgba(226,191,135,.13)";
      g.fill();
      g.strokeStyle = "rgba(185,145,91,.6)";
      g.lineWidth = 1;
      g.setLineDash([4, 4]);
      g.stroke();
      g.setLineDash([]);
    }
    // Tudo o que tem altura, de trás para a frente.
    const layers: Layer[] = this.city.layers({ x: cx, y: cy, w: vw, h: vh });
    for (const f of this.statics) {
      if (f.x > cx + vw + 60 || f.x + 260 < cx || f.y > cy + vh + 60 || f.y + 60 < cy) continue;
      layers.push({
        base: f.seat ? f.base - 14 : f.base,
        draw: () => g.drawImage(f.s.img, f.x + f.s.ox, f.y + f.s.oy),
      });
      if (f.back)
        layers.push({ base: f.base + 3, draw: () => g.drawImage(chairBack(), f.x - 1, f.y + 3) });
    }
    layers.push({
      base: (BELL.y + 1) * T + 0.5,
      draw: () => g.drawImage(bellSprite(s.tilt), (BELL.x + 1) * T - 18, BELL.y * T - 29),
    });
    for (const q of ZONES)
      if (q.door)
        layers.push({
          base: (q.door.y + q.door.h) * T,
          draw: () =>
            g.drawImage(
              this.locked.has(q.id) &&
                ![...this.people.values()].some((p) =>
                  inside(q.door!, Math.floor(p.x), Math.floor(p.y)),
                )
                ? this.doors.shut
                : this.doors.open,
              q.door!.x * T,
              (q.door!.y + 1) * T,
            ),
        });
    for (const p of s.seen) {
      const m = this.motion.get(p.id)!;
      layers.push({
        base: p.y * T + (p.seat ? 6 : 4),
        draw: () => {
          const x = Math.round(p.x * T * k) / k,
            y = Math.round((p.y * T + 5) * k) / k;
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
          if (p.id === HELPER.id && p.dir === "down") {
            // O símbolo verdadeiro ao peito, a acompanhar o balanço do andar.
            const { x: lx, y: ly, size } = ROBOT_LOGO,
              bob = p.seat ? 2 : this.step4(m) ? -1 : 0;
            this.logoAt(g, -AV_W / 2 + 0.5 + lx, ly + bob, size, k);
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
    const wide = g.measureText(t.big).width > 70;
    g.fillStyle = "#cfe0ec";
    g.font = "600 5.5px Inter, sans-serif";
    g.textAlign = "right";
    // Se o mês inteiro não cabe ao lado da meta, ficam as três primeiras letras.
    g.fillText(wide ? t.small.slice(0, 3) : t.small, x + 115, y + 10);
    g.fillStyle = "#24506f";
    g.fillRect(x + 5, y + 16, 110, 5);
    g.fillStyle = "#b9915b";
    g.fillRect(x + 5, y + 16, 1.1 * t.percent, 5);
    g.textAlign = "left";
  }

  private drawLabels(now: number, at: (x: number, y: number) => [number, number], myZone: string) {
    // Os nomes das salas veem-se sempre; se o cimo da sala fica fora do ecrã, o nome desce com ele.
    const { left, right } = this.insets,
      top = Math.max(this.insets.top, this.insets.hud),
      keep = (v: number, a: number, b: number) =>
        a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v));
    for (const q of ZONES) {
      const n = [...this.people.values()].filter((p) =>
          inside(q, Math.floor(p.x), Math.floor(p.y)),
        ).length,
        small = q.capacity === 1 && q.w < 6,
        [x0, y0] = at(q.x, q.y),
        [x1, y1] = at(q.x + q.w, q.y + q.h),
        y = small ? y1 : keep(y0 - 1.6, Math.min(top + 14, y1 - 24), Infinity);
      // De longe as cabines ficam coladas umas às outras: o nome delas só cabe de perto.
      if (small && this.zoom < 1.5 && q.id !== myZone) continue;
      const half = Math.min(70, (x1 - x0) / 2);
      this.tag(
        `z|${q.id}`,
        `of-tag${q.id === myZone ? " is-mine" : n ? " is-used" : ""}`,
        `${this.locked.has(q.id) ? "Trancada · " : ""}${q.name}${n ? ` · ${n}` : ""}`,
        keep(keep((x0 + x1) / 2, left + 70, this.size.w - right - 70), x0 + half, x1 - half),
        y - 11,
      );
    }
    if (this.zoom >= 1.5) {
      const [x, y] = at(BELL.x + 1, BELL.y - 2.2);
      this.tag(
        "bell",
        `of-tag ${this.atBell ? "is-mine" : "is-used"}`,
        "Sino das vendas",
        x,
        y - 22,
      );
    }
    const used: { x: number; y: number; w: number }[] = [],
      hits = (x: number, y: number, w: number, gap: number) =>
        used.some((u) => Math.abs(u.x - x) < (u.w + w) / 2 && Math.abs(u.y - y) < gap),
      says: { id: string; text: string; x: number; y: number }[] = [];
    for (const p of [...this.people.values()].sort(
      (a, b) => a.y - b.y || (a.id === this.meId ? 1 : -1),
    )) {
      const m = this.motion.get(p.id)!,
        [x, y0] = at(p.x, p.y),
        me = p.id === this.meId,
        ai = p.id === HELPER.id,
        first = p.name.split(" ")[0];
      let y = y0 - (p.seat ? 23 : 25) * this.zoom - 13;
      const t = this.tag(
        `p|${p.id}`,
        `of-tag of-who${me ? " is-mine" : ai ? " is-ai" : ""}${p.mic || ai ? "" : " is-muted"}${m.speakUntil > now ? " is-talking" : ""}`,
        me ? `${first} (tu)` : first,
        x,
        y - 11,
      );
      if (!t) continue;
      t.el.style.setProperty("--dot", STATUS_INFO[p.status].color);
      // Medir obriga a página a fazer contas: só quando o texto muda.
      const w = (t.w ||= t.el.offsetWidth);
      for (let k = 0; k < 4 && hits(x, y, w, 21); k++) y -= 22;
      used.push({ x, y, w });
      this.moveTag(t, x, y - 11);
      if (p.hand) this.tag(`h|${p.id}`, "of-hand", "✋", x + w / 2 + 14, y - 11);
      if (m.reaction)
        this.tag(`r|${p.id}|${m.reaction.at}`, "of-emoji", m.reaction.emoji, x, y - 44);
      else if (m.bubble) says.push({ id: p.id, text: m.bubble.text, x, y: y - 31 });
    }
    // Os balões vêm no fim, para não taparem o nome de ninguém nem uns aos outros.
    for (const b of says) {
      const t = this.tag(`b|${b.id}`, "of-say", b.text, b.x, b.y - 14);
      if (!t) continue;
      const w = (t.w ||= t.el.offsetWidth);
      for (let k = 0; k < 6 && hits(b.x, b.y, w, 26); k++) b.y -= 14;
      used.push({ x: b.x, y: b.y, w });
      this.moveTag(t, b.x, b.y - 14);
    }
  }
  /** A tela de cima só ocupa memória enquanto há confetes. */
  private drawConfetti(dt: number) {
    const { w, h } = this.size,
      c = this.canvas,
      g = this.ctx;
    this.confetti = this.confetti.filter((f) => f.y < h + 20);
    const n = this.confetti.length ? w : 0;
    if (c.width !== n) {
      c.width = n;
      c.height = n && h;
    }
    if (!n) return;
    g.clearRect(0, 0, w, h);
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
