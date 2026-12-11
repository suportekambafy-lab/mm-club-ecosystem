// "Anúncio que vende" do MM Studio (teste do victor, 11/12/2026).
// O membro dá uma foto por cor (mesma pessoa e cenário). Para cada cor o Gemini gera o MESMO
// plano de 8 s com a mesma coreografia; mais um grande plano da textura. Depois a montagem
// (ad-montage.server.ts) corta entre as cores no mesmo gesto e põe o texto da oferta e o fecho.
// Por agora só a conta do victor o pode usar, e não gasta créditos do membro.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BUCKET = "studio-media";
const AD_UNLOCKED_EMAILS = ["victormuabi20@gmail.com"];
const COLOR_SECONDS = 8;
const DETAIL_SECONDS = 4;

function assertAdUnlocked(claims: unknown) {
  const email = String((claims as { email?: unknown } | null)?.email ?? "").trim().toLowerCase();
  if (!email || !AD_UNLOCKED_EMAILS.includes(email)) throw new Error("Esta ferramenta ainda não está disponível.");
}

/** Mesma coreografia para todas as cores: é isto que permite cortar entre elas no mesmo gesto. */
export const AD_CHOREOGRAPHY_PROMPT =
  "Vertical fashion ad clip filmed on an iPhone held on a gimbal at chest height, natural daylight, real skin and real fabric texture. " +
  "Use the attached photo as the first frame: same person, same outfit and colour, same place. ONE continuous take, the camera stays locked in the same position the whole time, no cuts, no zoom. " +
  "Choreography with exact timing: 0-2s the person walks two slow relaxed steps straight toward the camera and stops. 2-4s folds the arms across the chest and looks briefly at the camera with a subtle smile. " +
  "4-6s unfolds the arms and puts the right hand in the trouser pocket, shifting the weight to one leg. 6-8s does a slow quarter turn to the left to show the side of the garment, then holds still. " +
  "PHYSICAL REALISM: slow, simple, physically correct movements; hands and fingers never pass through clothing or the body; the garment keeps exactly the same colour, shape and state in every frame (nobody zips, unzips, buttons or ties anything). " +
  "No text, no captions, no logos, no speech; only soft ambient room sound.";

export const AD_DETAIL_PROMPT =
  "Vertical macro close-up filmed on an iPhone, natural daylight. A hand slowly runs its fingers over the fabric of the garment from the attached photo, then gently lifts the hem a little to show the texture. " +
  "Very close framing on the fabric, shallow depth of field, real fibres visible. Slow, physically correct touch: fingers rest on the fabric and never pass through it. No face, no text, no logos, no speech.";

/** Foto de modelo para a primeira cor: pessoa do pescoço para baixo, aspeto de telemóvel. */
function modelShotPrompt(colorName: string) {
  return (
    "Vertical fashion ad photo shot on an iPhone in a bright minimal studio with soft natural daylight and a plain light-grey wall. " +
    "A young adult model photographed from the neck down (the frame starts just under the chin; no face), standing relaxed, facing the camera, arms down, " +
    `wearing EXACTLY the garment from the reference photo in the colour "${colorName}": same colour, cut, fabric, collar, buttons, logo and every detail. ` +
    "Plain neutral trousers. The garment fills most of the frame, upper body to mid-thigh, centred. Real skin, real fabric texture, no text, no logos added, no props."
  );
}

/** Fotos das outras cores: a mesma pessoa, pose e cenário da primeira foto; só muda a peça. */
function nextColorPrompt(colorName: string) {
  return (
    "Two reference photos. Recreate the FIRST photo exactly (same model from the neck down, same pose, same framing, same studio, same light, same trousers), " +
    `changing only the garment to EXACTLY the garment of the SECOND photo in the colour "${colorName}": same colour, cut, fabric and details. ` +
    "Vertical iPhone look, real fabric texture, no text, no face."
  );
}

type AdJob = { kind: "color" | "detail"; index: number; id: string; status: "pending" | "completed" | "failed"; error?: string };

type AdMeta = {
  ad_creative: true;
  status: "pending" | "ready" | "failed";
  jobs: AdJob[];
  photo_paths: string[];
  /** Foto original da loja (para o painel de preço), quando veio de um link. */
  product_photo_path?: string;
  color_names?: string[];
  options: AdOptions;
  feed_url?: string;
  vertical_path?: string;
  feed_path?: string;
  error?: string;
};

const optionsSchema = z.object({
  style: z.enum(["price_panel", "banner_badge", "lookbook"]),
  brandName: z.string().trim().min(1).max(40),
  productName: z.string().trim().max(60).optional(),
  oldPrice: z.string().trim().max(14).optional(),
  newPrice: z.string().trim().max(14).optional(),
  priceTag: z.string().trim().max(24).optional(),
  offerTitle: z.string().trim().max(30).optional(),
  offerLine: z.string().trim().max(36).optional(),
  offerSmall: z.string().trim().max(30).optional(),
  cta: z.string().trim().max(24).optional(),
  endTheme: z.enum(["light", "dark"]).optional(),
});
type AdOptions = z.infer<typeof optionsSchema>;

type StorageDb = {
  storage: {
    from: (b: string) => {
      download: (p: string) => Promise<{ data: Blob | null; error: { message: string } | null }>;
      upload: (p: string, buf: Uint8Array, o: { contentType: string; upsert: boolean }) => Promise<{ error: { message: string } | null }>;
      createSignedUrl: (p: string, s: number) => Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
    };
  };
};

async function downloadOwn(db: StorageDb, path: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error("Não consegui abrir uma das fotos.");
  return { bytes: new Uint8Array(await data.arrayBuffer()), mime: data.type || "image/jpeg" };
}

async function uploadOwn(db: StorageDb, path: string, bytes: Uint8Array): Promise<string> {
  const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "video/mp4", upsert: false });
  if (up.error) throw new Error(up.error.message);
  const signed = await db.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
  return signed.data.signedUrl;
}

function extOf(mime: string) {
  return mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
}

async function uploadImage(db: StorageDb, path: string, img: { bytes: Uint8Array; mime: string }) {
  const up = await db.storage.from(BUCKET).upload(path, img.bytes, { contentType: img.mime, upsert: false });
  if (up.error) throw new Error(up.error.message);
}

/** Descarrega uma foto pública da loja (só http(s) públicos, até 10 MB, JPEG/PNG/WebP). */
async function downloadShopImage(url: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const { normalizeProductUrl } = await import("./product-lab-mine.server");
  const { get } = await import("./product-scrape.server");
  const safe = normalizeProductUrl(url);
  if (!safe) throw new Error("Foto da loja inválida.");
  const res = await get(safe, "image/jpeg,image/png,image/webp;q=0.9,image/*;q=0.5", 15_000);
  const mime = res?.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (!res || !/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error("Não consegui abrir uma das fotos da loja.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < 4_000 || bytes.byteLength > 10_000_000) throw new Error("Uma das fotos da loja é demasiado pequena ou grande.");
  return { bytes, mime };
}

/** Lê o link do produto: nome, preços e uma foto por cor (não guarda nada). */
export const readAdLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ url: z.string().min(4).max(2000) }).parse(v))
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { normalizeProductUrl } = await import("./product-lab-mine.server");
    const clean = normalizeProductUrl(data.url);
    if (!clean) throw new Error("Este link não parece válido. Copia o endereço completo da página do produto.");
    const { readAdProductLink } = await import("./ad-product-link.server");
    return readAdProductLink(new URL(clean));
  });

export const startAdCreative = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        /** Caminhos no bucket studio-media (pasta do próprio membro), um por cor, 2 a 4. */
        photoPaths: z.array(z.string().min(3).max(300)).min(2).max(4).optional(),
        /** Ou fotos de uma loja (link do produto), uma por cor, com o nome da cor. */
        linkColors: z.array(z.object({ name: z.string().trim().min(1).max(40), image: z.string().url().max(2000) })).min(2).max(4).optional(),
        /** Criar fotos com a mesma pessoa e cenário a partir das fotos da loja (recomendado). */
        modelShots: z.boolean().optional(),
        options: optionsSchema,
      })
      .refine((d) => Boolean(d.photoPaths) !== Boolean(d.linkColors), "Junta fotos ou um link.")
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const db = supabase as unknown as StorageDb;
    let photoPaths = data.photoPaths ?? [];
    let productPhotoPath: string | undefined;
    let photos: { bytes: Uint8Array; mime: string }[];
    if (data.linkColors) {
      const shop = await Promise.all(data.linkColors.map((c) => downloadShopImage(c.image)));
      const stamp = Date.now();
      productPhotoPath = `${userId}/ad-photos/${stamp}-loja.${extOf(shop[0].mime)}`;
      await uploadImage(db, productPhotoPath, shop[0]);
      if (data.modelShots === false) {
        photos = shop;
      } else {
        const { callImageModel } = await import("./studio.functions");
        const toImg = (b64: string) => ({ bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), mime: "image/png" });
        const first = toImg(await callImageModel(modelShotPrompt(data.linkColors[0].name), "1024x1536", [shop[0]]));
        const rest = await Promise.all(
          data.linkColors.slice(1).map(async (c, i) => toImg(await callImageModel(nextColorPrompt(c.name), "1024x1536", [first, shop[i + 1]]))),
        );
        photos = [first, ...rest];
      }
      photoPaths = [];
      for (const [i, p] of photos.entries()) {
        const path = `${userId}/ad-photos/${stamp}-cor${i + 1}.${extOf(p.mime)}`;
        await uploadImage(db, path, p);
        photoPaths.push(path);
      }
    } else {
      for (const p of photoPaths) {
        if (!p.startsWith(`${userId}/`) || p.includes("..")) throw new Error("Foto inválida.");
      }
      photos = await Promise.all(photoPaths.map((p) => downloadOwn(db, p)));
    }
    const { startVideoJob } = await import("./studio-video.server");

    const jobs: AdJob[] = [];
    const colorIds = await Promise.all(
      photos.map((ref) => startVideoJob({ prompt: AD_CHOREOGRAPHY_PROMPT, aspect: "9:16", seconds: COLOR_SECONDS, ref })),
    );
    colorIds.forEach((id, index) => jobs.push({ kind: "color", index, id, status: "pending" }));
    const detailId = await startVideoJob({ prompt: AD_DETAIL_PROMPT, aspect: "9:16", seconds: DETAIL_SECONDS, ref: photos[0] });
    jobs.push({ kind: "detail", index: 0, id: detailId, status: "pending" });

    const meta: AdMeta = {
      ad_creative: true,
      status: "pending",
      jobs,
      photo_paths: photoPaths,
      product_photo_path: productPhotoPath,
      color_names: data.linkColors?.map((c) => c.name),
      options: data.options,
    };
    const { data: asset, error } = await supabase
      .from("mm_studio_assets")
      .insert({
        user_id: userId,
        kind: "video",
        url: `pending://${colorIds[0]}`,
        format: "ad_creative",
        style: data.options.style,
        product_id: null,
        credits_used: 0,
        metadata: meta as never,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { assetId: asset.id as string };
  });

export const pollAdCreative = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ assetId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("mm_studio_assets")
      .select("id, url, metadata")
      .eq("id", data.assetId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Anúncio não encontrado.");
    const meta = row.metadata as unknown as AdMeta;
    const save = async (patch: Partial<AdMeta>, url?: string) => {
      Object.assign(meta, patch);
      await supabase
        .from("mm_studio_assets")
        .update({ metadata: meta as never, ...(url ? { url } : {}) })
        .eq("id", row.id);
    };
    const summary = () => ({
      status: meta.status,
      done: meta.jobs.filter((j) => j.status === "completed").length,
      total: meta.jobs.length,
      verticalUrl: meta.status === "ready" ? (row.url as string) : null,
      feedUrl: meta.feed_url ?? null,
      error: meta.error ?? null,
    });
    if (meta.status !== "pending") return summary();

    const { pollVideoJob, downloadVideoBytes } = await import("./studio-video.server");
    for (const job of meta.jobs) {
      if (job.status !== "pending") continue;
      const st = await pollVideoJob(job.id).catch(() => ({ status: "pending" as const }));
      if (st.status === "completed") job.status = "completed";
      else if (st.status === "failed") {
        job.status = "failed";
        job.error = st.error?.message;
      }
    }
    const colorsOk = meta.jobs.filter((j) => j.kind === "color" && j.status === "completed");
    const anyPending = meta.jobs.some((j) => j.status === "pending");
    if (anyPending) {
      await save({});
      return summary();
    }
    if (colorsOk.length < 2) {
      const why = meta.jobs.find((j) => j.status === "failed")?.error ?? "o Gemini não devolveu os vídeos";
      await save({ status: "failed", error: `Não foi possível gerar as cores: ${why}` });
      return summary();
    }

    try {
      const db = supabase as unknown as StorageDb;
      const clips: Uint8Array[] = [];
      for (const j of colorsOk.sort((a, b) => a.index - b.index)) clips.push((await downloadVideoBytes(j.id)).bytes);
      const detail = meta.jobs.find((j) => j.kind === "detail" && j.status === "completed");
      if (detail) clips.push((await downloadVideoBytes(detail.id)).bytes);
      const productImage = (await downloadOwn(db, meta.product_photo_path ?? meta.photo_paths[0])).bytes;
      const { buildAdMontage } = await import("./ad-montage.server");
      const o = meta.options;
      const out = await buildAdMontage({
        clips,
        colorSwap: { detailLast: Boolean(detail) },
        style: o.style,
        formats: ["9:16", "4:5"],
        brandName: o.brandName,
        productImage,
        productName: o.productName,
        oldPrice: o.oldPrice,
        newPrice: o.newPrice,
        priceTag: o.priceTag,
        offerTitle: o.offerTitle,
        offerLine: o.offerLine,
        offerSmall: o.offerSmall,
        cta: o.cta,
        endTheme: o.endTheme,
      });
      const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const vPath = `${userId}/videos/anuncio-${stamp}-9x16.mp4`;
      const fPath = `${userId}/videos/anuncio-${stamp}-4x5.mp4`;
      const vUrl = await uploadOwn(db, vPath, out["9:16"]!);
      const fUrl = await uploadOwn(db, fPath, out["4:5"]!);
      row.url = vUrl;
      await save({ status: "ready", feed_url: fUrl, vertical_path: vPath, feed_path: fPath }, vUrl);
    } catch (e) {
      await save({ status: "failed", error: `A montagem falhou: ${e instanceof Error ? e.message : String(e)}` });
    }
    return summary();
  });
