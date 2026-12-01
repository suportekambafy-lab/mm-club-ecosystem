// Miniaturas leves para as grelhas do MM Studio (server-only).
// As fotos geradas têm ~2300×3500 px em PNG (1–2 MB cada) e os vídeos não tinham capa,
// por isso cada grelha descarregava dezenas de MB. Aqui fazemos uma miniatura WebP/JPEG
// pequena (por omissão 480 px de largura) com o ffmpeg que já vai no servidor.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function ffmpegBin(): Promise<string> {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
    const p = typeof mod === "string" ? mod : mod.default ?? null;
    if (p) return p;
  } catch {
    /* sem ffmpeg-static: tenta o do sistema */
  }
  return "ffmpeg";
}

function run(bin: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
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

export const VIDEO_RE = /\.(mp4|mov|webm|m4v)(?:$|\?)/i;

/** Só aceitamos ficheiros do nosso Supabase Storage (evita servir de proxy para outros sites). */
export function isAllowedSource(raw: string): boolean {
  try {
    const u = new URL(raw);
    const base = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL) : null;
    if (u.protocol !== "https:") return false;
    // O projeto antigo (Lovable) ainda guarda muitos ficheiros antigos dos membros.
    const hosts = [base?.host, "yarjxrbhxaawzdizmvlh.supabase.co"].filter(Boolean);
    if (!hosts.includes(u.host)) return false;
    return u.pathname.startsWith("/storage/v1/object/");
  } catch {
    return false;
  }
}

export type Thumb = { bytes: Uint8Array; type: string };

/**
 * Faz a miniatura. Para vídeo tira um frame (0,5 s). Tenta WebP; se o ffmpeg não o tiver, JPEG.
 * Devolve null se falhar (quem chama redireciona para o original).
 */
export async function makeThumb(sourceUrl: string, width: number): Promise<Thumb | null> {
  const bin = await ffmpegBin();
  const isVideo = VIDEO_RE.test(new URL(sourceUrl).pathname);
  const dir = await mkdtemp(join(tmpdir(), "thumb-"));
  try {
    // Fotos: descarregar primeiro (rápido e fiável). Vídeos: o ffmpeg lê só o que precisa por HTTP;
    // se não conseguir, descarregamos o ficheiro.
    let input = sourceUrl;
    if (!isVideo) {
      const r = await fetch(sourceUrl);
      if (!r.ok) return null;
      input = join(dir, "in");
      await writeFile(input, new Uint8Array(await r.arrayBuffer()));
    }
    const vf = `scale='min(${width},iw)':-2:flags=lanczos`;
    const attempt = async (src: string, fmt: "webp" | "jpg") => {
      const out = join(dir, `out.${fmt}`);
      const args = ["-hide_banner", "-loglevel", "error", "-y"];
      if (isVideo) args.push("-ss", "0.5");
      args.push("-i", src, "-frames:v", "1", "-vf", vf);
      // Fotos podem ter fundo transparente (logotipos): manter a transparência no WebP.
      if (fmt === "webp") args.push("-c:v", "libwebp", "-quality", "85", "-compression_level", "4", ...(isVideo ? [] : ["-pix_fmt", "yuva420p"]));
      else args.push("-q:v", "3");
      args.push(out);
      const res = await run(bin, args, 25_000);
      if (res.code !== 0) return null;
      const bytes = new Uint8Array(await readFile(out));
      return bytes.length > 0 ? { bytes, type: fmt === "webp" ? "image/webp" : "image/jpeg" } : null;
    };
    const both = async (src: string) => (await attempt(src, "webp")) ?? (await attempt(src, "jpg"));
    let thumb = await both(input);
    if (!thumb && isVideo) {
      const r = await fetch(sourceUrl);
      if (!r.ok) return null;
      const local = join(dir, "in.mp4");
      await writeFile(local, new Uint8Array(await r.arrayBuffer()));
      thumb = await both(local);
    }
    return thumb;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
