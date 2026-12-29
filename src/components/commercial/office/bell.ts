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

const WAV_RATE = 22050;
/** Várias pancadas seguidas num ficheiro WAV, para tocar como um som normal da página. */
export function bellWav(strikes: number): ArrayBuffer {
  const one = bellSamples(WAV_RATE),
    gap = Math.floor(STRIKE_GAP * WAV_RATE),
    n = one.length + gap * (strikes - 1),
    mix = new Float32Array(n);
  for (let s = 0; s < strikes; s++)
    for (let i = 0; i < one.length; i++) mix[s * gap + i] += one[i] * (s % 2 ? 0.75 : 1);
  let peak = 0;
  for (const v of mix) peak = Math.max(peak, Math.abs(v));
  const out = new DataView(new ArrayBuffer(44 + n * 2)),
    text = (at: number, t: string) =>
      [...t].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, WAV_RATE, true);
  out.setUint32(28, WAV_RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, (mix[i] / peak) * 0.9 * 32767, true);
  return out.buffer as ArrayBuffer;
}
const wavs = new Map<number, ArrayBuffer>(),
  urls = new Map<number, string>();
const wav = (strikes: number) => {
  if (!wavs.has(strikes)) wavs.set(strikes, bellWav(strikes));
  return wavs.get(strikes)!;
};
/**
 * Toca o sino pelo mesmo caminho das vozes da chamada, que é o que se ouve de certeza a meio de uma conversa.
 * Se o navegador não deixar, devolve falso e toca-se pelo outro (playBellIn).
 */
export async function playBell(strikes: number, volume: number): Promise<boolean> {
  try {
    if (!urls.has(strikes))
      urls.set(strikes, URL.createObjectURL(new Blob([wav(strikes)], { type: "audio/wav" })));
    const a = new Audio(urls.get(strikes));
    a.volume = volume;
    await a.play();
    return true;
  } catch {
    return false;
  }
}
export async function playBellIn(ctx: AudioContext, strikes: number, volume: number) {
  const src = ctx.createBufferSource(),
    g = ctx.createGain();
  src.buffer = await ctx.decodeAudioData(wav(strikes).slice(0));
  g.gain.value = volume;
  src.connect(g).connect(ctx.destination);
  src.start();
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
