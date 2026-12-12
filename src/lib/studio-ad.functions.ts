// "Anúncio que vende" do MM Studio (teste do victor, 11/12/2026).
// O membro dá uma foto por cor (mesma pessoa e cenário). Para cada cor o Gemini gera o MESMO
// plano de 8 s com a mesma coreografia; mais um grande plano da textura. Depois a montagem
// (ad-montage.server.ts) corta entre as cores no mesmo gesto e põe o texto da oferta e o fecho.
// Por agora só a conta do victor o pode usar, e não gasta créditos do membro.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adCreativeCost } from "./studio-config";
import type { AdFraming, AdProductKind } from "./ad-product-kind";

const BUCKET = "studio-media";
/** Aberto a todos os alunos desde 12/12/2026 (pedido do victor); a lista só vale se AD_PUBLIC for false. */
const AD_PUBLIC = true;
const AD_UNLOCKED_EMAILS = ["victormuabi20@gmail.com"];
/** Tipos de produto (calçado, calças, mala, acessório) e coreografias sorteadas: true = todos (victor, 12/12 "Sim, para todos"); false = só a lista acima. */
export const AD_KINDS_PUBLIC = true;
function kindsUnlocked(claims: unknown): boolean {
  if (AD_KINDS_PUBLIC) return true;
  const email = String((claims as { email?: unknown } | null)?.email ?? "").trim().toLowerCase();
  return AD_UNLOCKED_EMAILS.includes(email);
}
const COLOR_SECONDS = 8;
const DETAIL_SECONDS = 4;

function assertAdUnlocked(claims: unknown) {
  if (AD_PUBLIC) return;
  const email = String((claims as { email?: unknown } | null)?.email ?? "").trim().toLowerCase();
  if (!email || !AD_UNLOCKED_EMAILS.includes(email)) throw new Error("Esta ferramenta ainda não está disponível.");
}

// Prompts de cada tipo de produto (roupa, calças, calçado, mala, acessório) e coreografias sorteadas:
// ver ad-product-kind.ts.

type AdJob = { kind: "color" | "detail"; index: number; id: string; status: "pending" | "completed" | "failed"; error?: string };

type AdMeta = {
  ad_creative: true;
  status: "pending" | "ready" | "failed";
  jobs: AdJob[];
  photo_paths: string[];
  /** Foto original da loja (para o painel de preço), quando veio de um link. */
  product_photo_path?: string;
  color_names?: string[];
  /** Tipo de produto usado nos planos e semente da coreografia sorteada. */
  product_kind?: AdProductKind;
  seed?: number;
  options: AdOptions;
  feed_url?: string;
  /** Planos brutos do Gemini guardados, para refazer a edição noutro estilo sem pagar outra vez. */
  clip_paths?: string[];
  detail_included?: boolean;
  remix_of?: string;
  credits?: number;
  refunded?: boolean;
  vertical_path?: string;
  feed_path?: string;
  /** Desenho do editor (camadas) e layout do vídeo por baixo. */
  edit_layers?: unknown;
  edit_layout?: AdEditLayout;
  error?: string;
};

const optionsSchema = z.object({
  /** dynamic/dynamic_fast = só a troca de cor e o fecho, sem texto por cima (lookbook = dynamic, nome antigo). */
  style: z.enum(["price_panel", "banner_badge", "lookbook", "dynamic", "dynamic_fast"]),
  brandName: z.string().trim().min(1).max(40),
  /** Logo da loja: foto enviada pelo membro (caminho na pasta dele) ou link importado da loja. */
  logoPath: z.string().min(3).max(300).optional(),
  logoUrl: z.string().url().max(2000).optional(),
  /** Avatar do membro para mostrar a roupa (com rosto). Sem avatar: do pescoço para baixo. */
  avatarId: z.string().uuid().optional(),
  /** Faixa da biblioteca de músicas (os cortes seguem as batidas). Sem ela: som ambiente. */
  musicId: z.string().max(40).optional(),
  productName: z.string().trim().max(60).optional(),
  oldPrice: z.string().trim().max(14).optional(),
  newPrice: z.string().trim().max(14).optional(),
  priceTag: z.string().trim().max(24).optional(),
  offerTitle: z.string().trim().max(30).optional(),
  offerLine: z.string().trim().max(36).optional(),
  offerSmall: z.string().trim().max(30).optional(),
  cta: z.string().trim().max(24).optional(),
  endTheme: z.enum(["light", "dark"]).optional(),
  /** Editor: posição da faixa, canto do selo e lado do painel (sem eles: automático). */
  bandPos: z.enum(["top", "bottom"]).optional(),
  badgeCorner: z.enum(["tl", "tr", "bl", "br"]).optional(),
  panelSide: z.enum(["left", "right"]).optional(),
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
async function downloadShopImage(url: string, minBytes = 4_000): Promise<{ bytes: Uint8Array; mime: string }> {
  const { normalizeProductUrl } = await import("./product-lab-mine.server");
  const { get } = await import("./product-scrape.server");
  const safe = normalizeProductUrl(url);
  if (!safe) throw new Error("Foto da loja inválida.");
  const res = await get(safe, "image/jpeg,image/png,image/webp;q=0.9,image/*;q=0.5", 15_000);
  const mime = res?.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (!res || !/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error("Não consegui abrir uma das fotos da loja.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < minBytes || bytes.byteLength > 10_000_000) throw new Error("Uma das fotos da loja é demasiado pequena ou grande.");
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

/** O que está aberto para esta conta (os tipos de produto ainda estão em teste). */
export const adFeatures = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ kinds: kindsUnlocked(context.claims) }));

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
        /** Tipo de produto (o aluno confirma ou corrige). Sem ele, adivinha-se pela foto. */
        kind: z.enum(["clothing", "bottoms", "footwear", "bag", "accessory"]).optional(),
        options: optionsSchema,
      })
      .refine((d) => Boolean(d.photoPaths) !== Boolean(d.linkColors), "Junta fotos ou um link.")
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const db = supabase as unknown as StorageDb;
    const colorTotal = (data.linkColors ?? data.photoPaths ?? []).length;
    const cost = adCreativeCost(colorTotal);
    if (data.photoPaths) {
      for (const p of data.photoPaths) {
        if (!p.startsWith(`${userId}/`) || p.includes("..")) throw new Error("Foto inválida.");
      }
    }
    const { assertAiBudget } = await import("./ai-budget.server");
    await assertAiBudget(cost);
    const { error: spendErr } = await supabase.rpc("mm_studio_spend_credits", { _user_id: userId, _amount: cost, _reason: "ad_creative" });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) throw new Error(`Precisas de ${cost} créditos. Carrega mais créditos para continuar.`);
      throw new Error(spendErr.message);
    }
    const refund = () => supabase.rpc("mm_studio_refund_credits", { _user_id: userId, _amount: cost, _reason: "ad_creative_failed" });
    try {
    let photoPaths = data.photoPaths ?? [];
    let productPhotoPath: string | undefined;
    let photos: { bytes: Uint8Array; mime: string }[];
    const kindsOn = kindsUnlocked(context.claims);
    // Fechado: roupa e sempre a mesma coreografia, como até agora.
    const seed = kindsOn ? Math.floor(Math.random() * 2 ** 31) + 1 : 1;
    const { adChoreography, adDetailPrompt, adModelShotPrompt, adNextColorPrompt } = await import("./ad-product-kind");
    const resolveKind = async (img: { bytes: Uint8Array; mime: string }): Promise<AdProductKind> => {
      if (!kindsOn) return "clothing";
      if (data.kind) return data.kind;
      const { classifyProductPhoto } = await import("./ad-kind-vision.server");
      return (await classifyProductPhoto(img)) ?? "clothing";
    };
    let kind: AdProductKind = "clothing";
    // Calçado, calças e acessórios nunca mostram o rosto: o avatar só entra na roupa de cima e nas malas.
    const usesAvatar = (k: AdProductKind) => Boolean(data.options.avatarId) && (k === "clothing" || k === "bag");
    if (data.linkColors) {
      const shop = await Promise.all(data.linkColors.map((c) => downloadShopImage(c.image)));
      kind = await resolveKind(shop[0]);
      const stamp = Date.now();
      productPhotoPath = `${userId}/ad-photos/${stamp}-loja.${extOf(shop[0].mime)}`;
      await uploadImage(db, productPhotoPath, shop[0]);
      if (data.modelShots === false) {
        photos = shop;
      } else {
        const { callImageModel, loadAvatarRef } = await import("./studio.functions");
        const toImg = (b64: string) => ({ bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), mime: "image/png" });
        const avatar = usesAvatar(kind) && data.options.avatarId ? await loadAvatarRef(supabase, userId, data.options.avatarId) : null;
        const firstPrompt = adModelShotPrompt(kind, data.linkColors[0].name, Boolean(avatar), seed);
        const first = toImg(
          avatar ? await callImageModel(firstPrompt, "1024x1536", [shop[0], avatar.ref]) : await callImageModel(firstPrompt, "1024x1536", [shop[0]]),
        );
        const rest = await Promise.all(
          data.linkColors.slice(1).map(async (c, i) => toImg(await callImageModel(adNextColorPrompt(kind, c.name), "1024x1536", [first, shop[i + 1]]))),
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
      photos = await Promise.all(photoPaths.map((p) => downloadOwn(db, p)));
      kind = await resolveKind(photos[0]);
    }
    const { startVideoJob } = await import("./studio-video.server");
    // Fotos criadas por nós: sem rosto, exceto roupa de cima/mala com avatar. Fotos do aluno: como estão.
    const framing: AdFraming = data.linkColors && data.modelShots !== false ? (usesAvatar(kind) ? "face" : "no_face") : "keep";
    const colorPrompt = adChoreography(kind, framing, seed);

    const jobs: AdJob[] = [];
    const colorIds = await Promise.all(photos.map((ref) => startVideoJob({ prompt: colorPrompt, aspect: "9:16", seconds: COLOR_SECONDS, ref })));
    colorIds.forEach((id, index) => jobs.push({ kind: "color", index, id, status: "pending" }));
    const detailId = await startVideoJob({ prompt: adDetailPrompt(kind, seed), aspect: "9:16", seconds: DETAIL_SECONDS, ref: photos[0] });
    jobs.push({ kind: "detail", index: 0, id: detailId, status: "pending" });

    const meta: AdMeta = {
      ad_creative: true,
      status: "pending",
      jobs,
      photo_paths: photoPaths,
      product_photo_path: productPhotoPath,
      color_names: data.linkColors?.map((c) => c.name),
      product_kind: kind,
      seed,
      options: data.options,
      credits: cost,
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
        credits_used: cost,
        metadata: meta as never,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { assetId: asset.id as string };
    } catch (e) {
      await refund();
      throw e;
    }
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
      if (meta.status === "failed" && meta.credits && !meta.refunded) {
        const { error: rErr } = await supabase.rpc("mm_studio_refund_credits", { _user_id: userId, _amount: meta.credits, _reason: "ad_creative_failed" });
        if (!rErr) meta.refunded = true;
      }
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
      error: meta.error ? `${meta.error}${meta.refunded ? " Os créditos foram devolvidos." : ""}` : null,
      canRemix: Boolean(meta.clip_paths?.length),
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
      // Guardar os planos brutos: trocar de edição depois não volta a pagar o Gemini.
      const clipPaths: string[] = [];
      for (const [i, c] of clips.entries()) {
        const path = `${userId}/ad-clips/${row.id}-${i}.mp4`;
        const up = await db.storage.from(BUCKET).upload(path, c, { contentType: "video/mp4", upsert: true });
        if (!up.error) clipPaths.push(path);
      }
      if (clipPaths.length === clips.length) Object.assign(meta, { clip_paths: clipPaths, detail_included: Boolean(detail) });
      const out = await renderAd(db, userId, clips, Boolean(detail), meta.product_photo_path ?? meta.photo_paths[0], meta.options);
      row.url = out.verticalUrl;
      await save({ status: "ready", feed_url: out.feedUrl, vertical_path: out.verticalPath, feed_path: out.feedPath }, out.verticalUrl);
    } catch (e) {
      await save({ status: "failed", error: `A montagem falhou: ${e instanceof Error ? e.message : String(e)}` });
    }
    return summary();
  });

type AdEditRender = {
  layout: AdEditLayout;
  /** PNG transparente por formato, desenhado no editor; sem ele sai o vídeo limpo (base do editor). */
  overlay?: { "9:16"?: Uint8Array; "4:5"?: Uint8Array };
  /** Onde guardar (base do editor); sem isto, vai para videos/ como os outros anúncios. */
  paths?: { vertical: string; feed: string };
  /** Pré-visualização leve de um só formato (o editor pede o que está a mostrar). */
  preview?: "9:16" | "4:5";
};

async function renderAd(
  db: StorageDb,
  userId: string,
  clips: Uint8Array[],
  detail: boolean,
  productPhotoPath: string,
  o: AdOptions,
  edit?: AdEditRender,
) {
  const productImage = (await downloadOwn(db, productPhotoPath)).bytes;
  let logo: Uint8Array | null = null;
  try {
    if (o.logoPath && o.logoPath.startsWith(`${userId}/`) && !o.logoPath.includes("..")) logo = (await downloadOwn(db, o.logoPath)).bytes;
    else if (o.logoUrl) logo = (await downloadShopImage(o.logoUrl, 200)).bytes;
  } catch {
    logo = null; // sem logo, a montagem escreve o nome da loja
  }
  const dynamic = o.style === "dynamic" || o.style === "dynamic_fast" || o.style === "lookbook";
  const fast = o.style === "dynamic_fast";
  let music: { track: { beat: number; firstBeat: number }; bytes: Uint8Array } | null = null;
  if (o.musicId) {
    const { loadAdMusic } = await import("./ad-music.functions");
    music = await loadAdMusic(o.musicId).catch(() => null);
  }
  // Faixa + selo: saber onde estão os rostos para nunca os tapar (só os planos das cores; o detalhe não tem rosto).
  let avoid: import("./ad-montage.server").Box[] | null = null;
  if (!edit && o.style === "banner_badge" && !(o.bandPos && o.badgeCorner)) {
    const { detectFaces } = await import("./ad-face.server");
    avoid = await detectFaces(detail ? clips.slice(0, -1) : clips);
    console.info("[ad] rostos:", avoid === null ? "desconhecido" : avoid.length);
  }
  const { buildAdMontage } = await import("./ad-montage.server");
  const out = await buildAdMontage({
    avoid,
    clips,
    colorSwap: music
      ? { detailLast: detail, beat: music.track.beat, fast }
      : { detailLast: detail, step: fast ? 0.28 : 0.45 },
    music: edit?.preview ? null : music?.bytes ?? null,
    musicStart: music?.track.firstBeat,
    style: edit ? (edit.layout === "full" ? "lookbook" : "price_panel") : dynamic ? "lookbook" : o.style === "banner_badge" ? "banner_badge" : "price_panel",
    bare: Boolean(edit),
    overlay: edit?.overlay,
    preview: Boolean(edit?.preview),
    formats: edit?.preview ? [edit.preview] : ["9:16", "4:5"],
    brandName: o.brandName,
    logo,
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
    bandPos: o.bandPos,
    badgeCorner: o.badgeCorner,
    panelSide: edit ? (edit.layout === "panel_right" ? "right" : "left") : o.panelSide,
  });
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const verticalPath = edit?.paths?.vertical ?? `${userId}/videos/anuncio-${stamp}-9x16.mp4`;
  const feedPath = edit?.paths?.feed ?? `${userId}/videos/anuncio-${stamp}-4x5.mp4`;
  const verticalUrl = out["9:16"] ? await uploadOwn(db, verticalPath, out["9:16"]) : "";
  const feedUrl = out["4:5"] ? await uploadOwn(db, feedPath, out["4:5"]) : "";
  return { verticalUrl, feedUrl, verticalPath, feedPath };
}

/** Refaz a edição de um anúncio já filmado noutro estilo/texto, com os mesmos planos (sem custo de IA). */
export const remixAdCreative = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ assetId: z.string().uuid(), options: optionsSchema }).parse(v))
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("mm_studio_assets")
      .select("id, metadata")
      .eq("id", data.assetId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const meta = row?.metadata as unknown as AdMeta | undefined;
    if (!row || !meta?.clip_paths?.length) throw new Error("Este anúncio não tem os planos guardados. Gera um novo.");
    const db = supabase as unknown as StorageDb;
    const clips: Uint8Array[] = [];
    for (const p of meta.clip_paths) clips.push((await downloadOwn(db, p)).bytes);
    const out = await renderAd(db, userId, clips, Boolean(meta.detail_included), meta.product_photo_path ?? meta.photo_paths[0], data.options);
    const next: AdMeta = {
      ...meta,
      status: "ready",
      options: data.options,
      remix_of: row.id as string,
      credits: 0,
      feed_url: out.feedUrl,
      vertical_path: out.verticalPath,
      feed_path: out.feedPath,
      error: undefined,
    };
    const { data: ins, error: insErr } = await supabase
      .from("mm_studio_assets")
      .insert({
        user_id: userId,
        kind: "video",
        url: out.verticalUrl,
        format: "ad_creative",
        style: data.options.style,
        product_id: null,
        credits_used: 0,
        metadata: next as never,
      })
      .select("id")
      .single();
    if (insErr) throw new Error(insErr.message);
    return { assetId: ins.id as string, status: "ready", done: 0, total: 0, verticalUrl: out.verticalUrl, feedUrl: out.feedUrl, error: null, canRemix: true };
  });

// ---------- Editor (tipo Canva): vídeo limpo por baixo, camadas desenhadas no navegador por cima ----------

export type AdEditLayout = "full" | "panel_left" | "panel_right";
const layoutSchema = z.enum(["full", "panel_left", "panel_right"]);

async function loadEditableAd(supabase: unknown, userId: string, assetId: string) {
  const sb = supabase as { from: (t: string) => any };
  const { data: row, error } = await sb.from("mm_studio_assets").select("id, metadata").eq("id", assetId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  const meta = row?.metadata as unknown as AdMeta | undefined;
  if (!row || !meta?.clip_paths?.length) throw new Error("Este anúncio não tem os planos guardados. Gera um novo.");
  return { row: row as { id: string }, meta };
}

async function signOwn(db: StorageDb, path: string, seconds = 60 * 60 * 24): Promise<string | null> {
  const r = await db.storage.from(BUCKET).createSignedUrl(path, seconds);
  return r.error || !r.data ? null : r.data.signedUrl;
}

/**
 * Prepara o editor: o vídeo limpo (só os planos e o fecho; no painel, o painel vazio) nos dois formatos,
 * a foto do produto e o logo guardados na pasta do membro (para o navegador os poder desenhar no PNG).
 * Fica guardado: abrir o editor outra vez com o mesmo layout e música não volta a montar nada.
 */
export const prepareAdEditor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ assetId: z.string().uuid(), layout: layoutSchema, format: z.enum(["9:16", "4:5"]), pace: z.enum(["normal", "fast"]).optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const db = supabase as unknown as StorageDb;
    const { row, meta } = await loadEditableAd(supabase, userId, data.assetId);
    // O texto, a música e o logo são os do próprio anúncio (não os do formulário, que pode ter o logo da marca do aluno).
    const o: AdOptions = { ...meta.options, style: data.pace === "fast" ? "dynamic_fast" : meta.options.style };
    const pace = o.style === "dynamic_fast" ? "fast" : "normal";
    const fmt = data.format === "9:16" ? "9x16" : "4x5";
    const key = `${userId}/ad-edit/${row.id}-${data.layout}-${pace}-${(o.musicId ?? "none").replace(/[^a-z0-9-]/gi, "")}-p`;
    const path = `${key}-${fmt}.mp4`;
    let url = await signOwn(db, path);
    if (!url) {
      const clips: Uint8Array[] = [];
      for (const p of meta.clip_paths!) clips.push((await downloadOwn(db, p)).bytes);
      const out = await renderAd(db, userId, clips, Boolean(meta.detail_included), meta.product_photo_path ?? meta.photo_paths[0], o, {
        layout: data.layout,
        paths: { vertical: `${key}-9x16.mp4`, feed: `${key}-4x5.mp4` },
        preview: data.format,
      });
      url = data.format === "9:16" ? out.verticalUrl : out.feedUrl;
    }
    return { url };
  });

/** Abre o editor na hora: texto, logo e foto do próprio anúncio e o desenho guardado (o vídeo vem à parte). */
export const adEditorInfo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ assetId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const db = supabase as unknown as StorageDb;
    const { row, meta } = await loadEditableAd(supabase, userId, data.assetId);
    const o = meta.options;
    const product = await signOwn(db, meta.product_photo_path ?? meta.photo_paths[0]);
    // Logo do anúncio, copiado para a pasta do membro (um logo de outra loja "sujava" o desenho no navegador).
    let logo: string | null = null;
    if (o.logoPath && o.logoPath.startsWith(`${userId}/`) && !o.logoPath.includes("..")) logo = await signOwn(db, o.logoPath);
    else if (o.logoUrl) {
      const lp = `${userId}/ad-edit/${row.id}-logo`;
      logo = await signOwn(db, lp);
      if (!logo) {
        try {
          const img = await downloadShopImage(o.logoUrl, 200);
          const up = await db.storage.from(BUCKET).upload(lp, img.bytes, { contentType: img.mime, upsert: true });
          if (!up.error) logo = await signOwn(db, lp);
        } catch {
          logo = null;
        }
      }
    }
    return { productUrl: product, logoUrl: logo, options: meta.options, layers: meta.edit_layers ?? null, layout: meta.edit_layout ?? null };
  });

/** Exporta: o mesmo vídeo limpo com o PNG das camadas por cima, nos dois formatos. Grátis (mesmas filmagens). */
export const exportAdEdit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        assetId: z.string().uuid(),
        layout: layoutSchema,
        options: optionsSchema,
        overlayVertical: z.string().min(3).max(300),
        overlayFeed: z.string().min(3).max(300),
        /** O desenho (camadas) para voltar a abrir o editor igual. */
        layers: z.unknown().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const db = supabase as unknown as StorageDb;
    for (const p of [data.overlayVertical, data.overlayFeed]) {
      if (!p.startsWith(`${userId}/ad-edit/`) || p.includes("..")) throw new Error("Camadas inválidas.");
    }
    const layersJson = data.layers === undefined ? undefined : JSON.stringify(data.layers);
    if (layersJson && layersJson.length > 200_000) throw new Error("Demasiadas camadas.");
    const { row, meta } = await loadEditableAd(supabase, userId, data.assetId);
    const clips: Uint8Array[] = [];
    for (const p of meta.clip_paths!) clips.push((await downloadOwn(db, p)).bytes);
    const overlay = {
      "9:16": (await downloadOwn(db, data.overlayVertical)).bytes,
      "4:5": (await downloadOwn(db, data.overlayFeed)).bytes,
    };
    const out = await renderAd(db, userId, clips, Boolean(meta.detail_included), meta.product_photo_path ?? meta.photo_paths[0], data.options, {
      layout: data.layout,
      overlay,
    });
    const next: AdMeta = {
      ...meta,
      status: "ready",
      options: data.options,
      remix_of: row.id,
      credits: 0,
      feed_url: out.feedUrl,
      vertical_path: out.verticalPath,
      feed_path: out.feedPath,
      edit_layers: layersJson ? JSON.parse(layersJson) : undefined,
      edit_layout: data.layout,
      error: undefined,
    };
    const { data: ins, error: insErr } = await supabase
      .from("mm_studio_assets")
      .insert({
        user_id: userId,
        kind: "video",
        url: out.verticalUrl,
        format: "ad_creative",
        style: "edited",
        product_id: null,
        credits_used: 0,
        metadata: next as never,
      })
      .select("id")
      .single();
    if (insErr) throw new Error(insErr.message);
    return { assetId: ins.id as string, status: "ready", done: 0, total: 0, verticalUrl: out.verticalUrl, feedUrl: out.feedUrl, error: null, canRemix: true };
  });

export type AdHistoryItem = {
  id: string;
  verticalUrl: string;
  feedUrl: string | null;
  style: string;
  createdAt: string;
  canRemix: boolean;
  productName: string | null;
  /** Texto e posições usados, para o editor abrir com eles. */
  options: AdOptions;
};

/** Os últimos anúncios prontos do membro. */
export const listAdCreatives = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdHistoryItem[]> => {
    assertAdUnlocked(context.claims);
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("mm_studio_assets")
      .select("id, url, style, created_at, metadata")
      .eq("user_id", userId)
      .eq("format", "ad_creative")
      .order("created_at", { ascending: false })
      .limit(24);
    if (error) throw new Error(error.message);
    return (data ?? [])
      .map((r) => ({ r, m: r.metadata as unknown as AdMeta }))
      .filter(({ r, m }) => m?.status === "ready" && typeof r.url === "string" && !r.url.startsWith("pending://"))
      .slice(0, 12)
      .map(({ r, m }) => ({
        id: r.id as string,
        verticalUrl: r.url as string,
        feedUrl: m.feed_url ?? null,
        style: (r.style as string) ?? m.options.style,
        createdAt: r.created_at as string,
        canRemix: Boolean(m.clip_paths?.length),
        productName: m.options.productName ?? null,
        options: m.options,
      }));
  });
