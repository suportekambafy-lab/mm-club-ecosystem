import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AD_MUSIC_FOLDER, AD_MUSIC_LICENSE, AD_MUSIC_SPECS, type AdMusicTrack } from "./ad-music";

const BUCKET = "studio-media";
const MANIFEST = `${AD_MUSIC_FOLDER}/library.json`;
const MUSIC_ADMINS = ["victormuabi20@gmail.com"];
const TRACK_SECONDS = 32;

export type AdMusicItem = Omit<AdMusicTrack, "path"> & { url: string };

function isMusicAdmin(claims: unknown) {
  const email = String((claims as { email?: unknown } | null)?.email ?? "").trim().toLowerCase();
  return MUSIC_ADMINS.includes(email);
}

/** Lê a lista de faixas guardada (servidor). */
export async function readAdMusicManifest(): Promise<AdMusicTrack[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.storage.from(BUCKET).download(MANIFEST);
  if (!data) return [];
  try {
    const j = JSON.parse(await data.text()) as { tracks?: AdMusicTrack[] };
    return Array.isArray(j.tracks) ? j.tracks : [];
  } catch {
    return [];
  }
}

/** Bytes de uma faixa da biblioteca (para a montagem). */
export async function loadAdMusic(id: string): Promise<{ track: AdMusicTrack; bytes: Uint8Array } | null> {
  const track = (await readAdMusicManifest()).find((t) => t.id === id);
  if (!track) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.storage.from(BUCKET).download(track.path);
  if (!data) return null;
  return { track, bytes: new Uint8Array(await data.arrayBuffer()) };
}

export const listAdMusic = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ tracks: AdMusicItem[]; canBuild: boolean; missing: number }> => {
    const tracks = await readAdMusicManifest();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ttl = 60 * 60 * 24 * 7;
    const items: AdMusicItem[] = [];
    for (const t of tracks) {
      const s = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(t.path, ttl);
      if (s.data?.signedUrl) {
        const { path: _p, ...rest } = t;
        items.push({ ...rest, url: s.data.signedUrl });
      }
    }
    const missing = AD_MUSIC_SPECS.filter((s) => !tracks.some((t) => t.id === s.id)).length;
    return { tracks: items, canBuild: isMusicAdmin(context.claims), missing };
  });

/**
 * Cria as faixas que faltam (Stable Audio 2.5 no fal.ai, ~0,20 $ cada), mede o BPM e a 1.ª batida
 * de cada uma e guarda tudo em studio-media/_ad-music/v1. Só para o victor.
 */
export const buildAdMusicLibrary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ only: z.array(z.string().max(40)).max(20).optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    if (!isMusicAdmin(context.claims)) throw new Error("Só a equipa pode criar músicas.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { falSubmit, falStatus, falResult, falDownload } = await import("./fal.server");
    const { detectBeats } = await import("./beat-detect.server");
    const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { spawn } = await import("node:child_process");
    const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
    const ffmpeg = typeof mod === "string" ? mod : mod.default;
    if (!ffmpeg) throw new Error("ffmpeg indisponível");

    const existing = await readAdMusicManifest();
    const todo = AD_MUSIC_SPECS.filter((s) => (data.only ? data.only.includes(s.id) : !existing.some((t) => t.id === s.id)));
    if (!todo.length) return { created: 0, total: existing.length, errors: [] as string[] };

    const jobs = await Promise.all(
      todo.map(async (spec) => ({
        spec,
        job: await falSubmit("fal-ai/stable-audio-25/text-to-audio", { prompt: spec.prompt, seconds_total: TRACK_SECONDS, guidance_scale: 7 }),
      })),
    );
    const dir = await mkdtemp(join(tmpdir(), "admusic-"));
    const created: AdMusicTrack[] = [];
    const errors: string[] = [];
    try {
      const deadline = Date.now() + 200_000;
      await Promise.all(
        jobs.map(async ({ spec, job }) => {
          try {
            for (;;) {
              const st = await falStatus(job);
              if (st.state === "completed") break;
              if (st.state === "failed") throw new Error(st.error ?? "falhou");
              if (Date.now() > deadline) throw new Error("demorou demasiado");
              await new Promise((r) => setTimeout(r, 2000));
            }
            const res = await falResult<{ audio?: { url?: string } }>(job);
            if (!res.audio?.url) throw new Error("sem áudio");
            const raw = join(dir, `${spec.id}.src`);
            const mp3 = join(dir, `${spec.id}.mp3`);
            await writeFile(raw, await falDownload(res.audio.url));
            await new Promise<void>((ok, bad) => {
              const p = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", mp3]);
              p.on("error", bad);
              p.on("close", (c) => (c === 0 ? ok() : bad(new Error(`ffmpeg ${c}`))));
            });
            const beats = await detectBeats(mp3, TRACK_SECONDS);
            const path = `${AD_MUSIC_FOLDER}/${spec.id}-${Date.now()}.mp3`;
            const up = await supabaseAdmin.storage.from(BUCKET).upload(path, await readFile(mp3), { contentType: "audio/mpeg", upsert: true });
            if (up.error) throw new Error(up.error.message);
            created.push({
              id: spec.id,
              title: spec.title,
              mood: spec.mood,
              bpm: beats.bpm,
              beat: beats.beat,
              firstBeat: beats.firstBeat,
              path,
              seconds: TRACK_SECONDS,
              license: AD_MUSIC_LICENSE,
              createdAt: new Date().toISOString(),
            });
          } catch (e) {
            errors.push(`${spec.title}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }),
      );
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
    // Junta ao que já existe (relê para não perder faixas criadas noutra chamada ao mesmo tempo).
    const latest = await readAdMusicManifest();
    const byId = new Map(latest.map((t) => [t.id, t]));
    for (const t of created) byId.set(t.id, t);
    const order = AD_MUSIC_SPECS.map((s) => s.id);
    const tracks = [...byId.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    await supabaseAdmin.storage
      .from(BUCKET)
      .upload(MANIFEST, new TextEncoder().encode(JSON.stringify({ tracks }, null, 2)), { contentType: "application/json", upsert: true });
    return { created: created.length, total: tracks.length, errors };
  });
