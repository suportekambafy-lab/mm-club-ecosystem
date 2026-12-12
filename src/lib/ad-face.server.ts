// Onde estão os rostos nos planos do anúncio: para a faixa e o selo nunca taparem a cara.
// Tira 3 fotogramas de cada clipe com o ffmpeg e pergunta a um modelo de visão (via gateway → OpenAI)
// a caixa do rosto. Se falhar, devolve null e a montagem usa a colocação segura (faixa em baixo).
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Box } from "./ad-montage.server";

const MODEL = "google/gemini-3.1-flash-lite";
const TIMES = [0.5, 3, 6];

async function ffmpegBin(): Promise<string> {
  const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
  const p = typeof mod === "string" ? mod : mod.default ?? null;
  if (!p) throw new Error("ffmpeg indisponível");
  return p;
}

function run(bin: string, args: string[]): Promise<void> {
  return new Promise((ok, bad) => {
    const p = spawn(bin, args);
    p.on("error", bad);
    p.on("close", (c) => (c === 0 ? ok() : bad(new Error(`ffmpeg ${c}`))));
  });
}

function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export function parseFaces(raw: string): Box[] {
  const txt = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const j = JSON.parse(txt) as { frames?: Array<{ face?: unknown; faces?: unknown }> };
  const out: Box[] = [];
  for (const f of j.frames ?? []) {
    const list = Array.isArray(f.faces) ? f.faces : f.face ? [f.face] : [];
    for (const b of list) {
      const o = b as Record<string, unknown>;
      const n = (k: string) => Math.min(1, Math.max(0, Number(o[k])));
      const box = { x1: n("x1"), y1: n("y1"), x2: n("x2"), y2: n("y2") };
      if ([box.x1, box.y1, box.x2, box.y2].every(Number.isFinite) && box.x2 > box.x1 && box.y2 > box.y1) out.push(box);
    }
  }
  return out;
}

/** Caixas dos rostos (frações 0–1 do quadro do clipe) em todos os clipes; [] = sem rostos; null = não se sabe. */
export async function detectFaces(clips: Uint8Array[]): Promise<Box[] | null> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key || !clips.length) return null;
  const dir = await mkdtemp(join(tmpdir(), "adface-"));
  try {
    const bin = await ffmpegBin();
    const frames: string[] = [];
    for (const [i, c] of clips.entries()) {
      const src = join(dir, `c${i}.mp4`);
      await writeFile(src, c);
      for (const [k, t] of TIMES.entries()) {
        const out = join(dir, `f${i}-${k}.jpg`);
        await run(bin, ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(t), "-i", src, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", out]).catch(() => undefined);
        try {
          frames.push(b64(await readFile(out)));
        } catch {
          /* clipe mais curto do que t */
        }
      }
    }
    if (!frames.length) return null;
    const question =
      `You get ${frames.length} video frames. For each frame, in order, return the bounding box of every visible human face ` +
      `(forehead to chin, ear to ear; include partially visible faces cut by the frame edge). Coordinates are fractions 0-1 of the frame width (x) and height (y). ` +
      `Return JSON only: {"frames":[{"faces":[{"x1":0.4,"y1":0.02,"x2":0.6,"y2":0.15}]}, {"faces":[]}, ...]}. A frame with no face has "faces":[]. Hands and bodies are not faces.`;
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(40_000),
      headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: question }, ...frames.map((f) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${f}` } }))],
          },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = json.choices?.[0]?.message?.content ?? "";
    return raw ? parseFaces(raw) : null;
  } catch (e) {
    console.warn("[ad-face] falhou:", e instanceof Error ? e.message : e);
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
