// Capas das lives apresentadas pelo Victor: a IA só cria o fundo (com o tema da
// live) e a foto real dele entra por cima, sem a IA lhe mexer na cara. Assim a
// capa sai sempre nítida e com a pessoa certa. As fotos já vêm recortadas em
// 1920x1080, com sombra, em src/assets/live-host. Server-only.

import sofa from "@/assets/live-host/sofa.webp?inline";
import cozinha from "@/assets/live-host/cozinha.webp?inline";
import mesa from "@/assets/live-host/mesa.webp?inline";
import oculos from "@/assets/live-host/oculos.webp?inline";
import fundo from "@/assets/live-host/fundo.jpg?inline";
import retrato from "@/assets/live-host/retrato.jpg?inline";

const HOST_POSES = [sofa, cozinha, mesa, oculos];

/** Retrato do Victor para as capas a dois (com convidado). */
export const HOST_PORTRAIT = retrato;

export function buildHostBackgroundPrompt(title: string): string {
  return [
    "Wide cinematic EMPTY background plate for a livestream cover, 16:9, with NO people at all.",
    "A premium modern interior at night in deep navy blue (#072135) tones, dark textured navy walls, with a soft warm golden light glow on the far right.",
    `On the left third only, softly out of focus: a few real objects that suggest the topic of this live class about e-commerce and digital business. The topic is: "${title.replace(/["\n\r]/g, " ").slice(0, 160)}". Use the topic only to choose the objects; never write it.`,
    "Keep the center and right side clean and uncluttered, because a person will be placed there.",
    "Photographic, realistic, shallow depth of field, 85mm lens, subtle film grain, rich contrast.",
    "ABSOLUTELY NO text, letters, numbers, logos, brand marks, UI, badges, silhouettes or people.",
  ].join(" ");
}

export function dataUrlBytes(url: string): Buffer {
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/** Junta a foto do Victor ao fundo. Sem fundo da IA, usa o fundo de reserva. */
export async function composeHostCover(
  background: Uint8Array | null,
  pose = Math.floor(Math.random() * HOST_POSES.length),
): Promise<Uint8Array> {
  const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
  const bin = typeof mod === "string" ? mod : mod.default;
  if (!bin) throw new Error("ffmpeg indisponível no servidor.");
  const { execFile } = await import("node:child_process");
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");

  const dir = await mkdtemp(join(tmpdir(), "live-cover-"));
  try {
    const bg = join(dir, "bg");
    const host = join(dir, "host.webp");
    const out = join(dir, "out.jpg");
    await writeFile(bg, background ?? dataUrlBytes(fundo));
    await writeFile(host, dataUrlBytes(HOST_POSES[pose % HOST_POSES.length]));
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
