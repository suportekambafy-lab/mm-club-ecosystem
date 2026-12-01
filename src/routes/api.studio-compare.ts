// TEMPORÁRIO — comparação antes/depois das instruções do MM Studio.
// Só funciona em links de teste (nunca em produção) e com o token STUDIO_COMPARE_TOKEN.
import { createFileRoute } from "@tanstack/react-router";

const CASES = {
  woman: {
    format: "ig_story",
    size: "1024x1536",
    style: "lifestyle",
    scene: "lifestyle",
    people: "woman",
  },
  product: {
    format: "ig_feed",
    size: "1024x1024",
    style: "luxo",
    scene: "editorial",
    people: "hands",
  },
} as const;

const PRODUCT = { name: "Sérum facial MM Glow", category: "cosmética" };
const PERSON =
  "a woman around 30 years old, olive / tan skin, wavy brown hair, slim build, wearing a casual everyday outfit";

function denied(request: Request): Response | null {
  const token = process.env.STUDIO_COMPARE_TOKEN;
  if (process.env.VERCEL_ENV === "production" || !token)
    return new Response("not found", { status: 404 });
  if (request.headers.get("x-compare-token") !== token)
    return new Response("not found", { status: 404 });
  return null;
}

async function prompts(
  kind: string,
  which: "old" | "new",
): Promise<{ prompt: string; size: string }> {
  const mod =
    which === "old"
      ? await import("@/lib/studio-prompt-old.compare")
      : await import("@/lib/studio-prompt");
  const { consistencyBlock } = await import("@/lib/studio-consistency");
  if (kind === "avatar") {
    const prompt =
      which === "old"
        ? `Photorealistic studio portrait of one fictional brand ambassador: ${PERSON}. Waist-up, facing the camera, relaxed natural smile, soft key light, clean warm neutral backdrop, sharp detail on face and hair, real skin texture, 85mm lens look. No text, no logos, no product. Slight three-quarter angle.`
        : `A real, unretouched photo of one ordinary fictional person (not a model): ${PERSON}. Waist-up, looking at the camera, taken with a good smartphone by a friend at home or in a café, soft daylight from a window, slightly lived-in background that is still recognisable. Real skin with visible pores, fine lines and small imperfections, a slightly asymmetric face, natural eyebrows, a few loose or flyaway hairs, natural teeth, true-to-life colours with neutral white balance. No beauty retouching, no plastic or airbrushed skin, no glossy CGI look, no studio backdrop, no perfect symmetry. No text, no logos, no product. Slight three-quarter angle, calm half smile.`;
    return { prompt, size: "1024x1536" };
  }
  if (kind === "video") {
    const prompt = mod.buildVideoPrompt({
      style: "ugc",
      format: "reels",
      duration: 8,
      objective: "high-conversion product ad",
      people: "woman",
      hook: "none",
      brand: null,
      product: PRODUCT,
      hardRequirements: [
        "No narration — ambient/diegetic sound only, no spoken words.",
        "No captions, no subtitles and no on-screen text of any kind (captions are added afterwards in post-production).",
      ],
      consistency: consistencyBlock(null),
    });
    return { prompt: `${prompt}. Total length about 8s.`, size: "720x1280" };
  }
  const c = CASES[kind as keyof typeof CASES];
  if (!c) throw new Error("caso desconhecido");
  let prompt = mod.buildImagePrompt({
    style: c.style,
    format: c.format,
    scene: c.scene,
    people: c.people,
    hook: "none",
    brand: null,
    product: PRODUCT,
    consistency: consistencyBlock(null),
  });
  if (which === "new") {
    const { IMAGE_VARIATIONS } = await import("@/lib/studio-prompt");
    prompt = `${prompt} ${IMAGE_VARIATIONS[0]}`;
  }
  return { prompt, size: c.size };
}

export const Route = createFileRoute("/api/studio-compare")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const no = denied(request);
        if (no) return no;
        const body = (await request.json().catch(() => ({}))) as {
          kind?: string;
          which?: "old" | "new";
          job?: string;
        };
        const kind = String(body.kind ?? "");
        const which = body.which === "old" ? "old" : "new";

        if (kind === "video-poll" && body.job) {
          const { pollVideoJob, downloadVideoBytes } = await import("@/lib/studio-video.server");
          const st = await pollVideoJob(body.job);
          if (st.status !== "completed") return Response.json(st);
          const { bytes, mime } = await downloadVideoBytes(body.job);
          return new Response(bytes as unknown as BodyInit, { headers: { "content-type": mime } });
        }

        const { prompt, size } = await prompts(kind, which);
        if (kind === "video") {
          const { startVideoJob } = await import("@/lib/studio-video.server");
          const id = await startVideoJob({ prompt, aspect: "9:16", seconds: 8 });
          return Response.json({ job: id, prompt });
        }
        const key = process.env.LOVABLE_API_KEY ?? "x";
        const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "openai/gpt-image-2",
            prompt,
            size,
            quality: "high",
            n: 1,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          data?: { b64_json?: string }[];
          error?: unknown;
        } | null;
        const b64 = json?.data?.[0]?.b64_json;
        if (!res.ok || !b64)
          return Response.json({ error: json?.error ?? res.status, prompt }, { status: 502 });
        return Response.json({ b64, prompt });
      },
    },
  },
});
