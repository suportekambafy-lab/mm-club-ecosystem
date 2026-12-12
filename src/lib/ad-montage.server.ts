// Montagem do "Anúncio que vende" do MM Studio (pedido do victor, 11/12/2026).
// Copia a estrutura dos anúncios validados que ele enviou (ICON Amsterdam):
//  - vários planos curtos do mesmo produto, com cortes rápidos;
//  - texto da oferta posto por cima na edição (a IA escreve mal), nunca gerado;
//  - fecho de 2,5 s com logótipo, oferta e botão;
//  - saída em 9:16 (Stories/Reels) e 4:5 (Feed).
// Só usa ffmpeg (ffmpeg-static): não gasta créditos de IA. Server-only.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MONTSERRAT_EXTRABOLD_B64, MONTSERRAT_MEDIUM_B64 } from "./ad-montage-fonts";

export type AdStyle =
  /** Painel branco à esquerda com foto, nome, preço antigo riscado e preço novo. */
  | "price_panel"
  /** Faixa da promoção em cima + selo redondo com o preço em baixo. */
  | "banner_badge"
  /** Cortes muito rápidos, sem texto (lookbook). */
  | "lookbook"
  /** Cortes médios sem texto, para levar voz e legendas por cima. */
  | "voice"
  /** Um só plano, sem cortes. */
  | "single";

export type AdFormat = "9:16" | "4:5";

export type AdMontageInput = {
  /** Planos (MP4), de preferência 3 a 5, do mesmo produto. */
  clips: Uint8Array[];
  style: AdStyle;
  formats?: AdFormat[];
  /** Duração total com o fecho (s). Por defeito 14. */
  totalSeconds?: number;
  brandName: string;
  /** Logótipo (PNG/JPG). Sem ele, o nome da marca é escrito. */
  logo?: Uint8Array | null;
  /** Foto do produto para o painel (PNG/JPG). */
  productImage?: Uint8Array | null;
  productName?: string;
  /** Ex.: "140 €". */
  oldPrice?: string;
  /** Ex.: "69 €". */
  newPrice?: string;
  /** Pequena etiqueta por cima do preço, ex.: "BLACK FRIDAY" ou "PACK 2". */
  priceTag?: string;
  /** Linha grande da oferta, ex.: "BLACK FRIDAY". */
  offerTitle?: string;
  /** Segunda linha, ex.: "ATÉ 75% DE DESCONTO". */
  offerLine?: string;
  /** Linha pequena do fecho, ex.: "STOCK LIMITADO". */
  offerSmall?: string;
  /** Texto do botão do fecho. */
  cta?: string;
  /** Cor de destaque (hex). Por defeito o vermelho-escuro dos anúncios. */
  accent?: string;
  endTheme?: "light" | "dark";
  /** Música (MP3/M4A). Sem ela o vídeo sai sem som, exceto no estilo "single". */
  music?: Uint8Array | null;
  /** Plano de cortes já decidido. Sem ele usa planShots(style). */
  shots?: Shot[];
  /**
   * Troca de cor no mesmo gesto: os clipes são a mesma coreografia em cores diferentes
   * (e, se `detailLast`, o último é um grande plano da textura). O estilo só decide o texto por cima.
   */
  colorSwap?: {
    detailLast?: boolean;
    /** Segundos entre cortes (0,45 normal; 0,28 rápido). */
    step?: number;
    /** Duração de uma batida da música: os cortes passam a cair nas batidas (gancho e detalhes também). */
    beat?: number;
    fast?: boolean;
  };
  /** Segundo da música onde começa o anúncio (a primeira batida), para o 1.º corte cair na batida. */
  musicStart?: number;
  /**
   * Zonas a não tapar (rostos), em fração do quadro do clipe (0–1). A faixa e o selo vão para onde
   * não as tapem. Sem esta informação a faixa vai para baixo (o rosto costuma estar em cima).
   */
  avoid?: Box[] | null;
  /** Proporção largura/altura dos clipes (Gemini: 9/16). */
  clipAspect?: number;
  /**
   * Editor: `bare` = só os planos (e o painel vazio no price_panel), sem textos por cima; `overlay` = PNG
   * transparente do tamanho do formato, desenhado no navegador, posto por cima dos planos (não no fecho).
   */
  bare?: boolean;
  overlay?: Partial<Record<AdFormat, Uint8Array>>;
  /** Pré-visualização do editor: metade do tamanho, compressão rápida e sem som (uns segundos em vez de ~20). */
  preview?: boolean;
  /** Escolhas do editor (sem elas: automático). */
  bandPos?: "top" | "bottom";
  badgeCorner?: "tl" | "tr" | "bl" | "br";
  panelSide?: "left" | "right";
};

export type AdMontageOutput = Partial<Record<AdFormat, Uint8Array>>;

const END_SECONDS = 2.5;
const FPS = 30;

// ---------- utilidades ----------

async function ffmpegPath(): Promise<string> {
  try {
    const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
    const p = typeof mod === "string" ? mod : mod.default ?? null;
    if (p) return p;
  } catch {
    /* cai no erro abaixo */
  }
  throw new Error("ffmpeg indisponível no servidor.");
}

function run(bin: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-30_000);
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: String(e) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

async function probeDuration(bin: string, file: string): Promise<number> {
  const r = await run(bin, ["-hide_banner", "-i", file], 20_000);
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(r.stderr);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Largura de avanço (em milésimos do tamanho) da Montserrat ExtraBold: chega para riscar preços. */
const EXTRABOLD_ADV: Record<string, number> = {
  "0": 685, "1": 405, "2": 599, "3": 603, "4": 700, "5": 607, "6": 649, "7": 632, "8": 669, "9": 649,
  ",": 283, ".": 283, "€": 819, $: 647, R: 740, " ": 291,
};
export function textWidth(text: string, size: number): number {
  let u = 0;
  for (const ch of text) u += EXTRABOLD_ADV[ch] ?? 640;
  return (u / 1000) * size;
}

/** Parte um nome em linhas de no máximo `max` caracteres (por palavras). */
export function wrapWords(text: string, max: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= max) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/.?$/, "…");
    return kept;
  }
  return lines;
}

function hex(c: string | undefined, fallback: string): string {
  const v = (c ?? "").trim();
  return /^#?[0-9a-fA-F]{6}$/.test(v) ? `0x${v.replace("#", "")}` : fallback;
}

// ---------- plano de cortes ----------

export type Shot = { clip: number; start: number; dur: number };

/**
 * Escolhe os planos: alterna entre os clipes e avança dentro de cada um, para nunca repetir o mesmo
 * pedaço seguido. Lookbook: 0,35–0,6 s por plano (como os anúncios ao ritmo da música); os outros 1,2–1,8 s.
 */
export function planShots(style: AdStyle, clipDurations: number[], bodySeconds: number): Shot[] {
  const usable = clipDurations.map((d) => Math.max(0, d - 0.2));
  if (!usable.some((d) => d > 0.5)) throw new Error("Os planos são curtos demais para montar o anúncio.");
  if (style === "single") {
    const i = usable.findIndex((d) => d > 0.5);
    return [{ clip: i, start: 0.1, dur: Math.min(usable[i], bodySeconds) }];
  }
  const pattern = style === "lookbook" ? [0.45, 0.35, 0.55, 0.4, 0.6, 0.38] : [1.6, 1.2, 1.8, 1.4];
  const offsets = clipDurations.map(() => 0.15);
  const shots: Shot[] = [];
  let total = 0;
  let k = 0;
  let guard = 0;
  while (total < bodySeconds - 0.05 && guard++ < 400) {
    const clip = k % clipDurations.length;
    k++;
    if (usable[clip] < 0.5) continue;
    let dur = Math.min(pattern[shots.length % pattern.length], bodySeconds - total);
    if (dur < 0.25) {
      // resto muito pequeno: estica o último plano
      const last = shots[shots.length - 1];
      if (last) last.dur += dur;
      total += dur;
      break;
    }
    dur = Math.min(dur, usable[clip] - 0.15);
    if (offsets[clip] + dur > usable[clip]) offsets[clip] = 0.15;
    shots.push({ clip, start: offsets[clip], dur });
    offsets[clip] += dur + (style === "lookbook" ? 0.25 : 0.4);
    total += dur;
  }
  return shots;
}

/**
 * "Troca de cor no mesmo gesto" (o truque dos anúncios validados): os clipes `colors` são a mesma
 * coreografia filmada em cores diferentes; corta entre eles no MESMO instante do gesto, a cada
 * `step` segundos, para a roupa parecer mudar sozinha no corpo. O clipe `detail` (textura) entra
 * a meio, em dois cortes curtos.
 */
/** Número inteiro de batidas mais perto do alvo (uma batida no mínimo). */
export function onBeat(beat: number, target: number): number {
  const k = Math.max(1, Math.round(target / beat));
  return k * beat;
}

/** Ritmo dos cortes a partir da batida: normal ~0,4–0,8 s, rápido ~0,22–0,4 s, sempre múltiplos da batida. */
export function beatTiming(beat: number, fast = false) {
  // Meia batida só no ritmo rápido; no normal, batidas inteiras.
  const pick = (min: number) => (fast ? [0.5, 1, 2] : [1, 2, 4]).map((k) => k * beat).find((d) => d >= min) ?? 4 * beat;
  return { step: pick(fast ? 0.22 : 0.4), hook: onBeat(beat, 0.9), detail: onBeat(beat, 0.8) };
}

export function planColorSwap(
  colorDurations: number[],
  detail?: { index: number; duration: number } | null,
  step = 0.45,
  timing?: { hook?: number; detail?: number },
): Shot[] {
  const k = colorDurations.length;
  if (k < 1) throw new Error("Faltam os clipes das cores.");
  const D = Math.min(...colorDurations) - 0.15;
  if (D < 2) throw new Error("Os clipes das cores são curtos demais.");
  const hook = timing?.hook ?? 0.9;
  const dDur = timing?.detail ?? 0.8;
  const shots: Shot[] = [{ clip: 0, start: 0.1, dur: Math.min(hook, D - 0.1) }];
  let t = 0.1 + hook;
  let i = 1;
  let detailDone = !detail || detail.duration < 1.2;
  while (t + 0.25 < D) {
    if (!detailDone && t >= D * 0.5) {
      const dd = detail!;
      shots.push({ clip: dd.index, start: 0.2, dur: Math.min(dDur, dd.duration - 0.3) });
      if (dd.duration >= 2.6) shots.push({ clip: dd.index, start: Math.min(1.6, dd.duration - dDur - 0.1), dur: dDur });
      detailDone = true;
    }
    const dur = Math.min(step, D - t);
    shots.push({ clip: i % k, start: t, dur });
    t += dur;
    i++;
  }
  return shots;
}

// ---------- colocação inteligente (não tapar o rosto) ----------

export type Box = { x1: number; y1: number; x2: number; y2: number };

/** Passa uma caixa do quadro do clipe para o quadro de saída (o clipe é escalado a "cobrir" e cortado ao meio). */
export function mapBox(b: Box, clipAspect: number, VW: number, VH: number): Box {
  const sw = clipAspect;
  const sh = 1;
  const sc = Math.max(VW / sw, VH / sh);
  const ox = (sw * sc - VW) / 2;
  const oy = (sh * sc - VH) / 2;
  const f = (v: number, o: number, len: number, total: number) => Math.min(1, Math.max(0, (v * len * sc - o) / total));
  return { x1: f(b.x1, ox, sw, VW), x2: f(b.x2, ox, sw, VW), y1: f(b.y1, oy, sh, VH), y2: f(b.y2, oy, sh, VH) };
}

function overlap(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const h = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  return w * h;
}

function grow(b: Box, m: number): Box {
  return { x1: b.x1 - m, y1: b.y1 - m, x2: b.x2 + m, y2: b.y2 + m };
}

/**
 * Escolhe onde vão a faixa (em cima ou em baixo) e o selo (um canto ou um lado) para não tapar rostos.
 * Tudo em frações do quadro de saída. `faces` null = não sabemos: faixa em baixo, selo em cima à direita.
 */
export function placeBannerBadge(
  faces: Box[] | null,
  W: number,
  H: number,
  badgeD: number,
  force: { band?: "top" | "bottom"; corner?: "tl" | "tr" | "bl" | "br" } = {},
) {
  const bandH = 0.115;
  const top: Box = { x1: 0, x2: 1, y1: 0.075, y2: 0.075 + bandH };
  const bottom: Box = { x1: 0, x2: 1, y1: 0.85 - bandH, y2: 0.85 };
  const avoid = (faces ?? []).map((f) => grow(f, 0.03));
  const cost = (b: Box) => avoid.reduce((a, f) => a + overlap(b, f), 0);
  const band = force.band ? (force.band === "top" ? top : bottom) : faces === null ? bottom : cost(top) <= cost(bottom) ? top : bottom;
  const dw = badgeD / W;
  const dh = badgeD / H;
  const mx = 0.04;
  const my = 0.03;
  if (force.corner) {
    // Canto escolhido pelo aluno: só se afasta da faixa.
    const x = force.corner.endsWith("l") ? mx : 1 - mx - dw;
    const y = force.corner.startsWith("t") ? (band === top ? band.y2 + my : 0.06) : band === bottom ? band.y1 - my - dh : 0.96 - dh;
    return { band, badge: { x1: x, y1: y, x2: x + dw, y2: y + dh } };
  }
  const bandAvoid = grow(band, 0.01);
  const ys = band === top ? [0.96 - dh, 0.55 - dh / 2, band.y2 + my] : [0.06, 0.4, band.y1 - my - dh];
  const cands: Box[] = [];
  for (const y of ys) for (const x of [mx, 1 - mx - dw]) cands.push({ x1: x, y1: y, x2: x + dw, y2: y + dh });
  const scored = cands.map((c, i) => ({ c, i, k: cost(c) * 10 + overlap(c, bandAvoid) * 100 }));
  scored.sort((a, b) => a.k - b.k || a.i - b.i);
  return { band, badge: scored[0].c };
}

// ---------- desenho ----------

type Ctx = {
  W: number;
  H: number;
  fontBold: string;
  fontMedium: string;
  dir: string;
  files: number;
};

async function textFile(ctx: Ctx, text: string): Promise<string> {
  const p = join(ctx.dir, `t${ctx.files++}.txt`);
  await writeFile(p, text, "utf8");
  return p;
}

type DT = {
  text: string;
  size: number;
  color: string;
  /** Centro horizontal (px) ou x à esquerda se `left`. */
  x: number;
  left?: boolean;
  /** Linha de base (px). */
  baseline: number;
  bold?: boolean;
  box?: string;
  boxPad?: number;
  fadeIn?: boolean;
};

async function drawText(ctx: Ctx, d: DT): Promise<string> {
  const f = await textFile(ctx, d.text);
  const x = d.left ? `${Math.round(d.x)}` : `${Math.round(d.x)}-text_w/2`;
  const parts = [
    `drawtext=fontfile=${d.bold === false ? ctx.fontMedium : ctx.fontBold}`,
    `textfile=${f}`,
    "expansion=none",
    `fontsize=${Math.round(d.size)}`,
    `fontcolor=${d.color}`,
    `x=${x}`,
    `y=${Math.round(d.baseline)}-ascent`,
  ];
  if (d.box) parts.push("box=1", `boxcolor=${d.box}`, `boxborderw=${Math.round(d.boxPad ?? 8)}`);
  if (d.fadeIn) parts.push("alpha='min(1,t/0.45)'");
  return parts.join(":");
}

/**
 * Preço antigo riscado por cima e preço novo por baixo (como nos anúncios validados), centrados em `cx`.
 * Cada linha é medida e reduzida até caber em `maxW`: nunca sai do painel, seja "9 €" ou "1.299,00 €".
 */
async function drawPrices(
  ctx: Ctx,
  cx: number,
  baseline: number,
  oldPrice: string | undefined,
  newPrice: string,
  sizeNew: number,
  accent: string,
  oldColor: string,
  maxW: number,
): Promise<string[]> {
  const fit = (t: string, size: number) => Math.min(size, maxW / Math.max(1, textWidth(t, 1)));
  const sNew = fit(newPrice, sizeNew);
  const out: string[] = [];
  if (oldPrice) {
    const sOld = fit(oldPrice, sizeNew * 0.55);
    const wOld = textWidth(oldPrice, sOld);
    const yOld = baseline - sNew * 1.05;
    out.push(await drawText(ctx, { text: oldPrice, size: sOld, color: oldColor, x: cx, baseline: yOld }));
    const lineH = Math.max(2, Math.round(sOld * 0.09));
    out.push(
      `drawbox=x=${Math.round(cx - wOld / 2 - 3)}:y=${Math.round(yOld - sOld * 0.36)}:w=${Math.round(wOld + 6)}:h=${lineH}:color=${oldColor}:t=fill`,
    );
  }
  out.push(await drawText(ctx, { text: newPrice, size: sNew, color: accent, x: cx, baseline }));
  return out;
}

// ---------- uma versão (um formato) ----------

async function renderFormat(
  bin: string,
  ctx: Ctx,
  input: AdMontageInput,
  clipFiles: string[],
  clipDurations: number[],
  extra: { product?: string; logo?: string; music?: string; overlay?: string; noClipAudio?: boolean },
  out: string,
): Promise<void> {
  const { W, H } = ctx;
  const u = H / 1280; // escala vertical
  const accent = hex(input.accent, "0x8B1A1E");
  const total = Math.max(6, Math.min(30, input.totalSeconds ?? 14));
  const bodySeconds = total - END_SECONDS;
  const shots = input.shots?.length
    ? input.shots
    : input.colorSwap
      ? (() => {
          const cs = input.colorSwap;
          const tm = cs.beat ? beatTiming(cs.beat, cs.fast) : null;
          const step = tm?.step ?? cs.step;
          return cs.detailLast && clipDurations.length > 1
            ? planColorSwap(clipDurations.slice(0, -1), { index: clipDurations.length - 1, duration: clipDurations[clipDurations.length - 1] }, step, tm ?? undefined)
            : planColorSwap(clipDurations, null, step, tm ?? undefined);
        })()
      : planShots(input.style, clipDurations, bodySeconds);
  const bodyDur = shots.reduce((a, s) => a + s.dur, 0);
  const fullDur = bodyDur + END_SECONDS;

  const panel = input.style === "price_panel";
  const panelW = panel ? Math.round(W * 0.36) : 0;
  const VW = W - panelW;
  const VH = H;

  const args: string[] = ["-hide_banner", "-loglevel", "error", "-y"];
  clipFiles.forEach((f) => args.push("-i", f));
  let idx = clipFiles.length;
  let productIdx = -1;
  let logoIdx = -1;
  let audioIdx = -1;
  if (panel && extra.product) {
    args.push("-loop", "1", "-framerate", String(FPS), "-t", bodyDur.toFixed(3), "-i", extra.product);
    productIdx = idx++;
  }
  if (extra.logo) {
    args.push("-loop", "1", "-framerate", String(FPS), "-t", fullDur.toFixed(3), "-i", extra.logo);
    logoIdx = idx++;
  }
  if (extra.music) {
    args.push("-stream_loop", "-1", "-i", extra.music);
    audioIdx = idx++;
  }
  let overlayIdx = -1;
  if (extra.overlay) {
    args.push("-loop", "1", "-framerate", String(FPS), "-t", bodyDur.toFixed(3), "-i", extra.overlay);
    overlayIdx = idx++;
  }
  const bare = Boolean(input.bare || extra.overlay);

  const g: string[] = [];
  // 1) planos
  shots.forEach((s, i) => {
    g.push(
      `[${s.clip}:v]trim=start=${s.start.toFixed(3)}:duration=${s.dur.toFixed(3)},setpts=PTS-STARTPTS,` +
        `scale=${VW}:${VH}:force_original_aspect_ratio=increase,crop=${VW}:${VH},setsar=1,fps=${FPS},format=yuv420p[s${i}]`,
    );
  });
  g.push(`${shots.map((_, i) => `[s${i}]`).join("")}concat=n=${shots.length}:v=1:a=0[cut]`);

  // 2) camada da oferta
  const filters: string[] = [];
  if (panel) {
    g.push(`color=c=0xFAFAF8:s=${W}x${H}:r=${FPS}:d=${bodyDur.toFixed(3)},format=yuv420p[pbg]`);
    const right = input.panelSide === "right";
    g.push(`[pbg][cut]overlay=x=${right ? 0 : panelW}:y=0:shortest=1[pv]`);
    let base = "pv";
    const cx = right ? VW + panelW / 2 : panelW / 2;
    // O painel tem sempre a mesma largura: no 4:5 o texto não encolhe tanto como a altura.
    const pu = Math.max(u, 0.85);
    if (!bare) {
      // marca no topo do painel
      if (logoIdx >= 0) {
        const lw = Math.round(panelW * 0.62);
        g.push(`[${logoIdx}:v]scale=${lw}:-1,format=rgba[plogo]`);
        g.push(`[${base}][plogo]overlay=x=${Math.round(cx - lw / 2)}:y=${Math.round(H * 0.19)}-h:shortest=1[pv2]`);
        base = "pv2";
      } else {
        const name = input.brandName.toUpperCase();
        const size = Math.min(32 * pu, (panelW * 0.8) / Math.max(1, textWidth(name, 1)));
        filters.push(await drawText(ctx, { text: name, size, color: "0x111111", x: cx, baseline: H * 0.19 }));
      }
      // foto do produto
      if (productIdx >= 0) {
        const pw = Math.round(panelW * 0.92);
        const ph = Math.round(H * 0.27);
        g.push(`[${productIdx}:v]scale=${pw}:${ph}:force_original_aspect_ratio=decrease,format=rgba[pimg]`);
        g.push(`[${base}][pimg]overlay=x=${Math.round(cx)}-w/2:y=${Math.round(H * 0.37)}-h/2:shortest=1[pv3]`);
        base = "pv3";
      }
      let y = H * 0.565;
      if (input.productName) {
        const lines = wrapWords(input.productName, 15, 2);
        for (const line of lines) {
          const size = Math.min(23 * pu, (panelW * 0.88) / Math.max(1, textWidth(line, 1)));
          filters.push(await drawText(ctx, { text: line, size, color: "0x111111", x: cx, baseline: y }));
          y += 28 * pu;
        }
      }
      if (input.priceTag) {
        filters.push(
          await drawText(ctx, {
            text: input.priceTag.toUpperCase(), size: Math.min(18 * pu, (panelW * 0.78) / Math.max(1, textWidth(input.priceTag.toUpperCase(), 1))), color: "white", x: cx, baseline: Math.max(y + 22 * pu, H * 0.665),
            box: accent, boxPad: 7 * pu,
          }),
        );
      }
      if (input.newPrice) {
        filters.push(...(await drawPrices(ctx, cx, Math.max(y + 110 * pu, H * 0.79), input.oldPrice, input.newPrice, 54 * pu, accent, "0x8A8A8A", panelW * 0.88)));
      }
    }
    g.push(`[${base}]${filters.length ? filters.join(",") : "null"}[body]`);
  } else if (input.style === "banner_badge" && !bare) {
    const D = Math.round(Math.min(W * 0.36, H * 0.21));
    const faces = input.avoid === undefined || input.avoid === null ? null : input.avoid.map((b) => mapBox(b, input.clipAspect ?? 9 / 16, VW, VH));
    const place = placeBannerBadge(faces, W, H, D, { band: input.bandPos, corner: input.badgeCorner });
    // faixa (em cima ou em baixo, onde não tapa o rosto)
    const bandY = Math.round(H * place.band.y1);
    const bandH = Math.round(H * (place.band.y2 - place.band.y1));
    filters.push(`drawbox=x=0:y=${bandY}:w=${W}:h=${bandH}:color=${accent}:t=fill`);
    const l1 = (input.offerTitle ?? "").toUpperCase();
    const l2 = (input.offerLine ?? "").toUpperCase();
    const fitW = (t: string, size: number, maxW: number) => Math.min(size, maxW / Math.max(1, textWidth(t, 1)));
    if (l1 && l2) {
      filters.push(await drawText(ctx, { text: l1, size: fitW(l1, 34 * u, W * 0.9), color: "white", x: W / 2, baseline: bandY + bandH * 0.45 }));
      filters.push(await drawText(ctx, { text: l2, size: fitW(l2, 34 * u, W * 0.9), color: "white", x: W / 2, baseline: bandY + bandH * 0.82 }));
    } else if (l1 || l2) {
      filters.push(await drawText(ctx, { text: l1 || l2, size: fitW(l1 || l2, 40 * u, W * 0.9), color: "white", x: W / 2, baseline: bandY + bandH * 0.66 }));
    }
    g.push(`[cut]${filters.join(",")}[band]`);
    let base = "band";
    // selo redondo com o preço (cada linha medida e reduzida até caber dentro do círculo)
    if (input.newPrice) {
      const r = D / 2;
      const ring = Math.max(3, Math.round(D * 0.025));
      g.push(
        `color=c=white:s=${D}x${D}:r=${FPS}:d=${bodyDur.toFixed(3)},format=rgba,` +
          `geq=r='if(lt(hypot(X-${r},Y-${r}),${r - ring * 2}),255,if(lt(hypot(X-${r},Y-${r}),${r - ring}),${parseInt(accent.slice(2, 4), 16)},255))':` +
          `g='if(lt(hypot(X-${r},Y-${r}),${r - ring * 2}),255,if(lt(hypot(X-${r},Y-${r}),${r - ring}),${parseInt(accent.slice(4, 6), 16)},255))':` +
          `b='if(lt(hypot(X-${r},Y-${r}),${r - ring * 2}),255,if(lt(hypot(X-${r},Y-${r}),${r - ring}),${parseInt(accent.slice(6, 8), 16)},255))':` +
          `a='if(lt(hypot(X-${r},Y-${r}),${r}),255,0)'[badge]`,
      );
      const bx = Math.round(W * place.badge.x1);
      const by = Math.round(H * place.badge.y1);
      g.push(`[${base}][badge]overlay=x=${bx}:y=${by}:shortest=1[bb]`);
      base = "bb";
      const bcx = bx + r;
      const bf: string[] = [];
      const s = D / 260; // tamanhos pensados para um selo de 260 px
      // largura útil do círculo à altura de cada linha (corda), com folga
      const chord = (yFrac: number) => 2 * Math.sqrt(Math.max(0, (r - ring * 2) ** 2 - (D * yFrac - r) ** 2)) * 0.86;
      const tag = input.priceTag?.toUpperCase();
      const hasOld = Boolean(input.oldPrice);
      const yTag = hasOld ? 0.3 : 0.36;
      const yOld = 0.5;
      const yNew = hasOld ? 0.76 : tag ? 0.68 : 0.6;
      if (tag) bf.push(await drawText(ctx, { text: tag, size: fitW(tag, 22 * s, chord(yTag - 0.04)), color: accent, x: bcx, baseline: by + D * yTag }));
      if (input.oldPrice) {
        const so = fitW(input.oldPrice, 28 * s, chord(yOld - 0.05));
        bf.push(await drawText(ctx, { text: input.oldPrice, size: so, color: accent, x: bcx, baseline: by + D * yOld }));
        const wo = textWidth(input.oldPrice, so);
        bf.push(
          `drawbox=x=${Math.round(bcx - wo / 2 - 2)}:y=${Math.round(by + D * yOld - so * 0.36)}:w=${Math.round(wo + 4)}:h=${Math.max(2, Math.round(so * 0.09))}:color=${accent}:t=fill`,
        );
      }
      const sn = fitW(input.newPrice, 64 * s, Math.min(chord(yNew - 0.1), chord(yNew)));
      bf.push(await drawText(ctx, { text: input.newPrice, size: sn, color: accent, x: bcx, baseline: by + D * yNew }));
      g.push(`[${base}]${bf.join(",")}[body]`);
    } else {
      g.push(`[${base}]null[body]`);
    }
  } else {
    g.push(`[cut]null[body]`);
  }

  // 3) fecho
  const dark = input.endTheme === "dark";
  const fg = dark ? "white" : "0x111111";
  g.push(`color=c=${dark ? "0x0B0B0B" : "white"}:s=${W}x${H}:r=${FPS}:d=${END_SECONDS},format=yuv420p[ebg]`);
  let endBase = "ebg";
  const ef: string[] = [];
  let y = H * 0.44;
  if (logoIdx >= 0) {
    const lw = Math.round(W * 0.42);
    g.push(
      `[${logoIdx}:v]trim=duration=${END_SECONDS},setpts=PTS-STARTPTS,scale=${lw}:-1,format=rgba,fade=t=in:st=0:d=0.45:alpha=1[elogo]`,
    );
    g.push(`[${endBase}][elogo]overlay=x=(W-w)/2:y=${Math.round(H * 0.42)}-h:shortest=1[e1]`);
    endBase = "e1";
  } else {
    ef.push(await drawText(ctx, { text: input.brandName.toUpperCase(), size: 64 * u, color: fg, x: W / 2, baseline: H * 0.42, fadeIn: true }));
  }
  if (input.offerTitle) {
    y = H * 0.50;
    ef.push(await drawText(ctx, { text: input.offerTitle.toUpperCase(), size: 34 * u, color: fg, x: W / 2, baseline: y, fadeIn: true }));
  }
  if (input.offerLine) {
    y = H * 0.545;
    ef.push(
      await drawText(ctx, {
        text: input.offerLine.toUpperCase(), size: 34 * u, color: dark ? "white" : "0x111111", x: W / 2, baseline: y, fadeIn: true,
        box: dark ? accent : undefined, boxPad: 8 * u,
      }),
    );
  }
  if (input.offerSmall) {
    ef.push(await drawText(ctx, { text: input.offerSmall.toUpperCase().split("").join(" "), size: 17 * u, color: fg, x: W / 2, baseline: H * 0.585, bold: false, fadeIn: true }));
  }
  const cta = (input.cta ?? "Comprar agora").toUpperCase();
  const bw = Math.round(W * 0.34);
  const bh = Math.round(H * 0.042);
  const btnY = Math.round(H * 0.62);
  ef.push(`drawbox=x=${Math.round((W - bw) / 2)}:y=${btnY}:w=${bw}:h=${bh}:color=${dark ? accent : "0x111111"}:t=fill:enable='gte(t,0.3)'`);
  ef.push(await drawText(ctx, { text: cta, size: 17 * u, color: "white", x: W / 2, baseline: btnY + bh * 0.66, fadeIn: true }));
  g.push(`[${endBase}]${ef.join(",")}[end]`);

  // 4) juntar e som
  let bodyLabel = "body";
  if (overlayIdx >= 0) {
    g.push(`[${overlayIdx}:v]scale=${W}:${H},format=rgba[ovl]`);
    g.push(`[body][ovl]overlay=0:0:shortest=1,format=yuv420p[bodyo]`);
    bodyLabel = "bodyo";
  }
  g.push(`[${bodyLabel}][end]concat=n=2:v=1:a=0,format=yuv420p[v]`);
  let audioMap: string;
  if (audioIdx >= 0) {
    const ms = Math.max(0, input.musicStart ?? 0);
    g.push(`[${audioIdx}:a]atrim=${ms.toFixed(3)}:${(ms + fullDur).toFixed(3)},asetpts=PTS-STARTPTS,afade=t=out:st=${(fullDur - 0.8).toFixed(3)}:d=0.8[a]`);
    audioMap = "[a]";
  } else if (input.style === "single" && !extra.noClipAudio) {
    const s = shots[0];
    g.push(
      `[${s.clip}:a]atrim=start=${s.start.toFixed(3)}:duration=${s.dur.toFixed(3)},asetpts=PTS-STARTPTS,` +
        `apad=whole_dur=${fullDur.toFixed(3)},afade=t=out:st=${(s.dur - 0.5).toFixed(3)}:d=0.5[a]`,
    );
    audioMap = "[a]";
  } else {
    g.push(`anullsrc=r=44100:cl=stereo,atrim=0:${fullDur.toFixed(3)}[a]`);
    audioMap = "[a]";
  }

  args.push(
    "-filter_complex", g.join(";"),
    "-map", "[v]", "-map", audioMap,
    "-t", fullDur.toFixed(3),
    "-c:v", "libx264", "-preset", input.preview ? "ultrafast" : "veryfast", "-crf", input.preview ? "30" : "20", "-r", String(FPS), "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out,
  );
  const res = await run(bin, args, 240_000);
  if (res.code !== 0 && input.style === "single" && !extra.noClipAudio && audioIdx < 0 && /matches no streams|Stream specifier|0:a/i.test(res.stderr)) {
    // o clipe não tem som: repete uma vez, em silêncio
    return renderFormat(bin, ctx, input, clipFiles, clipDurations, { ...extra, noClipAudio: true }, out);
  }
  if (res.code !== 0) throw new Error(`Montagem falhou: ${res.stderr.slice(-600)}`);
}

/** Monta o anúncio a partir dos planos já gerados. Devolve um MP4 por formato pedido. */
export async function buildAdMontage(input: AdMontageInput): Promise<AdMontageOutput> {
  if (!input.clips.length) throw new Error("Faltam os planos do anúncio.");
  const bin = await ffmpegPath();
  const dir = await mkdtemp(join(tmpdir(), "ad-"));
  try {
    const fontBold = join(dir, "mb.ttf");
    const fontMedium = join(dir, "mm.ttf");
    await writeFile(fontBold, Buffer.from(MONTSERRAT_EXTRABOLD_B64, "base64"));
    await writeFile(fontMedium, Buffer.from(MONTSERRAT_MEDIUM_B64, "base64"));
    const clipFiles: string[] = [];
    const clipDurations: number[] = [];
    for (let i = 0; i < input.clips.length; i++) {
      const f = join(dir, `c${i}.mp4`);
      await writeFile(f, input.clips[i]);
      clipFiles.push(f);
      clipDurations.push(await probeDuration(bin, f));
    }
    const extra: { product?: string; logo?: string; music?: string } = {};
    if (input.productImage) {
      extra.product = join(dir, "product.img");
      await writeFile(extra.product, input.productImage);
    }
    if (input.logo) {
      extra.logo = join(dir, "logo.img");
      await writeFile(extra.logo, input.logo);
    }
    if (input.music) {
      extra.music = join(dir, "music.audio");
      await writeFile(extra.music, input.music);
    }
    const formats = input.formats?.length ? input.formats : (["9:16", "4:5"] as AdFormat[]);
    const result: AdMontageOutput = {};
    for (const fmt of formats) {
      const k = input.preview ? 0.5 : 1;
      const ctx: Ctx = { W: 720 * k, H: (fmt === "9:16" ? 1280 : 900) * k, fontBold, fontMedium, dir, files: 0 };
      const out = join(dir, `out-${fmt === "9:16" ? "v" : "f"}.mp4`);
      const ov = input.overlay?.[fmt];
      let overlay: string | undefined;
      if (ov) {
        overlay = join(dir, `overlay-${fmt === "9:16" ? "v" : "f"}.png`);
        await writeFile(overlay, ov);
      }
      await renderFormat(bin, ctx, input, clipFiles, clipDurations, { ...extra, overlay }, out);
      result[fmt] = new Uint8Array(await readFile(out));
    }
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
