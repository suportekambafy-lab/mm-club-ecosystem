import { createFileRoute } from "@tanstack/react-router";

/**
 * TESTE TEMPORÁRIO (só em Preview, nunca em produção): vídeo-história 3D "Tiago e o MM Club"
 * pedido pelo victor a 06/12/2026. Gera personagens (OpenAI), cenas (Gemini Omni) e junta tudo
 * com legendas (ffmpeg + transcrição). Os ficheiros ficam no CDN do fal.ai.
 * As cenas são fixas no código: a rota não aceita prompts de fora.
 */

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";

const STYLE =
  "Stylized 3D animated feature-film look: high-end CGI cartoon, expressive big eyes, soft skin shading, warm cinematic lighting, shallow depth of field, rich colours. Vertical 9:16 framing. No on-screen text, no captions, no logos, no watermarks.";

const CHARS: Record<string, string> = {
  tiago:
    "Tiago: a 24-year-old Portuguese young man, slim, light-olive skin, brown eyes, short curly dark-brown hair, clean-shaven, kind face.",
  rui: "Rui: a 26-year-old Portuguese man, stocky, fair skin, short bleached-blond buzz cut, small goatee, smug grin.",
};

const CHAR_SHEET: Record<string, string> = {
  tiago: `${CHARS.tiago} He wears a red delivery jacket and a black cap. Full-body character reference, front view, neutral studio background, ${STYLE}`,
  rui: `${CHARS.rui} He wears a grey hoodie and jeans. Full-body character reference, front view, neutral studio background, ${STYLE}`,
};

type Scene = { seconds: number; cast: ("tiago" | "rui")[]; prompt: string };

const SCENES: Scene[] = [
  {
    seconds: 8,
    cast: ["tiago", "rui"],
    prompt:
      "Shot 1: night, a small messy apartment kitchen. Tiago, exhausted, wearing a red delivery jacket and a thermal delivery backpack, walks in and drops his keys. He picks up an envelope with a red overdue stamp from the table, sighs and says in European Portuguese: \"Outra vez?\". Shot 2: cut to Rui lounging on the sofa in a grey hoodie, phone in hand, who laughs at him and says in European Portuguese: \"Vais ser estafeta para sempre!\". Shot 3: close-up of Tiago, hurt and quiet.",
  },
  {
    seconds: 8,
    cast: ["tiago"],
    prompt:
      "Shot 1: late night, dark bedroom. Over-the-shoulder shot from behind Tiago's head as he lies in bed holding his smartphone naturally in front of his face: the glowing SCREEN faces him and we see on it an exciting ad about selling online with a golden emblem. Shot 2: close-up of Tiago's face lit by the screen light; the phone is seen from behind and its back is a plain black case with nothing displayed on it. His eyes widen and he whispers in European Portuguese: \"Loja online?\". Shot 3: cut to dawn, Tiago sits at a small desk with a laptop showing an online course video lesson, empty coffee cups around, he rolls up his sleeves and says with determination in European Portuguese: \"Vamos a isto.\"",
  },
  {
    seconds: 8,
    cast: ["tiago"],
    prompt:
      "Shot 1: morning, Tiago at his desk with the laptop showing his new online store. His phone buzzes with a payment notification with a big green check mark. He jumps up from the chair and shouts with joy in European Portuguese: \"Vendi!\". Shot 2: more and more payment notifications pop up on the phone screen. Shot 3: Tiago laughs and spins in his chair, his happy face lit by the screen.",
  },
  {
    seconds: 6,
    cast: ["tiago"],
    prompt:
      "Months later, golden hour. A modern white two-storey villa with palm trees and a red sports car parked in front; the camera slowly pushes in. Tiago, now wearing a crisp white t-shirt and a gold watch, walks out of the front door smiling, calm and confident. Uplifting music, no dialogue.",
  },
  {
    seconds: 10,
    cast: ["tiago", "rui"],
    prompt:
      "Shot 1: INSIDE Tiago's modern villa, bright entrance hall seen from inside the house. The doorbell rings. Tiago, in a crisp white t-shirt and gold watch, walks from the living room to the front door and opens it from the inside; the camera stays inside the house behind him. Shot 2: on the doorstep outside stands Rui ALONE, in a brown courier uniform and cap, holding a stack of cardboard boxes; he recognises Tiago, freezes in shock and says in European Portuguese: \"És tu?\". Shot 3: Tiago, still standing inside the doorway, smiles calmly and says in European Portuguese: \"Sou eu.\". He takes the boxes, hands Rui a banknote and says in European Portuguese: \"Fica com o troco.\". Shot 4: close-up of Rui on the doorstep staring speechless. Tiago never goes outside.",
  },
];

const SCRIPT = "Outra vez? Vais ser estafeta para sempre! Loja online? Vamos a isto. Vendi! És tu? Sou eu. Fica com o troco.";

function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} em falta`);
  return v;
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

function assertFal(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "https:" || !/(^|\.)fal\.media$/.test(u.hostname)) throw new Error("URL inesperado");
  return u.toString();
}

async function falUpload(bytes: Uint8Array, contentType: string, fileName: string): Promise<string> {
  const init = await fetch("https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3", {
    method: "POST",
    headers: { Authorization: `Key ${env("FAL_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ content_type: contentType, file_name: fileName }),
  });
  const j = (await init.json().catch(() => null)) as { upload_url?: string; file_url?: string } | null;
  if (!init.ok || !j?.upload_url || !j.file_url) throw new Error(`fal upload initiate ${init.status} ${JSON.stringify(j).slice(0, 200)}`);
  const put = await fetch(j.upload_url, { method: "PUT", headers: { "Content-Type": contentType }, body: bytes as BodyInit });
  if (!put.ok) throw new Error(`fal upload put ${put.status} ${(await put.text()).slice(0, 200)}`);
  return j.file_url;
}

async function download(url: string): Promise<Uint8Array> {
  const r = await fetch(assertFal(url));
  if (!r.ok) throw new Error(`download ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function makeChar(who: string) {
  const prompt = CHAR_SHEET[who];
  if (!prompt) throw new Error("personagem desconhecida");
  const r = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("OPENAI_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-2", prompt, size: "1024x1536", quality: "medium", n: 1 }),
  });
  const j = (await r.json().catch(() => null)) as { data?: { b64_json?: string }[]; error?: { message?: string } } | null;
  const b64 = j?.data?.[0]?.b64_json;
  if (!r.ok || !b64) throw new Error(`imagem ${r.status} ${j?.error?.message ?? ""}`);
  const url = await falUpload(Buffer.from(b64, "base64"), "image/png", `${who}.png`);
  return { url };
}

async function startScene(n: number, refs: Record<string, string>) {
  const scene = SCENES[n - 1];
  if (!scene) throw new Error("cena inválida");
  const images: { type: "image"; mime_type: string; data: string }[] = [];
  const names: string[] = [];
  for (const who of scene.cast) {
    if (!refs[who]) throw new Error(`falta a imagem de ${who}`);
    const bytes = await download(refs[who]);
    images.push({ type: "image", mime_type: "image/png", data: Buffer.from(bytes).toString("base64") });
    names.push(who === "tiago" ? "Tiago" : "Rui");
  }
  const castText = scene.cast.map((w) => CHARS[w]).join(" ");
  const refText = names.length > 1 ? `The attached images are, in order, ${names.join(" and ")}: keep their faces, hair and bodies identical.` : `The attached image is ${names[0]}: keep his face, hair and body identical.`;
  const text = `Generate a ${scene.seconds} second video in 9:16 aspect ratio. ${STYLE} Characters: ${castText} ${refText} ${scene.prompt} Speech must be clear, natural European Portuguese (Portugal accent), lip-synced. Each character keeps the same voice.`;
  const r = await fetch(`${GEMINI}/interactions`, {
    method: "POST",
    headers: { "x-goog-api-key": env("GEMINI_API_KEY"), "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.GEMINI_VIDEO_MODEL?.trim() || "gemini-omni-1.2-flash", background: true, input: [{ type: "text", text }, ...images] }),
  });
  const j = (await r.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null;
  if (!r.ok || !j?.id) throw new Error(`gemini ${r.status} ${j?.error?.message ?? ""}`);
  return { id: j.id };
}

async function interaction(id: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("id inválido");
  const r = await fetch(`${GEMINI}/interactions/${id}`, { headers: { "x-goog-api-key": env("GEMINI_API_KEY") } });
  const it = (await r.json().catch(() => null)) as any;
  if (!r.ok) throw new Error(`gemini ${r.status} ${it?.error?.message ?? ""}`);
  let video: { data: string; mime: string } | null = null;
  const texts: string[] = [];
  for (const step of it?.steps ?? []) {
    if (step?.type !== "model_output") continue;
    for (const c of step.content ?? []) {
      if (c?.type === "video" && c.data) video = { data: c.data, mime: c.mime_type ?? "video/mp4" };
      if (c?.type === "text" && c.text) texts.push(String(c.text).slice(0, 300));
    }
  }
  return { status: it?.status as string, error: it?.error?.message as string | undefined, video, texts };
}

async function ffmpeg(): Promise<string> {
  const mod = (await import("ffmpeg-static")) as unknown as { default?: string } | string;
  const p = typeof mod === "string" ? mod : mod.default;
  if (!p) throw new Error("ffmpeg indisponível");
  return p;
}

async function run(args: string[], timeoutMs = 240_000): Promise<string> {
  const { spawn } = await import("node:child_process");
  const bin = await ffmpeg();
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["-hide_banner", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-6000)));
    const t = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", (code) => {
      clearTimeout(t);
      code === 0 ? resolve(err) : reject(new Error(`ffmpeg ${code}: ${err.slice(-1500)}`));
    });
  });
}

function chunkWords(words: { word: string; start: number; end: number }[]) {
  const out: { text: string; start: number; end: number }[] = [];
  let cur: typeof words = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({ text: cur.map((w) => w.word).join(" "), start: cur[0].start, end: cur[cur.length - 1].end });
    cur = [];
  };
  for (const w of words) {
    const clean = w.word.replace(/[^\p{L}\p{N}?!'-]/gu, "").toUpperCase();
    if (!clean) continue;
    if (cur.length && w.start - cur[cur.length - 1].end > 0.5) flush();
    cur.push({ ...w, word: clean });
    const len = cur.map((x) => x.word).join(" ").length;
    if (cur.length >= 2 || len > 12 || /[?!.]$/.test(w.word.trim())) flush();
  }
  flush();
  // segura cada legenda até à seguinte (máx. +0,4 s)
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1]?.start ?? out[i].end + 0.4;
    out[i].end = Math.min(next, out[i].end + 0.4);
  }
  return out;
}

async function assemble(clipUrls: string[]) {
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { FONT_B64 } = await import("@/lib/story-test/font.server");
  const dir = await mkdtemp(join(tmpdir(), "story-"));
  try {
    const font = join(dir, "font.ttf");
    await writeFile(font, Buffer.from(FONT_B64, "base64"));
    // 1) normalizar cada cena (720x1280, 30 fps, AAC estéreo; áudio silencioso se faltar)
    const parts: string[] = [];
    for (let i = 0; i < clipUrls.length; i++) {
      const src = join(dir, `c${i}.mp4`);
      await writeFile(src, await download(clipUrls[i]));
      const out = join(dir, `n${i}.mp4`);
      await run([
        "-i", src, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
        "-filter_complex", "[0:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=30,format=yuv420p[v];[0:a][1:a]amix=inputs=2:duration=first[a]",
        "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-shortest", out,
      ]).catch(async () => {
        // sem faixa de áudio
        await run([
          "-i", src, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
          "-vf", "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=30,format=yuv420p",
          "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-shortest", out,
        ]);
      });
      parts.push(out);
    }
    // 2) cartão final
    const end = join(dir, "end.mp4");
    const f = font.replace(/:/g, "\\:");
    await run([
      "-f", "lavfi", "-i", "color=c=black:s=720x1280:d=3.6:r=30", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
      "-vf",
      `drawtext=fontfile=${f}:text='COMENTA':fontsize=70:fontcolor=white:x=(w-text_w)/2:y=h*0.36:alpha='min(1,t/0.5)',` +
        `drawtext=fontfile=${f}:text='EU QUERO':fontsize=118:fontcolor=0xE8C36A:borderw=10:bordercolor=0xE8C36A@0.18:x=(w-text_w)/2:y=h*0.36+95:alpha='min(1,max(0,(t-0.3)/0.5))',` +
        `drawtext=fontfile=${f}:text='e recebe o link para falar':fontsize=36:fontcolor=white@0.9:x=(w-text_w)/2:y=h*0.36+260:alpha='min(1,max(0,(t-0.8)/0.5))',` +
        `drawtext=fontfile=${f}:text='com a equipa do MM Club':fontsize=36:fontcolor=white@0.9:x=(w-text_w)/2:y=h*0.36+310:alpha='min(1,max(0,(t-0.8)/0.5))',format=yuv420p`,
      "-map", "0:v", "-map", "1:a", "-t", "3.6", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-ar", "44100", "-ac", "2", end,
    ]);
    parts.push(end);
    const list = join(dir, "list.txt");
    await writeFile(list, parts.map((p) => `file '${p}'`).join("\n"));
    const joined = join(dir, "joined.mp4");
    await run(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);
    // 3) transcrição por cena (tempos por palavra), com o desfasamento de cada cena
    const allWords: { word: string; start: number; end: number }[] = [];
    const texts: string[] = [];
    let offset = 0;
    for (let i = 0; i < parts.length - 1; i++) {
      const probe = await run(["-i", parts[i], "-f", "null", "-"]).catch((e) => String(e));
      const m = /time=(\d+):(\d+):([\d.]+)/g;
      let dur = 0;
      for (const mm of probe.matchAll(m)) dur = Number(mm[1]) * 3600 + Number(mm[2]) * 60 + Number(mm[3]);
      const audio = join(dir, `a${i}.mp3`);
      await run(["-i", parts[i], "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audio]);
      const form = new FormData();
      form.append("file", new Blob([await readFile(audio)], { type: "audio/mpeg" }), "a.mp3");
      form.append("model", "whisper-1");
      form.append("language", "pt");
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      const tr = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${env("OPENAI_API_KEY")}` }, body: form });
      const tj = (await tr.json().catch(() => null)) as { words?: { word: string; start: number; end: number }[]; text?: string; error?: { message?: string } } | null;
      if (!tr.ok) throw new Error(`transcrição ${tr.status} ${tj?.error?.message ?? ""}`);
      texts.push(`[${i + 1} @${offset.toFixed(1)}s] ${tj?.text ?? ""}`);
      for (const w of tj?.words ?? []) if (w.end <= dur + 0.05) allWords.push({ word: w.word, start: w.start + offset, end: w.end + offset });
      offset += dur;
    }
    const tj = { text: texts.join(" | ") };
    console.log(`[story-test] TRANSCRIPT ${tj.text}`);
    // correções do que a transcrição ouviu mal (as falas são as do guião)
    const fixed: typeof allWords = [];
    for (const w of allWords) {
      const k = w.word.trim().toLowerCase().replace(/[^\p{L}]/gu, "");
      const prev = fixed[fixed.length - 1];
      if (k === "feita" && prev && prev.word.trim().toLowerCase() === "esta") {
        prev.word = " estafeta";
        prev.end = w.end;
        continue;
      }
      if (k === "vindi") w.word = w.word.replace(/vindi/i, "Vendi");
      if (k === "vai" && w.start < 8) w.word = w.word.replace(/vai/i, "Vais");
      fixed.push({ ...w });
    }
    const chunks = chunkWords(fixed);
    // 4) legendas grandes, brancas e com brilho, ao centro
    const filters: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const tf = join(dir, `t${i}.txt`).replace(/:/g, "\\:");
      await writeFile(join(dir, `t${i}.txt`), c.text);
      const en = `enable='between(t,${c.start.toFixed(2)},${c.end.toFixed(2)})'`;
      filters.push(`drawtext=fontfile=${f}:textfile=${tf}:fontsize=62:fontcolor=white@0.35:borderw=16:bordercolor=white@0.12:x=(w-text_w)/2:y=h*0.55:${en}`);
      filters.push(`drawtext=fontfile=${f}:textfile=${tf}:fontsize=62:fontcolor=white:borderw=3:bordercolor=black@0.35:shadowx=0:shadowy=3:shadowcolor=black@0.45:x=(w-text_w)/2:y=h*0.55:${en}`);
    }
    const final = join(dir, "final.mp4");
    await run(["-i", joined, "-vf", filters.length ? filters.join(",") : "null", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "copy", "-movflags", "+faststart", final]);
    const url = await falUpload(await readFile(final), "video/mp4", "mmclub-historia-teste.mp4");
    const noSubs = await falUpload(await readFile(joined), "video/mp4", "mmclub-historia-sem-legendas.mp4");
    // fotogramas para revisão (1 a cada 2 s, em grelha)
    const grid = join(dir, "grid.jpg");
    await run(["-i", final, "-vf", "fps=1/2,scale=180:-1,tile=6x4", "-frames:v", "1", grid]);
    const gridUrl = await falUpload(await readFile(grid), "image/jpeg", "grelha.jpg");
    return { url, noSubs, gridUrl, transcript: tj?.text, chunks };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export const Route = createFileRoute("/api/public/story-test")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (process.env.VERCEL_ENV === "production") return new Response("Not found", { status: 404 });
        const q = new URL(request.url).searchParams;
        const op = q.get("op");
        try {
          if (op === "char") return json(200, await makeChar(q.get("who") ?? ""));
          if (op === "scene") return json(200, await startScene(Number(q.get("n")), { tiago: q.get("tiago") ?? "", rui: q.get("rui") ?? "" }));
          if (op === "status") {
            const it = await interaction(q.get("id") ?? "");
            return json(200, { status: it.status, error: it.error, hasVideo: !!it.video, texts: it.texts });
          }
          if (op === "save") {
            const it = await interaction(q.get("id") ?? "");
            if (!it.video) return json(409, { status: it.status, error: it.error ?? "sem vídeo" });
            return json(200, { url: await falUpload(Buffer.from(it.video.data, "base64"), it.video.mime, `cena-${q.get("n") ?? "x"}.mp4`) });
          }
          if (op === "assemble") {
            const job = assemble((q.get("clips") ?? "").split(",").filter(Boolean))
              .then((r) => console.log(`[story-test] RESULT ${JSON.stringify({ url: r.url, noSubs: r.noSubs, gridUrl: r.gridUrl, transcript: r.transcript })}`))
              .catch((e) => console.log(`[story-test] FAILED ${(e as Error).message}`));
            const ctx = (globalThis as any)[Symbol.for("@vercel/request-context")]?.get?.();
            if (ctx?.waitUntil) {
              ctx.waitUntil(job);
              return json(202, { started: true });
            }
            await job;
            return json(200, { done: true });
          }
          return json(400, { error: "op?" });
        } catch (e) {
          return json(500, { error: (e as Error).message });
        }
      },
    },
  },
});
