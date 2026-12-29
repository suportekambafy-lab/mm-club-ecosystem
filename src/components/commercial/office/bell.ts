import bellAsset from "@/assets/sale-bell.mp3.asset.json";
import {
  SALE_BELL_STRIKES,
  SALE_BELL_STRIKE_GAP_MS,
  wait,
  waitEnded,
} from "@/lib/aplicacao/sale-bell";

/** Meio balanço do sino no desenho, em segundos. */
export const STRIKE_GAP = 0.62;

let audio: HTMLAudioElement | null = null,
  turn = 0;
/** Deixa o som já descarregado, para tocar logo que alguém puxe o sino. */
export function prepareBell() {
  if (audio) return;
  audio = new Audio(bellAsset.url);
  audio.preload = "auto";
  audio.load();
}
/**
 * O mesmo som das vendas do Comercial, com as mesmas três pancadas e a mesma pausa (ver useSaleBell).
 * Um toque novo recomeça do princípio. Devolve falso se o navegador não deixar tocar.
 */
export async function playBell(volume: number, onStrike: () => void): Promise<boolean> {
  prepareBell();
  const a = audio!,
    mine = ++turn;
  a.volume = volume;
  for (let i = 0; i < SALE_BELL_STRIKES; i++) {
    try {
      a.currentTime = 0;
      await a.play();
    } catch {
      return mine !== turn || i > 0;
    }
    if (mine !== turn) return true;
    if (i) onStrike();
    await waitEnded(a);
    if (mine === turn && i < SALE_BELL_STRIKES - 1) await wait(SALE_BELL_STRIKE_GAP_MS);
    if (mine !== turn) return true;
  }
  return true;
}
export function stopBell() {
  turn++;
  audio?.pause();
}
/** Outro caminho, para quando o navegador recusa o som normal da página. */
export async function playBellIn(ctx: AudioContext, volume: number) {
  const file = await fetch(bellAsset.url),
    sound = await ctx.decodeAudioData(await file.arrayBuffer()),
    g = ctx.createGain();
  g.gain.value = volume;
  g.connect(ctx.destination);
  for (let i = 0; i < SALE_BELL_STRIKES; i++) {
    const src = ctx.createBufferSource();
    src.buffer = sound;
    src.connect(g);
    src.start(ctx.currentTime + i * (sound.duration + SALE_BELL_STRIKE_GAP_MS / 1000));
  }
}
/** Dois toques secos na madeira: alguém bateu à porta ou chamou. */
export function playKnock(ctx: AudioContext) {
  for (const at of [0.02, 0.2]) {
    const osc = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime + at;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.09);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }
}
