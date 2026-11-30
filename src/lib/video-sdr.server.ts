// Converte vídeos HDR (iPhone: BT.2020 + HLG/PQ) para cores normais (SDR, BT.709).
// O editor de vídeo (Kling) responde "Failed to load video" a vídeos com etiquetas HDR,
// mesmo depois de redimensionados. Server-only.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function ffmpegPath(): Promise<string | null> {
  try {
    const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
    const p = typeof mod === "string" ? mod : mod.default ?? null;
    return p || null;
  } catch {
    return null;
  }
}

function run(bin: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-20_000);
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

const HDR_RE = /bt2020|arib-std-b67|smpte2084|hlg/i;

export type SdrResult = { bytes: Uint8Array; hdr: boolean; converted: boolean; note?: string };

/**
 * Devolve o vídeo pronto para o editor: se for HDR, faz tone-mapping para SDR (H.264, 30 fps, AAC);
 * caso contrário devolve os mesmos bytes. Nunca lança: em caso de falha devolve o original com uma nota.
 */
export async function toSdrIfNeeded(input: Uint8Array, timeoutMs = 150_000): Promise<SdrResult> {
  const bin = await ffmpegPath();
  if (!bin) return { bytes: input, hdr: false, converted: false, note: "ffmpeg indisponível" };
  const dir = await mkdtemp(join(tmpdir(), "sdr-"));
  const src = join(dir, "in.mp4");
  const out = join(dir, "out.mp4");
  try {
    await writeFile(src, input);
    const probe = await run(bin, ["-hide_banner", "-i", src], 20_000);
    const videoLine = probe.stderr.split("\n").find((l) => /Stream #.*Video:/.test(l)) ?? "";
    const hdr = HDR_RE.test(videoLine);
    if (!hdr) return { bytes: input, hdr: false, converted: false };
    const vf =
      "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0," +
      "zscale=t=bt709:m=bt709:r=tv,format=yuv420p";
    const res = await run(
      bin,
      [
        "-hide_banner", "-loglevel", "error", "-y", "-i", src,
        "-vf", vf, "-r", "30",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out,
      ],
      timeoutMs,
    );
    if (res.code !== 0) {
      // Plano B: só reescrever as etiquetas de cor (sem recodificar), que também chega ao editor.
      const copy = await run(
        bin,
        [
          "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-c:v", "copy",
          "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1",
          "-c:a", "copy", "-movflags", "+faststart", out,
        ],
        30_000,
      );
      if (copy.code !== 0) return { bytes: input, hdr: true, converted: false, note: `ffmpeg falhou: ${res.stderr.slice(-200)}` };
      return { bytes: new Uint8Array(await readFile(out)), hdr: true, converted: true, note: "só etiquetas" };
    }
    return { bytes: new Uint8Array(await readFile(out)), hdr: true, converted: true };
  } catch (e) {
    return { bytes: input, hdr: false, converted: false, note: e instanceof Error ? e.message : String(e) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
