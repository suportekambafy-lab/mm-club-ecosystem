import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SWAP_VOICES } from "./studio-config";

const BUCKET = "studio-media";
const FOLDER = "_voice-previews/v1";
const SAMPLE = "Olá! Este é o meu produto preferido. Experimenta e vais ver a diferença logo no primeiro dia.";

/**
 * Amostra em português de uma voz da ElevenLabs. Gera-se uma vez (fal.ai, ~1 cêntimo)
 * e fica guardada para todos os membros.
 */
export const getVoicePreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().max(40) }).parse(v))
  .handler(async ({ data }): Promise<{ url: string }> => {
    const opt = SWAP_VOICES.find((v) => v.id === data.id && v.voice);
    if (!opt?.voice) throw new Error("Voz desconhecida.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${FOLDER}/${opt.voice}.mp3`;
    const ttl = 60 * 60 * 24 * 365 * 5;

    const existing = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(path, ttl);
    if (!existing.error && existing.data?.signedUrl) {
      const head = await fetch(existing.data.signedUrl, { method: "HEAD" }).catch(() => null);
      if (head?.ok) return { url: existing.data.signedUrl };
    }

    const { falSubmit, falStatus, falResult, falDownload } = await import("./fal.server");
    const job = await falSubmit("fal-ai/elevenlabs/tts/eleven-v3", { text: SAMPLE, voice: opt.voice, language_code: "pt" });
    const deadline = Date.now() + 45_000;
    for (;;) {
      const st = await falStatus(job);
      if (st.state === "completed") break;
      if (st.state === "failed") throw new Error("Não consegui criar a amostra desta voz.");
      if (Date.now() > deadline) throw new Error("A amostra está a demorar. Tenta outra vez daqui a pouco.");
      await new Promise((r) => setTimeout(r, 1500));
    }
    const res = await falResult<{ audio?: { url?: string } }>(job);
    if (!res.audio?.url) throw new Error("Não consegui criar a amostra desta voz.");
    const bytes = await falDownload(res.audio.url);
    await supabaseAdmin.storage.from(BUCKET).upload(path, bytes, { contentType: "audio/mpeg", upsert: true });
    const signed = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(path, ttl);
    if (signed.error || !signed.data) return { url: res.audio.url };
    return { url: signed.data.signedUrl };
  });
