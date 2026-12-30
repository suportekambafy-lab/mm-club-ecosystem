// Capas das lives apresentadas pelo Victor: o fundo é sempre o modelo do MM Club
// (preto com luzes douradas) e a foto real dele entra por cima, sem IA na cara.
// victor, 29/12/2026: não inventar outros fundos. As fotos já vêm recortadas em
// 1920x1080, com sombra e contraluz, em src/assets/live-host. Server-only.

import sofa from "@/assets/live-host/sofa.webp?inline";
import cozinha from "@/assets/live-host/cozinha.webp?inline";
import mesa from "@/assets/live-host/mesa.webp?inline";
import oculos from "@/assets/live-host/oculos.webp?inline";
import fundo1 from "@/assets/live-host/fundo-1.jpg?inline";
import fundo2 from "@/assets/live-host/fundo-2.jpg?inline";
import fundo3 from "@/assets/live-host/fundo-3.jpg?inline";
import fundo4 from "@/assets/live-host/fundo-4.jpg?inline";
import fundo5 from "@/assets/live-host/fundo-5.jpg?inline";
import retrato from "@/assets/live-host/retrato.jpg?inline";

const HOST_POSES = [sofa, cozinha, mesa, oculos];
const BACKGROUNDS = [fundo1, fundo2, fundo3, fundo4, fundo5];

/** Número de capas diferentes (cada pose com cada fundo). */
export const HOST_COVER_COUNT = HOST_POSES.length * BACKGROUNDS.length;

/** Retrato do Victor para as capas a dois (com convidado). */
export const HOST_PORTRAIT = retrato;

function dataUrlBytes(url: string): Buffer {
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/** Junta uma foto do Victor a um dos fundos MM Club. Sem número, escolhe ao acaso. */
export async function composeHostCover(
  variant = Math.floor(Math.random() * HOST_COVER_COUNT),
): Promise<Uint8Array> {
  const pose = HOST_POSES[variant % HOST_POSES.length];
  const background = BACKGROUNDS[Math.floor(variant / HOST_POSES.length) % BACKGROUNDS.length];
  const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
  const bin = typeof mod === "string" ? mod : mod.default;
  if (!bin) throw new Error("ffmpeg indisponível no servidor.");
  const { execFile } = await import("node:child_process");
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");

  const dir = await mkdtemp(join(tmpdir(), "live-cover-"));
  try {
    const bg = join(dir, "bg.jpg");
    const host = join(dir, "host.webp");
    const out = join(dir, "out.jpg");
    await writeFile(bg, dataUrlBytes(background));
    await writeFile(host, dataUrlBytes(pose));
    await new Promise<void>((resolve, reject) => {
      execFile(
        bin,
        [
          "-y", "-i", bg, "-i", host,
          "-filter_complex",
          "[0:v]scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,format=rgba[b];[1:v]format=rgba[h];[b][h]overlay=0:0:format=rgb,format=yuvj444p",
          "-frames:v", "1", "-q:v", "2", out,
        ],
        { timeout: 30_000 },
        (err, _o, stderr) => (err ? reject(new Error(`Falha ao montar a capa: ${String(stderr).slice(-200)}`)) : resolve()),
      );
    });
    return new Uint8Array(await readFile(out));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
