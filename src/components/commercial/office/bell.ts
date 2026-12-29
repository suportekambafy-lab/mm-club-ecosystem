/**
 * Som de um sino de latão, calculado parcial a parcial como num sino verdadeiro: a pancada do
 * badalo, os harmónicos desafinados que lhe dão a cor e a cauda grave que fica a soar.
 */
const STRIKE_HZ = 784;
/** [altura relativa, força, segundos até quase se calar] */
const PARTIALS: [number, number, number][] = [
  [0.5, 0.34, 4.6],
  [1, 0.5, 3.4],
  [1.19, 0.42, 2.7],
  [1.5, 0.2, 1.9],
  [2, 0.62, 2.2],
  [2.52, 0.24, 1.3],
  [2.67, 0.2, 1.1],
  [3.01, 0.32, 1],
  [4.17, 0.24, 0.65],
  [5.43, 0.16, 0.42],
  [6.8, 0.1, 0.26],
  [8.2, 0.07, 0.16],
];
export const BELL_SECONDS = 4.6;
/** Tempo entre duas pancadas: meio balanço do sino. */
export const STRIKE_GAP = 0.62;

export function bellSamples(rate: number): Float32Array<ArrayBuffer> {
  const n = Math.floor(rate * BELL_SECONDS),
    out = new Float32Array(n);
  for (const [ratio, gain, life] of PARTIALS)
    // Cada parcial são dois tons quase iguais: é isso que faz o sino ondular.
    for (const detune of [-0.0007, 0.0009]) {
      const w = (2 * Math.PI * STRIKE_HZ * ratio * (1 + detune)) / rate,
        k = Math.exp(-6.9 / (life * rate));
      let a = gain / 2;
      for (let i = 0; i < n && a > 1e-6; i++) {
        out[i] += a * Math.sin(w * i);
        a *= k;
      }
    }
  // A pancada seca do badalo no metal.
  let seed = 11;
  for (let i = 0; i < rate * 0.03; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] += (seed / 1073741823 - 1) * 0.5 * Math.exp(-i / (rate * 0.005));
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const attack = rate * 0.0015,
    fade = rate * 0.4;
  for (let i = 0; i < n; i++)
    out[i] = (out[i] / peak) * Math.min(1, i / attack) * Math.min(1, (n - 1 - i) / fade);
  return out;
}

let buffer: AudioBuffer | null = null;
/** Toca o sino. O contexto tem de ter sido aberto num clique ou numa tecla. */
export function playBell(ctx: AudioContext, strikes: number) {
  if (!buffer || buffer.sampleRate !== ctx.sampleRate) {
    const s = bellSamples(ctx.sampleRate);
    buffer = ctx.createBuffer(1, s.length, ctx.sampleRate);
    buffer.copyToChannel(s, 0);
  }
  const limit = ctx.createDynamicsCompressor();
  limit.connect(ctx.destination);
  for (let i = 0; i < strikes; i++) {
    const src = ctx.createBufferSource(),
      g = ctx.createGain();
    src.buffer = buffer;
    g.gain.value = i % 2 ? 0.42 : 0.55;
    src.connect(g).connect(limit);
    src.start(ctx.currentTime + 0.02 + i * STRIKE_GAP);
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
