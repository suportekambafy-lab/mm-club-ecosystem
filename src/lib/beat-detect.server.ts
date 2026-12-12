// Deteta o andamento (BPM) e a primeira batida de uma música, para os cortes do anúncio caírem nas batidas.
// Usa o ffmpeg do servidor para descodificar (mono, 11 025 Hz) e um envelope de ataques
// (subida de energia em graves e no total) com autocorrelação. Sem dependências novas.
import { spawn } from "node:child_process";

const SR = 11025;
const HOP = 128; // ~11,6 ms

export type BeatInfo = { bpm: number; beat: number; firstBeat: number };

async function ffmpegBin(): Promise<string> {
  const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
  const p = typeof mod === "string" ? mod : mod.default ?? null;
  if (!p) throw new Error("ffmpeg indisponível");
  return p;
}

async function decode(file: string, seconds: number): Promise<Float32Array> {
  const bin = await ffmpegBin();
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, ["-hide_banner", "-loglevel", "error", "-t", String(seconds), "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "pipe:1"]);
    const chunks: Buffer[] = [];
    proc.stdout.on("data", (c: Buffer) => chunks.push(c));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg saiu com ${code}`));
      const buf = Buffer.concat(chunks);
      resolve(new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4)));
    });
  });
}

/** Envelope de ataques: subida (só positiva) da energia em janelas de HOP amostras, graves com mais peso. */
export function onsetEnvelope(pcm: Float32Array): Float32Array {
  const n = Math.floor(pcm.length / HOP);
  const full = new Float32Array(n);
  const low = new Float32Array(n);
  let lp = 0;
  const a = Math.exp((-2 * Math.PI * 150) / SR); // passa-baixo de 1.ª ordem, ~150 Hz (bombo)
  for (let i = 0; i < n; i++) {
    let e = 0;
    let el = 0;
    for (let j = i * HOP; j < (i + 1) * HOP; j++) {
      const x = pcm[j];
      lp = a * lp + (1 - a) * x;
      e += x * x;
      el += lp * lp;
    }
    full[i] = Math.log1p(1000 * e);
    low[i] = Math.log1p(1000 * el);
  }
  const env = new Float32Array(n);
  for (let i = 1; i < n; i++) env[i] = Math.max(0, full[i] - full[i - 1]) + 2 * Math.max(0, low[i] - low[i - 1]);
  // tira a média móvel (~0,5 s) para ficar só com os picos
  const w = Math.round((0.5 * SR) / HOP);
  let acc = 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    acc += env[i];
    if (i >= w) acc -= env[i - w];
    out[i] = Math.max(0, env[i] - acc / Math.min(i + 1, w));
  }
  return out;
}

/** Andamento por autocorrelação (70 a 180 BPM, preferência suave por 90 a 140) e fase da batida. */
export function tempoFromEnvelope(env: Float32Array): BeatInfo {
  const fps = SR / HOP;
  const minLag = Math.floor((60 / 180) * fps);
  const maxLag = Math.ceil((60 / 70) * fps);
  let best = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag];
    const bpm = (60 * fps) / lag;
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 0.6, 2));
    const score = (s / (env.length - lag)) * prior;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  // afinar o período com interpolação parabólica
  const ac = (lag: number) => {
    let s = 0;
    for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag];
    return s / (env.length - lag);
  };
  const y0 = ac(best - 1);
  const y1 = ac(best);
  const y2 = ac(best + 1);
  const denom = y0 - 2 * y1 + y2;
  const lag = denom !== 0 ? best + (0.5 * (y0 - y2)) / denom : best;
  // fase: o deslocamento cuja grelha de batidas apanha mais energia
  let bestPhase = 0;
  let bestSum = -Infinity;
  const steps = Math.ceil(lag);
  for (let p = 0; p < steps; p++) {
    let s = 0;
    for (let t = p; t < env.length; t += lag) s += env[Math.round(t)] ?? 0;
    if (s > bestSum) {
      bestSum = s;
      bestPhase = p;
    }
  }
  const beat = lag / fps;
  return { bpm: Math.round((60 / beat) * 10) / 10, beat, firstBeat: bestPhase / fps };
}

/** Lê um ficheiro de áudio e devolve BPM, duração de uma batida e a primeira batida (segundos). */
export async function detectBeats(file: string, seconds = 40): Promise<BeatInfo> {
  const pcm = await decode(file, seconds);
  if (pcm.length < SR * 4) throw new Error("Música curta demais para medir o ritmo.");
  return tempoFromEnvelope(onsetEnvelope(pcm));
}
