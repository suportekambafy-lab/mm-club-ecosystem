import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STUDIO_COSTS, IMAGE_FORMATS, videoSegments, videoCost, personSwapCost, SWAP_VOICES, SWAP_MAX_SECONDS, SWAP_MIN_SECONDS, type ImageFormat, type ImageStyle, type PeoplePreset, type SceneMode, type ConversionHook, type VideoStyle, type VideoFormat } from "./studio-config";
import { buildImagePrompt, buildVideoPrompt, isWearableProduct, physicalRealismRequirement, WEARABLE_ACTION, type BrandDna, type ProductCtx } from "./studio-prompt";
import { consistencyBlock, pickContinuityStrategy, type ConsistencyLock } from "./studio-consistency";
import { localeDirective, normalizeLegacyLocale, normalizeLegacyVoice, VOICE_GENDERS } from "./studio-languages";

/** Monthly AI spending cap (AI_MONTHLY_BUDGET_EUR); throws before any credit is spent. */
async function assertAiBudget(costCredits: number): Promise<void> {
  const { assertAiBudget: check } = await import("./ai-budget.server");
  await check(costCredits);
}


const BUCKET = "studio-media";

// ============ CONTEXT ============
// "Trocar pessoa" está em "Em breve" para todos, exceto a conta do victor.
// Identificamos pelo email verificado no token (o Supabase assina-o).
const SWAP_UNLOCKED_EMAILS = ["victormuabi20@gmail.com"];

function swapUnlockedFor(claims: unknown): boolean {
  const email = String((claims as { email?: unknown } | null)?.email ?? "").trim().toLowerCase();
  return Boolean(email) && SWAP_UNLOCKED_EMAILS.includes(email);
}

function assertSwapUnlocked(claims: unknown) {
  if (!swapUnlockedFor(claims)) throw new Error("A ferramenta Trocar pessoa ainda não está disponível. Em breve!");
}

export const getStudioContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [creditsRes, brandRes, productsRes] = await Promise.all([
      supabase.from("mm_studio_credits").select("balance, lifetime_granted, lifetime_spent").eq("user_id", userId).maybeSingle(),
      supabase.from("mm_studio_brand").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("mm_studio_products").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    ]);

    // Auto-provision an EMPTY credits row: the welcome bonus is only granted
    // after the first confirmed paid invoice (trials start at zero).
    let credits = creditsRes.data;
    if (!credits) {
      const { data } = await supabase
        .from("mm_studio_credits")
        .insert({ user_id: userId, balance: 0, lifetime_granted: 0 })
        .select("balance, lifetime_granted, lifetime_spent")
        .maybeSingle();
      credits = data ?? { balance: 0, lifetime_granted: 0, lifetime_spent: 0 };
    }

    return {
      credits: credits ?? { balance: 0, lifetime_granted: 0, lifetime_spent: 0 },
      brand: brandRes.data ?? null,
      products: productsRes.data ?? [],
      swapUnlocked: swapUnlockedFor(context.claims),
    };
  });

// ============ BRAND DNA ============
const BrandSchema = z.object({
  brand_name: z.string().max(120).nullable().optional(),
  logo_url: z.string().max(2000).nullable().optional(),
  colors: z.array(z.string().max(32)).max(8).default([]),
  typography: z.string().max(200).nullable().optional(),
  segment: z.string().max(200).nullable().optional(),
  audience: z.string().max(500).nullable().optional(),
  tone: z.string().max(300).nullable().optional(),
  website: z.string().max(500).nullable().optional(),
  socials: z.record(z.string(), z.string().max(500)).default({}),
  description: z.string().max(2000).nullable().optional(),
});

export const saveBrandDna = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => BrandSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("mm_studio_brand")
      .upsert({ user_id: userId, ...data }, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ PRODUCTS ============
const ProductSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(160),
  category: z.string().max(120).nullable().optional(),
  logo_url: z.string().max(2000).nullable().optional(),
  brand_colors: z.array(z.string().max(32)).max(8).default([]),
  photos: z.array(z.string().max(2000)).max(20).default([]),
  notes: z.string().max(2000).nullable().optional(),
});

export const upsertProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ProductSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const payload = { ...data, user_id: userId };
    if (data.id) {
      const { error } = await supabase.from("mm_studio_products").update(payload).eq("id", data.id).eq("user_id", userId);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: row, error } = await supabase.from("mm_studio_products").insert(payload).select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("mm_studio_products").delete().eq("id", data.id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ IMAGE GENERATION ============
const GenerateImagesSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  style: z.string().min(1),
  format: z.string().min(1),
  scene: z.enum(["ecommerce_white", "ecommerce_black", "ecommerce_gradient", "studio_seamless", "lifestyle", "editorial", "outdoor"]).optional(),
  people: z.enum(["none", "man", "woman", "couple", "group", "hands"]).default("none"),
  hook: z.enum(["none", "problem_solution", "before_after", "social_proof", "scarcity", "curiosity", "aspiration"]).default("none"),
  notes: z.string().max(1000).optional(),
  count: z.number().int().min(1).max(4).default(4),
  avatarId: z.string().uuid().nullable().optional(),
  avatarAction: z.enum(["hold", "use", "talk", "unboxing", "pose"]).optional(),
});

const OPENAI_IMAGE_MODEL = "openai/gpt-image-2";
const OPENAI_IMAGE_QUALITY = "high";

const MAX_REF_BYTES = 15 * 1024 * 1024;

/**
 * Only reference images hosted on this project's own storage domain may be
 * fetched server-side. Anything else (internal hosts, cloud metadata IPs,
 * arbitrary third-party URLs) is rejected to prevent SSRF.
 */
function assertAllowedReferenceUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("URL de imagem inválida.");
  }
  if (parsed.protocol !== "https:") throw new Error("URL de imagem inválida.");

  const allowedHosts = new Set<string>();
  for (const base of [process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL]) {
    if (!base) continue;
    try {
      allowedHosts.add(new URL(base).hostname.toLowerCase());
    } catch {
      /* ignore malformed env */
    }
  }
  // Also accept stored files from another Supabase project (photos uploaded before the
  // move to the new database keep their old storage address).
  const otherSupabaseFile =
    parsed.hostname.toLowerCase().endsWith(".supabase.co") && parsed.pathname.startsWith("/storage/v1/object/");
  if (!allowedHosts.has(parsed.hostname.toLowerCase()) && !otherSupabaseFile) {
    throw new Error("Imagem de referência fora do armazenamento permitido.");
  }
  return parsed;
}

/** bucket + path of a Supabase storage URL (signed, public or authenticated). */
function storageObjectOf(url: URL): { bucket: string; path: string } | null {
  const m = /^\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/(.+)$/.exec(url.pathname);
  if (!m) return null;
  return { bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) };
}

type StorageClient = { storage: { from: (bucket: string) => { download: (path: string) => Promise<{ data: Blob | null; error: unknown }> } } };

async function fetchAsBytes(url: string, db?: StorageClient): Promise<{ bytes: Uint8Array; mime: string }> {
  const safe = assertAllowedReferenceUrl(url);
  // First try this project's storage directly (works even when the saved link is old).
  const obj = db ? storageObjectOf(safe) : null;
  if (db && obj) {
    try {
      const { data } = await db.storage.from(obj.bucket).download(obj.path);
      if (data && data.size > 0 && data.size <= MAX_REF_BYTES) {
        const mime = data.type && data.type.startsWith("image/") ? data.type : "image/jpeg";
        return { bytes: new Uint8Array(await data.arrayBuffer()), mime };
      }
    } catch {
      /* fall back to the link itself */
    }
  }
  const r = await fetch(safe.toString(), {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Não consegui carregar imagem de referência (${r.status}).`);
  const mime = (r.headers.get("content-type") ?? "image/png").split(";")[0].trim();
  if (!mime.startsWith("image/")) {
    throw new Error("Referência não é uma imagem.");
  }
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX_REF_BYTES) {
    throw new Error("Imagem de referência demasiado grande.");
  }
  return { bytes: new Uint8Array(buf), mime };
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

const GEMINI_IMAGE_MODEL = "google/gemini-3.1-flash-image";

function isModerationError(status: number, body: string): boolean {
  const b = body.toLowerCase();
  return (
    status === 400 &&
    (b.includes("content_policy_violation") ||
      b.includes("moderation_blocked") ||
      b.includes("safety system") ||
      b.includes("rejected as a result of our safety"))
  );
}

/** Conta OpenAI sem saldo / limite de faturação atingido → usamos o motor alternativo. */
function isBillingError(status: number, body: string): boolean {
  const b = body.toLowerCase();
  return (
    (status === 400 || status === 402 || status === 429) &&
    (b.includes("billing_hard_limit_reached") ||
      b.includes("billing hard limit") ||
      b.includes("billing_limit") ||
      b.includes("insufficient_quota") ||
      b.includes("no credits") ||
      b.includes("quota"))
  );
}

/**
 * Fallback: quando a OpenAI recusa o prompt por moderação (roupa justa, biquíni,
 * fitness, mais pele visível), geramos com o Gemini via Lovable AI, que tem
 * política diferente para moda/beachwear.
 */
async function callGeminiImageModel(
  prompt: string,
  refs: { bytes: Uint8Array; mime: string }[] = [],
  opts: { safetySuffix?: boolean; size?: string } = {},
): Promise<string> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("Fallback de imagem indisponível (LOVABLE_API_KEY não configurada).");

  const suffix =
    opts.safetySuffix === false
      ? ""
      : " Tasteful, professional advertising photography. Non-explicit, commercial catalogue standard suitable for fashion, swimwear, fitness and bodycare brands.";
  const content: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: `${prompt}${suffix}`,
    },
  ];
  // Até 4 referências; se houver mais, a última (o avatar) fica sempre.
  const kept = refs.length > 4 ? [...refs.slice(0, 3), refs[refs.length - 1]] : refs;
  for (const r of kept) {
    content.push({ type: "image_url", image_url: { url: `data:${r.mime};base64,${bytesToB64(r.bytes)}` } });
  }


  const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
    method: "POST",
    headers: {
      "Lovable-API-Key": key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: GEMINI_IMAGE_MODEL,
      messages: [{ role: "user", content }],
      modalities: ["image", "text"],
      // Mantém o formato pedido (vertical/horizontal) também na segunda tentativa.
      ...(opts.size ? { size: opts.size } : {}),
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 402 || isBillingError(res.status, text)) {
      console.error("[studio] image fallback: conta de IA sem saldo", res.status, text.slice(0, 300));
      throw new Error("O serviço de IA está sem saldo de momento. Já estamos a resolver; tenta mais tarde (não gastaste créditos).");
    }
    if (res.status === 429) throw new Error("Limite de pedidos atingido no gerador alternativo. Tenta daqui a pouco.");
    throw new Error(`Gerador alternativo falhou (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = (await res.json()) as { data?: { b64_json?: string }[] };
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) throw new Error("O gerador alternativo não devolveu imagem.");
  return b64;
}

const LOVABLE_IMAGES = "https://ai.gateway.lovable.dev/v1/images";

async function callOpenAiImage(
  key: string,
  prompt: string,
  size: string,
  refs: { bytes: Uint8Array; mime: string }[],
): Promise<Response> {
  const auth = { "Lovable-API-Key": key, Authorization: `Bearer ${key}` };
  if (refs.length > 0) {
    // Image edit — usa o produto como referência real (mantém identidade).
    const form = new FormData();
    form.append("model", OPENAI_IMAGE_MODEL);
    form.append("prompt", prompt);
    form.append("size", size);
    form.append("quality", OPENAI_IMAGE_QUALITY);
    form.append("n", "1");
    refs.slice(0, 4).forEach((r, i) => {
      const ext = r.mime.includes("jpeg") ? "jpg" : r.mime.includes("webp") ? "webp" : "png";
      const blob = new Blob([r.bytes as unknown as BlobPart], { type: r.mime });
      form.append("image[]", blob, `ref-${i}.${ext}`);
    });
    return fetch(`${LOVABLE_IMAGES}/edits`, { method: "POST", headers: auth, body: form });
  }
  return fetch(`${LOVABLE_IMAGES}/generations`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OPENAI_IMAGE_MODEL,
      prompt,
      size,
      quality: OPENAI_IMAGE_QUALITY,
      n: 1,
    }),
  });
}

export async function callImageModel(
  prompt: string,
  size: string,
  refs: { bytes: Uint8Array; mime: string }[] = [],
): Promise<string> {
  // Tudo via Lovable AI: GPT Image primeiro; se recusar/falhar, Gemini Image.
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("Serviço de IA indisponível de momento.");

  const res = await callOpenAiImage(key, prompt, size, refs);
  if (res.ok) {
    const json = (await res.json()) as { data?: { b64_json?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (b64) return b64;
    return callGeminiImageModel(prompt, refs, { size });
  }
  const text = await res.text().catch(() => "");
  if (res.status === 402 || isBillingError(res.status, text)) {
    console.error("[studio] image gen: conta de IA sem saldo", res.status, text.slice(0, 300));
    throw new Error("O serviço de IA está sem saldo de momento. Já estamos a resolver; tenta mais tarde (não gastaste créditos).");
  }
  if (res.status === 429) throw new Error("Muitos pedidos ao mesmo tempo. Tenta daqui a pouco.");
  console.error("[studio] image gen failed", res.status, text.slice(0, 300));
  // Moderação ou outra falha: motor alternativo.
  return callGeminiImageModel(prompt, refs, { size });
}


export const generateImages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => GenerateImagesSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const count = data.count ?? 4;
    const cost = count * STUDIO_COSTS.imageSingle;

    // Load brand + product
    const [brandRes, productRes] = await Promise.all([
      supabase.from("mm_studio_brand").select("*").eq("user_id", userId).maybeSingle(),
      data.productId
        ? supabase.from("mm_studio_products").select("*").eq("id", data.productId).eq("user_id", userId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const brand = brandRes.data as unknown as BrandDna;
    const product = productRes.data as unknown as ProductCtx;

    // Format lookup
    const fmt = IMAGE_FORMATS.find((f) => f.id === (data.format as ImageFormat));
    if (!fmt) throw new Error("Formato inválido.");

    // Fotos do produto como referência real (mantém identidade visual). Carregadas antes de
    // gastar créditos: se o produto tem fotos e nenhuma carrega, paramos em vez de inventar.
    const productPhotos = ((product as { photos?: string[] } | null)?.photos ?? []).slice(0, 3);
    const refs: { bytes: Uint8Array; mime: string }[] = [];
    for (const url of productPhotos) {
      try {
        refs.push(await fetchAsBytes(url, supabase as unknown as StorageClient));
      } catch (e) {
        console.warn("[studio] product photo not loaded:", (e as Error).message);
      }
    }
    console.info(`[studio] image refs: ${refs.length}/${productPhotos.length}`);
    if (productPhotos.length > 0 && refs.length === 0) {
      throw new Error("Não consegui abrir as fotos deste produto. Volta a carregar a foto em Produtos e tenta outra vez (não gastaste créditos).");
    }
    const avatar = data.avatarId ? await loadAvatarRef(supabase, userId, data.avatarId) : null;

    // Spend upfront
    await assertAiBudget(cost);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: cost,
      _reason: "image_generation",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) {
        throw new Error("Créditos insuficientes. Compra mais créditos para continuar.");
      }
      throw new Error(spendErr.message);
    }

    // Bíblia de consistência partilhada por todas as variações do lote.
    const { generateConsistencyLock } = await import("./studio-qc.server");
    const imageLock = await generateConsistencyLock({
      people: data.people,
      style: data.style,
      scene: data.scene,
      notes: data.notes,
      brand,
      product,
    });

    const prompt = buildImagePrompt({
      style: data.style as ImageStyle,
      format: data.format as ImageFormat,
      scene: data.scene as SceneMode | undefined,
      people: (data.avatarId ? "none" : data.people) as PeoplePreset,
      hook: data.hook as ConversionHook,
      brand,
      product,
      notes: data.notes,
      consistency: consistencyBlock(imageLock),
    });


    const productRefCount = Math.min(refs.length, 3);
    let refPrompt = productRefCount > 0
      ? `${prompt} Use the ${avatar ? `first ${productRefCount} attached image(s)` : "attached reference image(s)"} as the EXACT product — preserve shape, colours, label, packaging and proportions faithfully. Recompose it in the new scene; do not invent a different product.`
      : prompt;
    if (avatar) {
      const { AVATAR_ACTIONS } = await import("./studio-config");
      const action = AVATAR_ACTIONS.find((a) => a.id === (data.avatarAction ?? "hold"))?.en ?? AVATAR_ACTIONS[0].en;
      refs.splice(productRefCount);
      refs.push(avatar.ref);
      refPrompt +=
        ` The model: use the person in the LAST attached image as the only person in the photo — keep the exact same face, hair colour and style, skin tone and body type (${avatar.description}). The person ${action}. Ignore any other people instructions.`;
    }

    const generateOne = async (i: number) => {
      const b64 = await callImageModel(refPrompt, fmt.size, refs);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const path = `${userId}/images/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.png`;
      const up = await supabase.storage.from(BUCKET).upload(path, bytes, {
        contentType: "image/png",
        upsert: false,
      });
      if (up.error) throw new Error(up.error.message);
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
      const url = signed.data.signedUrl;
      const { data: asset, error: aErr } = await supabase
        .from("mm_studio_assets")
        .insert({
          user_id: userId,
          kind: "image",
          url,
          thumb_url: url,
          format: data.format,
          style: data.style,
          product_id: data.productId ?? null,
          credits_used: STUDIO_COSTS.imageSingle,
          metadata: { prompt, size: fmt.size, model: OPENAI_IMAGE_MODEL, storage_path: path },
        })
        .select("id, url")
        .single();
      if (aErr) throw new Error(aErr.message);
      return { id: asset.id, url: asset.url };
    };

    const results = await Promise.allSettled(Array.from({ length: count }, (_, i) => generateOne(i)));
    const generated: { id: string; url: string }[] = [];
    let firstError: unknown = null;
    for (const r of results) {
      if (r.status === "fulfilled") generated.push(r.value);
      else if (!firstError) firstError = r.reason;
    }

    // Refund unsucceeded
    const refund = (count - generated.length) * STUDIO_COSTS.imageSingle;
    let finalBalance = newBal as number;
    if (refund > 0) {
      const { data: refunded } = await supabase.rpc("mm_studio_refund_credits", {
        _user_id: userId,
        _amount: refund,
        _reason: "image_generation_refund",
      });
      if (typeof refunded === "number") finalBalance = refunded;
    }

    if (generated.length === 0) {
      throw firstError instanceof Error ? firstError : new Error("Falha ao gerar imagens.");
    }

    return { assets: generated, balance: finalBalance, cost: cost - refund };
  });

// ============ VIDEO GENERATION (Lovable AI Gateway — Veo 3.1) ============
const VIDEO_MODEL_ID = "google/veo-3.1-fast";

const StartVideoSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  style: z.string().min(1),
  format: z.enum(["reels", "tiktok", "facebook", "stories", "shorts"]),
  duration: z.number().int().refine((d) => [8, 10, 15, 30].includes(d), "Duração inválida.").default(8),
  objective: z.string().max(120).optional(),
  people: z.enum(["none", "man", "woman", "couple", "group", "hands"]).default("none"),
  hook: z.enum(["none", "problem_solution", "before_after", "social_proof", "scarcity", "curiosity", "aspiration"]).default("none"),
  notes: z.string().max(1200).optional(),
  // Aceita valores antigos (`pt`, `male_pt`) e novos (`pt-PT`).
  captions: z.string().default("none"),
  captionsLocale: z.string().optional(),
  captionText: z.string().max(300).optional(),
  narration: z.string().default("none"),
  narrationLocale: z.string().optional(),
  narrationScript: z.string().max(800).optional(),
  music: z.enum(["none", "cinematic", "upbeat", "elegant", "epic", "chill", "corporate"]).default("none"),
  avatarId: z.string().uuid().nullable().optional(),
  avatarAction: z.enum(["hold", "use", "talk", "unboxing", "pose"]).optional(),
  /** Força geração encadeada (máxima consistência) mesmo sem pessoas. */
  maxConsistency: z.boolean().default(false),
});


function aspectFromFormat(fmt: string): "16:9" | "9:16" | "1:1" {
  if (fmt === "facebook") return "1:1";
  return "9:16";
}

type VideoSegment = {
  index: number;
  duration: number;
  interaction_id: string;
  status: "queued" | "pending" | "ready" | "failed";
  storage_path?: string;
  url?: string;
  error?: string;
  retried?: boolean;
};

type VideoMeta = {
  status?: string;
  interaction_id?: string;
  operation?: string;
  segments?: VideoSegment[];
  prompt?: string;
  aspect?: string;
  duration?: number;
  multi_segment?: boolean;
  strategy?: "sequential" | "parallel" | "extend";
  strategy_reason?: string;
  requirements?: {
    narration: boolean;
    captions: boolean;
    music: boolean;
    hasPeople: boolean;
  };
  qc?: unknown;
  auto_retry_count?: number;
  captions_locale?: string | null;
  /** Falas de cada parte (vídeos longos): cada parte diz só a sua, sem repetir. */
  narration_parts?: string[] | null;
  caption_job?: { requestId: string; statusUrl: string; responseUrl: string } | null;
  caption_done?: boolean;
  partial?: boolean;
  error?: string;
};

/** Pedido ao fal.ai para queimar legendas a partir do áudio (texto certo, palavra a palavra). */
function captionInput(videoUrl: string, locale: string): Record<string, unknown> {
  const language = locale.toLowerCase().split(/[-_]/)[0] || "pt";
  return {
    video_url: videoUrl,
    language,
    font_name: "Montserrat",
    font_weight: "black",
    font_size: 54,
    font_color: "white",
    highlight_color: "yellow",
    stroke_color: "black",
    stroke_width: 4,
    words_per_subtitle: 3,
    position: "bottom",
    enable_animation: true,
  };
}

/** Prompt final de um segmento, com a cláusula de continuidade correcta. */
function segmentPrompt(base: string, index: number, total: number, seconds: number, strategy: "sequential" | "parallel"): string {
  if (total <= 1) return `${base}. Total length about ${seconds}s.`;
  const position =
    index === 0
      ? "Open the scene and establish the subject and environment."
      : index === total - 1
        ? "Close the scene naturally, resolving the motion started in the previous part and landing on a clean hero frame."
        : "Continue the exact motion and action from the previous part with no visual reset.";
  const chain =
    strategy === "sequential"
      ? " This part is generated AFTER the previous one: the first frame of this part must look like a direct continuation of the last frame of the previous part (same framing logic, same subject position, same lighting, same wardrobe and same props)."
      : "";
  return `${base}. This is part ${index + 1} of ${total} of ONE single continuous cinematic scene — identical subject, wardrobe, props, environment, lighting and camera language across all parts. ${position}${chain} This part lasts about ${seconds}s.`;
}


async function startSegmentJob(
  prompt: string,
  aspect: "9:16" | "1:1" | "16:9",
  seconds: number,
  refs: { bytes: Uint8Array; mime: string }[] = [],
  extendFrom?: string,
): Promise<string> {
  const { startVideoJob } = await import("./studio-video.server");
  return startVideoJob({ prompt, aspect, seconds, ref: refs[0] ?? null, extraRefs: refs.slice(1), extendFrom });
}

/** Divide o guião pelas partes do vídeo, proporcional à duração de cada uma, cortando de preferência no fim de frases. */
export function splitScript(script: string, durations: number[]): string[] {
  const words = script.trim().split(/\s+/).filter(Boolean);
  if (durations.length <= 1 || words.length === 0) return [words.join(" ")];
  const total = durations.reduce((a, b) => a + b, 0);
  const parts: string[] = [];
  let start = 0;
  let acc = 0;
  for (let i = 0; i < durations.length; i++) {
    if (i === durations.length - 1) {
      parts.push(words.slice(start).join(" "));
      break;
    }
    acc += durations[i];
    const target = Math.round((acc / total) * words.length);
    // procura o fim de frase mais próximo (até 4 palavras para cada lado)
    let cut = Math.min(Math.max(target, start + 1), words.length);
    let best = -1;
    for (let d = 0; d <= 4 && best < 0; d++) {
      for (const c of [cut + d, cut - d]) {
        if (c > start && c < words.length && /[.!?…]$/.test(words[c - 1])) { best = c; break; }
      }
    }
    if (best < 0) for (let d = 0; d <= 3 && best < 0; d++) {
      for (const c of [cut + d, cut - d]) {
        if (c > start && c < words.length && /[,;:]$/.test(words[c - 1])) { best = c; break; }
      }
    }
    cut = best > 0 ? best : cut;
    parts.push(words.slice(start, cut).join(" "));
    start = cut;
  }
  return parts;
}

/** Fala obrigatória de uma parte (vídeos longos). */
function partSpeech(parts: string[] | null | undefined, index: number): string {
  if (!parts || parts.length <= 1) return "";
  const line = parts[index]?.trim();
  if (!line) return " In this part the person does not say anything new: no speech, only natural gestures and ambient sound.";
  return ` SPOKEN LINES FOR THIS PART ONLY: the voice says exactly "${line}" — word for word, once, clearly, and nothing else. Do not repeat or rephrase anything said in other parts, do not continue talking after this line, and never cut a word in the middle.`;
}

/** Instrução para continuar o vídeo (parte 2, 3…). */
function extendPrompt(base: string, index: number, total: number, speech = ""): string {
  const position =
    index === total - 1
      ? "This is the final part: close the scene naturally, with the person still in frame showing the product (no cut to a separate product shot)."
      : "Keep the action going; the video will be continued again afterwards.";
  const take = " One continuous take: no cuts, no jump to a close-up, no change of camera angle or framing.";
  return `${position}${take} Continuity is critical: start exactly where the previous part ended, with the same person and the product in exactly the same place and state (held in the same hand, or worn the same way). The product never appears, disappears, jumps or changes between frames. Movements stay slow and simple; hands never pass through clothing or objects, and garments are not zipped, unzipped or buttoned. No captions or on-screen text. Original brief, for context only (keep the same people, product, language and voice): ${base}.${speech}`;
}


export const startVideoGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => StartVideoSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const [brandRes, productRes] = await Promise.all([
      supabase.from("mm_studio_brand").select("*").eq("user_id", userId).maybeSingle(),
      data.productId
        ? supabase.from("mm_studio_products").select("*").eq("id", data.productId).eq("user_id", userId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const brand = brandRes.data as { brand_name?: string; tone?: string; audience?: string; description?: string } | null;
    const product = productRes.data as { name?: string; category?: string; notes?: string; photos?: string[] } | null;

    // Fotos do produto como referência visual (âncora de consistência).
    const refs: { bytes: Uint8Array; mime: string }[] = [];
    const videoPhotos = (product?.photos ?? []).slice(0, 3);
    for (const url of videoPhotos) {
      try {
        refs.push(await fetchAsBytes(url, supabase as unknown as StorageClient));
      } catch (e) {
        console.warn("[studio] product photo not loaded:", (e as Error).message);
      }
    }
    console.info(`[studio] video refs: ${refs.length}/${videoPhotos.length}`);
    if (videoPhotos.length > 0 && refs.length === 0) {
      throw new Error("Não consegui abrir as fotos deste produto. Volta a carregar a foto em Produtos e tenta outra vez (não gastaste créditos).");
    }
    // Avatar: o produto (1.ª foto) + o retrato do avatar seguem juntos como referências.
    const avatar = data.avatarId ? await loadAvatarRef(supabase, userId, data.avatarId) : null;
    const avatarGender = (avatar?.description ?? "").startsWith("a man") ? "man" : "woman";
    const cast = (avatar ? avatarGender : data.people) as PeoplePreset;

    const segments = videoSegments(data.duration);
    const multi = segments.length > 1;
    const totalCost = videoCost(data.duration);
    const aspect = aspectFromFormat(data.format);

    // ---- idiomas (pt-PT ≠ pt-BR) ----
    const captionLocale = normalizeLegacyLocale(data.captionsLocale ?? data.captions);
    const narrationVoice = normalizeLegacyVoice(data.narration);
    const narrationLocale = narrationVoice
      ? normalizeLegacyLocale(data.narrationLocale ?? data.narration) ?? captionLocale ?? "pt-PT"
      : null;

    // ---- guião de narração garantido ----
    let narrationScript = data.narrationScript?.trim() || "";
    if (narrationVoice && narrationLocale && !narrationScript) {
      const { generateNarrationScript } = await import("./studio-qc.server");
      narrationScript =
        (await generateNarrationScript({
          localeDirective: localeDirective(narrationLocale),
          duration: data.duration,
          objective: data.objective,
          brand,
          product,
          notes: data.notes,
        })) ?? "";
    }

    const narrationParts = narrationScript && multi ? splitScript(narrationScript, segments) : null;

    // ---- bíblia de consistência ----
    const { generateConsistencyLock } = await import("./studio-qc.server");
    const lock = await generateConsistencyLock({
      people: cast,
      style: data.style,
      objective: data.objective,
      notes: data.notes,
      brand,
      product,
    });
    const consistency = consistencyBlock(lock);

    // ---- requisitos obrigatórios ----
    const hardRequirements: string[] = [];
    if (narrationVoice && narrationLocale) {
      const voice = VOICE_GENDERS.find((v) => v.id === narrationVoice)?.directive ?? "premium voice-over";
      hardRequirements.push(
        `MANDATORY spoken voice-over: a ${voice} speaking ${localeDirective(narrationLocale)} Audio must be clearly audible, well mixed and perfectly synced with the picture.${
          narrationScript
            ? multi
              ? " The script is split across the parts of the video: each part says ONLY the lines given for that part, so the whole video says the script exactly once, without repetitions."
              : ` The voice-over MUST say exactly this script: "${narrationScript}"`
            : ""
        }`,
      );
    } else {
      hardRequirements.push("No narration — ambient/diegetic sound only, no spoken words.");
    }
    // As legendas já não são desenhadas pelo modelo de vídeo (escrevia português errado):
    // o vídeo sai limpo e as legendas são queimadas depois, a partir do áudio.
    hardRequirements.push("No captions, no subtitles and no on-screen text of any kind (captions are added afterwards in post-production).");
    if (data.music !== "none") {
      hardRequirements.push(
        `MANDATORY ${data.music} background music bed, mixed clearly under the voice-over, dynamic build matched to the edit.`,
      );
    }
    if (refs.length > 0) {
      hardRequirements.push(
        avatar
          ? "The FIRST attached image defines the EXACT hero product: identical shape, colours, label, typography, packaging and proportions in every frame. Never invent a different product."
          : "The attached reference image(s) define the EXACT hero product: identical shape, colours, label, typography, packaging and proportions in every frame. Never invent a different product.",
      );
    }
    const wearable = isWearableProduct(product);
    if (cast && cast !== "none") hardRequirements.push(physicalRealismRequirement(wearable));
    if (avatar) {
      const { AVATAR_ACTIONS } = await import("./studio-config");
      const pickedAction = AVATAR_ACTIONS.find((a) => a.id === (data.avatarAction ?? "hold"))?.en ?? AVATAR_ACTIONS[0].en;
      // Roupa/calçado: segurar ou "usar" levava a pessoa a mexer no fecho (e o fecho não fechava).
      const action = wearable && data.avatarAction !== "unboxing" ? WEARABLE_ACTION : pickedAction;
      refs.splice(1);
      refs.push(avatar.ref);
      hardRequirements.push(
        `MANDATORY cast: exactly one person, the one in the ${refs.length > 1 ? "SECOND" : "attached"} reference image — same face, hair colour and style, skin tone and body type in every frame (${avatar.description}). The person ${action}.`,
      );
    }

    const conversionBase = buildVideoPrompt({
      style: data.style as VideoStyle,
      format: data.format as VideoFormat,
      duration: data.duration,
      objective: data.objective ?? "high-conversion product ad",
      people: cast,
      hook: data.hook as ConversionHook,
      brand: brand as BrandDna,
      product: product as ProductCtx,
      hardRequirements,
      consistency,
    });

    const basePrompt = [
      conversionBase,
      product?.notes ? `Product notes: ${product.notes}` : null,
      brand?.description ? `Brand context: ${brand.description}` : null,
      data.notes ? `Extra direction: ${data.notes}` : null,
    ]
      .filter(Boolean)
      .join(". ");

    const picked = pickContinuityStrategy({
      people: cast,
      objective: data.objective,
      hook: data.hook as ConversionHook,
      force: data.maxConsistency,
      segments: segments.length,
    });
    // Vídeos longos: o Gemini continua o mesmo vídeo (um só ficheiro, sem junções).
    const strategy: "sequential" | "parallel" | "extend" = multi ? "extend" : picked.strategy;
    const reason = multi ? "gemini_extend_single_file" : picked.reason;

    // Débito total antecipado
    await assertAiBudget(totalCost);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: totalCost,
      _reason: multi ? `video_generation_${segments.length}x` : "video_generation",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) {
        throw new Error("Créditos insuficientes para gerar vídeo.");
      }
      throw new Error(spendErr.message);
    }

    // Sequencial: arranca só o primeiro; os seguintes são encadeados no poll.
    let segArr: VideoSegment[] = [];
    try {
      if (strategy === "sequential" || strategy === "extend") {
        const firstId = await startSegmentJob(
          strategy === "extend"
            ? `${basePrompt}. This first part lasts ${segments[0]}s; the video will be continued afterwards, so do not end the scene yet. One continuous take: no cuts, no jump to a close-up, no change of camera angle or framing.${partSpeech(narrationParts, 0)}`
            : segmentPrompt(basePrompt, 0, segments.length, segments[0], strategy),
          aspect,
          segments[0],
          refs,
        );
        segArr = segments.map((secs, i) => ({
          index: i,
          duration: secs,
          interaction_id: i === 0 ? firstId : "",
          status: i === 0 ? "pending" : "queued",
        }));
      } else {
        const ids = await Promise.all(
          segments.map((secs, i) =>
            startSegmentJob(segmentPrompt(basePrompt, i, segments.length, secs, strategy), aspect, secs, refs),
          ),
        );

        segArr = segments.map((secs, i) => ({
          index: i,
          duration: secs,
          interaction_id: ids[i],
          status: "pending",
        }));
      }
    } catch (err) {
      await supabase.rpc("mm_studio_refund_credits", {
        _user_id: userId,
        _amount: totalCost,
        _reason: "video_generation_failed",
      });
      throw err;
    }

    const meta: VideoMeta = {
      status: "pending",
      interaction_id: segArr[0].interaction_id,
      segments: segArr,
      prompt: basePrompt,
      aspect,
      duration: data.duration,
      multi_segment: multi,
      strategy,
      strategy_reason: reason,
      requirements: {
        narration: Boolean(narrationVoice && narrationLocale),
        captions: false, // acrescentadas depois, fora do modelo de vídeo
        music: data.music !== "none",
        hasPeople: data.people !== "none" || Boolean(avatar),
      },
      auto_retry_count: 0,
    };

    const { data: asset, error: aErr } = await supabase
      .from("mm_studio_assets")
      .insert({
        user_id: userId,
        kind: "video",
        url: `pending://${segArr[0].interaction_id}`,
        format: data.format,
        style: data.style,
        product_id: data.productId ?? null,
        credits_used: totalCost,
        metadata: {
          ...meta,
          model: VIDEO_MODEL_ID,
          consistency_lock: lock ?? null,
          consistency_block: consistency,
          narration_locale: narrationLocale,
          narration_voice: narrationVoice,
          narration_script: narrationScript || null,
          narration_parts: narrationParts,
          captions_locale: captionLocale,
        } as never,

      })
      .select("id")
      .single();
    if (aErr) throw new Error(aErr.message);

    return {
      assetId: asset.id,
      operation: segArr[0].interaction_id,
      balance: newBal as number,
      strategy,
      strategyReason: reason,
    };
  });


// Descarrega o MP4 de um job concluído e guarda no storage do membro.
type SupabaseCtx = { storage: { from: (b: string) => { upload: (p: string, buf: Uint8Array, o: { contentType: string; upsert: boolean }) => Promise<{ error: { message: string } | null }>; createSignedUrl: (p: string, s: number) => Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }> } } };

async function materializeSegment(
  supabase: SupabaseCtx,
  userId: string,
  jobId: string,
): Promise<{ path: string; url: string }> {
  const { downloadVideoBytes } = await import("./studio-video.server");
  const { bytes, mime } = await downloadVideoBytes(jobId);
  const path = `${userId}/videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
  const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) throw new Error(up.error.message);
  const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
  return { path, url: signed.data.signedUrl };
}

async function pollSegment(jobId: string) {
  const { pollVideoJob } = await import("./studio-video.server");
  return pollVideoJob(jobId);
}


export const pollVideoGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ assetId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: asset, error } = await supabase
      .from("mm_studio_assets")
      .select("id, url, credits_used, metadata")
      .eq("id", data.assetId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!asset) throw new Error("Asset não encontrado.");

    const meta = (asset.metadata ?? {}) as VideoMeta & {
      consistency_lock?: ConsistencyLock | null;
    };
    const strategy: "sequential" | "parallel" | "extend" =
      meta.strategy === "sequential" || meta.strategy === "extend" ? meta.strategy : "parallel";
    const extendMode = strategy === "extend";
    const basePrompt = meta.prompt ?? "";
    const aspect = (meta.aspect as "9:16" | "1:1" | "16:9") ?? "9:16";

    const saveMeta = async (patch: Record<string, unknown>) => {
      await supabase
        .from("mm_studio_assets")
        .update({ metadata: { ...meta, ...patch } as never })
        .eq("id", asset.id);
    };

    if (meta.status === "ready") {
      return {
        status: "ready" as const,
        url: asset.url,
        urls: (meta.segments ?? []).map((s) => s.url).filter(Boolean) as string[],
        id: asset.id,
        qc: meta.qc ?? null,
      };
    }
    if (meta.status === "failed") {
      return { status: "failed" as const, id: asset.id, error: meta.error ?? "Geração falhou." };
    }

    if ((meta as { provider?: string }).provider === "fal_swap") {
      return pollPersonSwap(supabase, userId, asset as SwapAsset, meta as unknown as SwapMeta);
    }

    // Legacy: interação única sem array de segmentos
    let segs: VideoSegment[] = meta.segments ?? [];
    if (segs.length === 0) {
      const legacyId = meta.interaction_id ?? meta.operation;
      if (!legacyId) throw new Error("Interação em falta.");
      segs = [{ index: 0, duration: meta.duration ?? 8, interaction_id: legacyId, status: "pending" }];
    }

    // Poll de cada segmento activo
    let anyFailed = false;
    let failureMsg = "";
    for (const seg of segs) {
      if (seg.status !== "pending") continue;
      const op = await pollSegment(seg.interaction_id);
      if (op.status === "failed") {
        seg.status = "failed";
        seg.error = op.error?.message ?? "Falhou.";
        anyFailed = true;
        failureMsg = seg.error;
        continue;
      }
      if (op.status !== "completed") continue;
      if (extendMode && seg.index < segs.length - 1) {
        // Parte intermédia: o vídeo final já a inclui. Só se guarda se a cadeia partir.
        seg.status = "ready";
        continue;
      }
      try {
        const mat = await materializeSegment(supabase as unknown as SupabaseCtx, userId, seg.interaction_id);

        seg.status = "ready";
        seg.storage_path = mat.path;
        seg.url = mat.url;
      } catch (err) {
        seg.status = "failed";
        seg.error = err instanceof Error ? err.message : String(err);
        anyFailed = true;
        failureMsg = seg.error;
      }
    }

    // Cadeia sequencial: arrancar o próximo segmento quando o anterior fica pronto.
    if ((strategy === "sequential" || extendMode) && !anyFailed) {
      const next = segs.find((s) => s.status === "queued");
      const prevDone = next ? segs[next.index - 1]?.status === "ready" : false;
      if (next && prevDone) {
        try {
          next.interaction_id = extendMode
            ? await startSegmentJob(
                extendPrompt(basePrompt, next.index, segs.length, partSpeech(meta.narration_parts, next.index)),
                aspect,
                next.duration,
                [],
                segs[next.index - 1].interaction_id,
              )
            : await startSegmentJob(
                segmentPrompt(basePrompt, next.index, segs.length, next.duration, "sequential"),
                aspect,
                next.duration,
              );

          next.status = "pending";
        } catch (err) {
          next.status = "failed";
          next.error = err instanceof Error ? err.message : String(err);
          anyFailed = true;
          failureMsg = next.error;
        }
      }
    }

    if (anyFailed && extendMode) {
      // Cadeia de continuação partida: entrega o vídeo até onde chegou e devolve
      // os créditos da parte que falta.
      for (const q of segs.filter((s) => s.status === "queued")) {
        q.status = "failed";
        q.error = "Cadeia interrompida.";
      }
      const done = segs.filter((s) => s.status === "ready");
      const last = done[done.length - 1];
      const doneSecs = done.reduce((n, s) => n + s.duration, 0);
      const totalSecs = segs.reduce((n, s) => n + s.duration, 0) || 1;
      const paid = Number(asset.credits_used ?? 0);
      const refund = last ? Math.floor((paid * (totalSecs - doneSecs)) / totalSecs) : paid;
      if (refund > 0) {
        await supabase.rpc("mm_studio_refund_credits", {
          _user_id: userId,
          _amount: refund,
          _reason: "video_generation_failed_partial",
        });
      }
      if (!last) {
        await saveMeta({ segments: segs, status: "failed", error: failureMsg });
        return { status: "failed" as const, id: asset.id, error: failureMsg };
      }
      try {
        if (!last.url) {
          const mat = await materializeSegment(supabase as unknown as SupabaseCtx, userId, last.interaction_id);
          last.url = mat.url;
          last.storage_path = mat.path;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await saveMeta({ segments: segs, status: "failed", error: msg });
        return { status: "failed" as const, id: asset.id, error: msg };
      }
      await supabase
        .from("mm_studio_assets")
        .update({
          url: last.url ?? asset.url,
          thumb_url: last.url ?? null,
          metadata: { ...meta, segments: segs, status: "ready", partial: true } as never,
        })
        .eq("id", asset.id);
      return { status: "ready" as const, url: last.url ?? asset.url, urls: [last.url!], id: asset.id, partial: true, qc: null };
    }

    if (anyFailed) {
      const failedCount = segs.filter((s) => s.status === "failed").length;
      const queued = segs.filter((s) => s.status === "queued");
      // Cadeia partida: os segmentos por arrancar deixam de fazer sentido.
      for (const q of queued) {
        q.status = "failed";
        q.error = "Cadeia interrompida.";
      }
      const refund = (failedCount + queued.length) * STUDIO_COSTS.video;
      if (refund > 0) {
        await supabase.rpc("mm_studio_refund_credits", {
          _user_id: userId,
          _amount: refund,
          _reason: "video_generation_failed_partial",
        });
      }
      const readySegs = segs.filter((s) => s.status === "ready");
      const allDone = segs.every((s) => s.status !== "pending" && s.status !== "queued");
      if (allDone && readySegs.length === 0) {
        await saveMeta({ segments: segs, status: "failed", error: failureMsg });
        return { status: "failed" as const, id: asset.id, error: failureMsg };
      }
      if (allDone) {
        const first = readySegs[0];
        await supabase
          .from("mm_studio_assets")
          .update({
            url: first.url ?? asset.url,
            thumb_url: first.url ?? null,
            metadata: { ...meta, segments: segs, status: "ready", partial: true } as never,
          })
          .eq("id", asset.id);
        return {
          status: "ready" as const,
          url: first.url ?? asset.url,
          urls: readySegs.map((s) => s.url!).filter(Boolean),
          id: asset.id,
          partial: true,
          qc: null,
        };
      }
      await saveMeta({ segments: segs });
      return { status: "pending" as const, id: asset.id };
    }

    const allReady = segs.every((s) => s.status === "ready");
    if (!allReady) {
      await saveMeta({ segments: segs });
      return { status: "pending" as const, id: asset.id };
    }

    // ---------- Controlo de qualidade antes da entrega ----------
    let qcReport = meta.qc as { verdict?: string; checks?: unknown[]; badSegments?: number[] } | null | undefined;
    if (!qcReport) {
      const { runVideoQc, absorbedBudget } = await import("./studio-qc.server");
      const req = meta.requirements ?? { narration: false, captions: false, music: false, hasPeople: false };
      const report = await runVideoQc(
        segs.map((s) => s.url!).filter(Boolean),
        { ...req, expectedSegments: extendMode ? 1 : segs.length },
      );
      qcReport = report;

      const retries = meta.auto_retry_count ?? 0;
      const canRetry = !extendMode && report.verdict === "failed" && report.badSegments.length > 0 && retries < 1;

      if (canRetry) {
        const budget = await absorbedBudget(supabase as never);
        const cost = report.badSegments.length * STUDIO_COSTS.video;
        if (budget.allowed) {
          // Regenera automaticamente, sem custo para o membro.
          let restarted = 0;
          for (const idx of report.badSegments) {
            const seg = segs[idx];
            if (!seg) continue;
            try {
              seg.interaction_id = await startSegmentJob(
                `${segmentPrompt(basePrompt, idx, segs.length, seg.duration, strategy)} CRITICAL FIX PASS: the previous render was rejected by quality control for: ${report.checks
                  .filter((c) => !c.ok)
                  .map((c) => c.id)
                  .join(", ")}. Fix these issues while keeping everything else identical.`,
                aspect,
                seg.duration,
              );

              seg.status = "pending";
              seg.retried = true;
              seg.url = undefined;
              seg.storage_path = undefined;
              restarted++;
            } catch {
              // mantém o segmento existente se a regeneração não arrancar
            }
          }
          if (restarted > 0) {
            try {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              await supabaseAdmin.from("mm_studio_qc_log").insert({
                user_id: userId,
                asset_id: asset.id,
                verdict: report.verdict,
                reasons: report.checks.filter((c) => !c.ok).map((c) => c.id) as never,
                confidence: report.checks.filter((c) => !c.ok)[0]?.confidence ?? null,
                regenerated_segments: restarted,
                credits_absorbed: cost,
                report: report as never,
              } as never);

            } catch {
              // log é best-effort
            }
            await saveMeta({ segments: segs, auto_retry_count: retries + 1, qc: null, last_qc: report as never });
            return { status: "pending" as const, id: asset.id, autoFixing: true };
          }
        }
      }

      // Sem regeneração — regista o resultado do QC.
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("mm_studio_qc_log").insert({
          user_id: userId,
          asset_id: asset.id,
          verdict: report.verdict,
          reasons: report.checks.filter((c) => !c.ok).map((c) => c.id) as never,
          confidence: report.checks.filter((c) => !c.ok)[0]?.confidence ?? null,
          regenerated_segments: 0,
          credits_absorbed: 0,
          report: report as never,
        } as never);

      } catch {
        // best-effort
      }
    }

    const first = extendMode ? segs[segs.length - 1] : segs[0];

    // ---------- Legendas (queimadas depois, com o texto certo do áudio) ----------
    const captionLocale = meta.captions_locale ?? null;
    const singleVideo = extendMode || segs.length === 1;
    if (captionLocale && singleVideo && first.url && !meta.caption_done) {
      const { falSubmit, falStatus, falResult, falDownload, FAL_MODELS } = await import("./fal.server");
      try {
        if (!meta.caption_job) {
          const job = await falSubmit(FAL_MODELS.subtitles, captionInput(first.url, captionLocale));
          await saveMeta({ segments: segs, qc: qcReport as never, caption_job: job });
          return { status: "pending" as const, id: asset.id };
        }
        const st = await falStatus(meta.caption_job);
        if (st.state === "pending") {
          await saveMeta({ segments: segs, qc: qcReport as never });
          return { status: "pending" as const, id: asset.id };
        }
        if (st.state === "completed") {
          const res = await falResult<{ video?: { url?: string } }>(meta.caption_job);
          if (res.video?.url) {
            const bytes = await falDownload(res.video.url);
            const path = `${userId}/videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
            const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "video/mp4", upsert: false });
            if (!up.error) {
              const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
              if (signed.data) {
                first.url = signed.data.signedUrl;
                first.storage_path = path;
              }
            }
          }
        }
      } catch {
        // Sem legendas é melhor do que sem vídeo: entrega o vídeo limpo.
      }
      meta.caption_done = true;
    }

    await supabase
      .from("mm_studio_assets")
      .update({
        url: first.url ?? asset.url,
        thumb_url: first.url ?? null,
        metadata: { ...meta, segments: segs, status: "ready", qc: qcReport as never } as never,
      })
      .eq("id", asset.id);

    return {
      status: "ready" as const,
      url: first.url ?? asset.url,
      urls: segs.map((s) => s.url!).filter(Boolean),
      id: asset.id,
      qc: qcReport ?? null,
    };
  });



// ============ LOGO GENERATION ============
const GenerateLogosSchema = z.object({
  brandName: z.string().min(1).max(60),
  tagline: z.string().max(80).optional(),
  industry: z.string().max(120).optional(),
  style: z.enum([
    "monograma", "wordmark", "emblema", "minimalista", "luxo",
    "geometrico", "organico", "tech", "vintage", "mascote",
  ]),
  layout: z.enum(["icone", "horizontal", "vertical"]).default("horizontal"),
  background: z.enum(["branco", "preto", "transparente"]).default("branco"),
  palette: z.enum(["marca", "mono_preto", "mono_branco", "ouro", "livre"]).default("marca"),
  notes: z.string().max(600).optional(),
});

export const generateLogos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => GenerateLogosSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { buildLogoPrompt, LOGO_VARIANTS, LOGO_COST_PER_VARIANT } = await import("./studio-logo");
    const cost = LOGO_VARIANTS * LOGO_COST_PER_VARIANT;

    const { data: brandRow } = await supabase
      .from("mm_studio_brand")
      .select("colors")
      .eq("user_id", userId)
      .maybeSingle();
    const rawColors = (brandRow?.colors as unknown) ?? [];
    const colors = Array.isArray(rawColors) ? rawColors.map(String).slice(0, 6) : [];

    await assertAiBudget(cost);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: cost,
      _reason: "logo_generation",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) {
        throw new Error("Créditos insuficientes. Compra mais créditos para continuar.");
      }
      throw new Error(spendErr.message);
    }

    const basePrompt = buildLogoPrompt({
      brandName: data.brandName,
      tagline: data.tagline,
      industry: data.industry,
      style: data.style,
      layout: data.layout,
      background: data.background,
      palette: data.palette,
      colors,
      notes: data.notes,
    });

    const directions = [
      "Variation A: the most iconic, reduced and confident interpretation.",
      "Variation B: a distinctly different construction — rethink the symbol geometry and proportions.",
      "Variation C: a bolder, more expressive interpretation while staying premium and timeless.",
    ];

    const generateOne = async (i: number) => {
      const b64 = await callImageModel(`${basePrompt} ${directions[i] ?? ""}`.trim(), "1024x1024");
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const path = `${userId}/logos/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.png`;
      const up = await supabase.storage.from(BUCKET).upload(path, bytes, {
        contentType: "image/png",
        upsert: false,
      });
      if (up.error) throw new Error(up.error.message);
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
      const url = signed.data.signedUrl;
      const { data: asset, error: aErr } = await supabase
        .from("mm_studio_assets")
        .insert({
          user_id: userId,
          kind: "image",
          url,
          thumb_url: url,
          format: "logo",
          style: data.style,
          credits_used: LOGO_COST_PER_VARIANT,
          metadata: {
            prompt: basePrompt,
            kind: "logo",
            brand_name: data.brandName,
            layout: data.layout,
            background: data.background,
            palette: data.palette,
            size: "1024x1024",
            model: OPENAI_IMAGE_MODEL,
            storage_path: path,
          },
        })
        .select("id, url")
        .single();
      if (aErr) throw new Error(aErr.message);
      return { id: asset.id, url: asset.url };
    };

    const results = await Promise.allSettled(
      Array.from({ length: LOGO_VARIANTS }, (_, i) => generateOne(i)),
    );
    const generated: { id: string; url: string }[] = [];
    let firstError: unknown = null;
    for (const r of results) {
      if (r.status === "fulfilled") generated.push(r.value);
      else if (!firstError) firstError = r.reason;
    }

    const refund = (LOGO_VARIANTS - generated.length) * LOGO_COST_PER_VARIANT;
    let finalBalance = newBal as number;
    if (refund > 0) {
      const { data: refunded } = await supabase.rpc("mm_studio_refund_credits", {
        _user_id: userId,
        _amount: refund,
        _reason: "logo_generation_refund",
      });
      if (typeof refunded === "number") finalBalance = refunded;
    }

    if (generated.length === 0) {
      throw firstError instanceof Error ? firstError : new Error("Falha ao gerar logotipos.");
    }

    return { assets: generated, balance: finalBalance, cost: cost - refund };
  });

/** Gera mockups / banners a partir de um logotipo já criado. */
export const generateLogoApplications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        logoUrl: z.string().url().max(2000),
        applications: z.array(z.string().min(1)).min(1).max(6),
        brandName: z.string().min(1).max(60),
        notes: z.string().max(600).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { buildLogoApplicationPrompt, LOGO_APPLICATIONS, LOGO_APPLICATION_COST } = await import("./studio-logo");

    const picked = data.applications
      .map((id) => LOGO_APPLICATIONS.find((a) => a.id === id))
      .filter((a): a is (typeof LOGO_APPLICATIONS)[number] => Boolean(a));
    if (picked.length === 0) throw new Error("Escolhe pelo menos uma aplicação.");

    const cost = picked.length * LOGO_APPLICATION_COST;

    const { data: brandRow } = await supabase
      .from("mm_studio_brand")
      .select("colors")
      .eq("user_id", userId)
      .maybeSingle();
    const rawColors = (brandRow?.colors as unknown) ?? [];
    const colors = Array.isArray(rawColors) ? rawColors.map(String).slice(0, 6) : [];

    // O logo tem de estar no nosso armazenamento (protege contra SSRF).
    const logoRef = await fetchAsBytes(data.logoUrl);

    await assertAiBudget(cost);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: cost,
      _reason: "logo_applications",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) {
        throw new Error("Créditos insuficientes. Compra mais créditos para continuar.");
      }
      throw new Error(spendErr.message);
    }

    const generateOne = async (app: (typeof LOGO_APPLICATIONS)[number]) => {
      const prompt = buildLogoApplicationPrompt({
        application: app.id,
        brandName: data.brandName,
        colors,
        notes: data.notes,
      });
      const b64 = await callImageModel(prompt, app.size, [logoRef]);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const path = `${userId}/logos/apps/${Date.now()}-${app.id}-${Math.random().toString(36).slice(2, 8)}.png`;
      const up = await supabase.storage.from(BUCKET).upload(path, bytes, {
        contentType: "image/png",
        upsert: false,
      });
      if (up.error) throw new Error(up.error.message);
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
      const url = signed.data.signedUrl;
      const { data: asset, error: aErr } = await supabase
        .from("mm_studio_assets")
        .insert({
          user_id: userId,
          kind: "image",
          url,
          thumb_url: url,
          format: `logo_${app.id}`,
          style: "branding",
          credits_used: LOGO_APPLICATION_COST,
          metadata: {
            prompt,
            kind: "logo_application",
            application: app.id,
            brand_name: data.brandName,
            size: app.size,
            storage_path: path,
          },
        })
        .select("id, url")
        .single();
      if (aErr) throw new Error(aErr.message);
      return { id: asset.id, url: asset.url, application: app.id, label: app.label };
    };

    const results = await Promise.allSettled(picked.map(generateOne));
    const generated: { id: string; url: string; application: string; label: string }[] = [];
    let firstError: unknown = null;
    for (const r of results) {
      if (r.status === "fulfilled") generated.push(r.value);
      else if (!firstError) firstError = r.reason;
    }

    const refund = (picked.length - generated.length) * LOGO_APPLICATION_COST;
    let finalBalance = newBal as number;
    if (refund > 0) {
      const { data: refunded } = await supabase.rpc("mm_studio_refund_credits", {
        _user_id: userId,
        _amount: refund,
        _reason: "logo_applications_refund",
      });
      if (typeof refunded === "number") finalBalance = refunded;
    }

    if (generated.length === 0) {
      throw firstError instanceof Error ? firstError : new Error("Falha ao gerar aplicações.");
    }

    return { assets: generated, balance: finalBalance, cost: cost - refund };
  });

/** Guarda um logotipo gerado como logo oficial do Brand DNA. */

export const setBrandLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ url: z.string().url().max(2000) }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("mm_studio_brand")
      .upsert({ user_id: userId, logo_url: data.url }, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });


// ============ ASSETS ============
export const listAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ kind: z.enum(["image", "video", "all"]).default("all") }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let query = supabase
      .from("mm_studio_assets")
      .select("*")
      .eq("user_id", userId)
      .or("format.is.null,format.not.like.avatar%")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.kind !== "all") query = query.eq("kind", data.kind);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const listLogoHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: rows, error } = await supabase
      .from("mm_studio_assets")
      .select("id, url, format, created_at, metadata")
      .eq("user_id", userId)
      .like("format", "logo%")
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => {
      const meta = (r.metadata ?? {}) as { kind?: string; application?: string; brand_name?: string };
      return {
        id: r.id as string,
        url: r.url as string,
        format: (r.format ?? "logo") as string,
        createdAt: r.created_at as string,
        isApplication: meta.kind === "logo_application",
        application: meta.application ?? null,
        brandName: meta.brand_name ?? null,
      };
    });
  });



export const deleteAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: asset } = await supabase.from("mm_studio_assets").select("metadata").eq("id", data.id).eq("user_id", userId).maybeSingle();
    const path = (asset?.metadata as { storage_path?: string } | null)?.storage_path;
    if (path) await supabase.storage.from(BUCKET).remove([path]);
    const { error } = await supabase.from("mm_studio_assets").delete().eq("id", data.id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ THUMBNAIL BUILDER ============
const GenerateThumbnailsSchema = z.object({
  youtubeUrl: z.string().max(400).optional(),
  headline: z.string().max(60).optional(),
  topic: z.string().max(300).optional(),
  style: z.enum(["mrbeast", "premium", "documentario", "podcast", "tutorial", "minimal"]).default("mrbeast"),
  notes: z.string().max(400).optional(),
});

export const generateThumbnails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => GenerateThumbnailsSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const {
      buildThumbnailPrompt,
      parseYouTubeId,
      THUMB_VARIANTS,
      THUMB_COST_PER_VARIANT,
      THUMB_SIZE,
      THUMB_VARIANT_DIRECTIONS,
    } = await import("./thumbnail-config");

    let videoTitle = "";
    let channel = "";
    const videoId = data.youtubeUrl ? parseYouTubeId(data.youtubeUrl) : null;
    if (data.youtubeUrl && !videoId) {
      throw new Error("Link do YouTube inválido. Cola o URL completo do vídeo.");
    }
    if (videoId) {
      try {
        const res = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
        );
        if (res.ok) {
          const j = (await res.json()) as { title?: string; author_name?: string };
          videoTitle = String(j.title ?? "").slice(0, 200);
          channel = String(j.author_name ?? "").slice(0, 80);
        }
      } catch {
        /* metadados opcionais */
      }
    }

    // Frame real do vídeo — é isto que dá thumbnails com a pessoa certa.
    let frame: { bytes: Uint8Array; mime: string } | null = null;
    if (videoId) {
      for (const name of ["maxresdefault.jpg", "sddefault.jpg", "hqdefault.jpg"]) {
        try {
          const r = await fetch(`https://i.ytimg.com/vi/${videoId}/${name}`);
          if (!r.ok) continue;
          const buf = new Uint8Array(await r.arrayBuffer());
          // O placeholder cinzento do YouTube é minúsculo — ignora-o.
          if (buf.byteLength < 8000) continue;
          frame = { bytes: buf, mime: r.headers.get("content-type")?.split(";")[0] || "image/jpeg" };
          break;
        } catch {
          /* tenta a próxima resolução */
        }
      }
    }

    const topic = (data.topic?.trim() || videoTitle || "").trim();
    if (!topic && !data.headline?.trim()) {
      throw new Error("Cola o link do vídeo ou descreve o tema para gerarmos a thumbnail.");
    }

    // Headline: usa a do utilizador ou deixa a IA escrever a melhor.
    let headline = data.headline?.trim() ?? "";
    if (!headline) {
      const key = process.env.LOVABLE_API_KEY;
      if (!key) throw new Error("IA indisponível para escrever o texto da thumbnail.");
      const { generateText } = await import("ai");
      const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
      const gateway = createLovableAiGatewayProvider(key);
      const { text } = await generateText({
        model: gateway("google/gemini-3.6-flash"),
        system: [
          "És copywriter de thumbnails de YouTube em português de Portugal.",
          "Devolves APENAS o texto da thumbnail: 2 a 4 palavras, maiúsculas, alto impacto, sem emojis, sem aspas, sem pontuação final.",
          "Nunca prometas resultados garantidos.",
        ].join(" "),
        prompt: `Título do vídeo: ${topic}${channel ? `\nCanal: ${channel}` : ""}`,
      });
      headline = text
        .replace(/["'`]/g, "")
        .split("\n")[0]
        .trim()
        .slice(0, 40)
        .toUpperCase();
      if (!headline) headline = topic.slice(0, 32).toUpperCase();
    }

    const cost = THUMB_VARIANTS * THUMB_COST_PER_VARIANT;
    await assertAiBudget(cost);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: cost,
      _reason: "thumbnail_generation",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) {
        throw new Error("Créditos insuficientes. Compra mais créditos para continuar.");
      }
      throw new Error(spendErr.message);
    }

    const generateOne = async (i: number) => {
      const prompt = buildThumbnailPrompt(
        { style: data.style, headline, topic: topic || headline, channel, notes: data.notes },
        THUMB_VARIANT_DIRECTIONS[i] ?? "",
        Boolean(frame),
      );
      // Com frame do vídeo, o motor de edição do Gemini preserva a identidade
      // muito melhor; sem frame, mantemos o gerador principal.
      let b64: string;
      if (frame) {
        try {
          b64 = await callGeminiImageModel(prompt, [frame], { safetySuffix: false, size: THUMB_SIZE });
        } catch {
          b64 = await callImageModel(prompt, THUMB_SIZE, [frame]);
        }
      } else {
        b64 = await callImageModel(prompt, THUMB_SIZE);
      }

      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const path = `${userId}/thumbnails/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.png`;
      const up = await supabase.storage.from(BUCKET).upload(path, bytes, {
        contentType: "image/png",
        upsert: false,
      });
      if (up.error) throw new Error(up.error.message);
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
      const url = signed.data.signedUrl;
      const { data: asset, error: aErr } = await supabase
        .from("mm_studio_assets")
        .insert({
          user_id: userId,
          kind: "image",
          url,
          thumb_url: url,
          format: "thumbnail",
          style: data.style,
          credits_used: THUMB_COST_PER_VARIANT,
          metadata: {
            prompt,
            kind: "thumbnail",
            headline,
            topic,
            channel,
            youtube_id: videoId,
            size: THUMB_SIZE,
            model: OPENAI_IMAGE_MODEL,
            storage_path: path,
          },
        })
        .select("id, url")
        .single();
      if (aErr) throw new Error(aErr.message);
      return { id: asset.id as string, url: asset.url as string };
    };

    const results = await Promise.allSettled(
      Array.from({ length: THUMB_VARIANTS }, (_, i) => generateOne(i)),
    );
    const generated: { id: string; url: string }[] = [];
    let firstError: unknown = null;
    for (const r of results) {
      if (r.status === "fulfilled") generated.push(r.value);
      else if (!firstError) firstError = r.reason;
    }

    const refund = (THUMB_VARIANTS - generated.length) * THUMB_COST_PER_VARIANT;
    let finalBalance = newBal as number;
    if (refund > 0) {
      const { data: refunded } = await supabase.rpc("mm_studio_refund_credits", {
        _user_id: userId,
        _amount: refund,
        _reason: "thumbnail_generation_refund",
      });
      if (typeof refunded === "number") finalBalance = refunded;
    }

    if (generated.length === 0) {
      throw firstError instanceof Error ? firstError : new Error("Falha ao gerar thumbnails.");
    }

    return { assets: generated, headline, balance: finalBalance, cost: cost - refund };
  });

// ============ AVATARES ============

const AvatarTraitsSchema = z.object({
  gender: z.string().max(40),
  age: z.string().max(40),
  skin: z.string().max(40),
  hairColor: z.string().max(40),
  hairStyle: z.string().max(40),
  body: z.string().max(40),
  outfit: z.string().max(40),
  extra: z.string().max(400).optional(),
});

/** Cria 4 retratos candidatos de um avatar (características + foto de referência opcional). */
export const generateAvatarPortraits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ traits: AvatarTraitsSchema, refPhotoUrl: z.string().url().max(2000).nullable().optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { AVATAR_COST, AVATAR_PORTRAITS, describeAvatar } = await import("./studio-config");

    // Foto de referência primeiro: se falhar, paramos antes de gastar créditos.
    const refs: { bytes: Uint8Array; mime: string }[] = [];
    if (data.refPhotoUrl) {
      try {
        refs.push(await fetchAsBytes(data.refPhotoUrl, supabase as unknown as StorageClient));
      } catch (e) {
        console.warn("[studio] avatar ref not loaded:", (e as Error).message);
        throw new Error("Não consegui abrir a foto de referência. Envia-a outra vez (não gastaste créditos).");
      }
    }

    await assertAiBudget(AVATAR_COST);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: AVATAR_COST,
      _reason: "avatar_generation",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) {
        throw new Error("Créditos insuficientes. Compra mais créditos para continuar.");
      }
      throw new Error(spendErr.message);
    }

    const person = describeAvatar(data.traits);
    const base =
      `Photorealistic studio portrait of one fictional brand ambassador: ${person}. ` +
      "Waist-up, facing the camera, relaxed natural smile, soft key light, clean warm neutral backdrop, " +
      "sharp detail on face and hair, real skin texture, 85mm lens look. No text, no logos, no product.";
    const prompt = refs.length > 0
      ? `${base} Use the attached photo only as a look reference: match the hair colour and style, skin tone, body type and overall vibe, but create a new, fictional person (not the same identity).`
      : base;

    const variations = [
      "Slight three-quarter angle.",
      "Straight-on, confident expression.",
      "Head slightly tilted, friendly expression.",
      "Candid laugh, natural moment.",
    ];

    const results = await Promise.allSettled(
      Array.from({ length: AVATAR_PORTRAITS }).map(async (_, i) => {
        const b64 = await callImageModel(`${prompt} ${variations[i % variations.length]}`, "1024x1536", refs);
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const path = `${userId}/avatars/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.png`;
        const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "image/png", upsert: false });
        if (up.error) throw new Error(up.error.message);
        const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
        if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
        const { data: row, error } = await supabase
          .from("mm_studio_assets")
          .insert({
            user_id: userId,
            kind: "image",
            url: signed.data.signedUrl,
            thumb_url: signed.data.signedUrl,
            format: "avatar_candidate",
            credits_used: Math.round(AVATAR_COST / AVATAR_PORTRAITS),
            metadata: { storage_path: path, avatar_traits: data.traits, avatar_description: person, model: OPENAI_IMAGE_MODEL },
          })
          .select("id, url")
          .single();
        if (error) throw new Error(error.message);
        return { id: row.id as string, url: row.url as string };
      }),
    );

    const portraits = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = results.length - portraits.length;
    if (failed > 0) {
      const refund = Math.round((AVATAR_COST / AVATAR_PORTRAITS) * failed);
      await supabase.rpc("mm_studio_refund_credits", { _user_id: userId, _amount: refund, _reason: "avatar_generation_refund" });
      const first = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
      console.error("[studio] avatar portraits failed:", failed, String(first?.reason?.message ?? first?.reason ?? ""));
    }
    if (portraits.length === 0) throw new Error("Não foi possível criar os retratos agora. Tenta outra vez.");
    return { portraits, balance: newBal as number };
  });

/** Guarda um dos retratos como avatar com nome. */
export const saveAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(40) }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("mm_studio_assets")
      .select("id, metadata")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !row) throw new Error("Retrato não encontrado.");
    const meta = { ...((row.metadata ?? {}) as Record<string, unknown>), avatar_name: data.name };
    const { error: upErr } = await supabase
      .from("mm_studio_assets")
      .update({ format: "avatar", metadata: meta as never })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (upErr) throw new Error(upErr.message);
    return { ok: true };
  });

export type StudioAvatar = { id: string; name: string; url: string; description: string; traits: Record<string, string> | null; created_at: string };

export const listAvatars = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StudioAvatar[]> => {
    const { supabase, userId } = context;
    const { data: rows, error } = await supabase
      .from("mm_studio_assets")
      .select("id, url, metadata, created_at")
      .eq("user_id", userId)
      .eq("format", "avatar")
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => {
      const m = (r.metadata ?? {}) as { avatar_name?: string; avatar_description?: string; avatar_traits?: Record<string, string> };
      return {
        id: r.id as string,
        name: m.avatar_name ?? "Avatar",
        url: r.url as string,
        description: m.avatar_description ?? "",
        traits: m.avatar_traits ?? null,
        created_at: r.created_at as string,
      };
    });
  });

/** Carrega o avatar (retrato + descrição) para usar como referência numa foto ou vídeo. */
export async function loadAvatarRef(
  supabase: unknown,
  userId: string,
  avatarId: string,
): Promise<{ ref: { bytes: Uint8Array; mime: string }; description: string; name: string }> {
  const db = supabase as { from: (t: string) => any } & StorageClient;
  const { data: row } = await db
    .from("mm_studio_assets")
    .select("url, metadata")
    .eq("id", avatarId)
    .eq("user_id", userId)
    .eq("format", "avatar")
    .maybeSingle();
  if (!row) throw new Error("Avatar não encontrado.");
  const meta = (row.metadata ?? {}) as { avatar_name?: string; avatar_description?: string };
  try {
    const ref = await fetchAsBytes(row.url as string, db);
    return { ref, description: meta.avatar_description ?? "", name: meta.avatar_name ?? "Avatar" };
  } catch {
    throw new Error("Não consegui abrir o retrato do avatar. Tenta outra vez (não gastaste créditos).");
  }
}


// ============ TROCAR PESSOA / PRODUTO NUM VÍDEO DO MEMBRO (Kling via fal.ai) ============
// O Gemini não edita vídeos enviados a partir da Europa; o Kling (fal.ai) sim.

type FalJobRef = { requestId: string; statusUrl: string; responseUrl: string };
type SwapMeta = {
  provider: "fal_swap";
  status: "pending" | "ready" | "failed";
  stage: "prep" | "convert" | "swap" | "voice" | "merge" | "lipsync";
  convert_started?: number;
  job: FalJobRef;
  voice: string | null;
  duration: number;
  swap_video_url?: string;
  voice_failed?: boolean;
  lipsync_failed?: boolean;
  segments?: VideoSegment[];
  error?: string;
  raw_seconds?: number;
  notes?: string | null;
  source_url?: string;
};
type SwapAsset = { id: string; url: string | null; credits_used: number | null; metadata: unknown };

const StartPersonSwapSchema = z.object({
  videoPath: z.string().min(3).max(400),
  seconds: z.number().min(1).max(600),
  avatarId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  voice: z.string().max(40).default("keep"),
  notes: z.string().max(300).optional(),
});

function toDataUrl(ref: { bytes: Uint8Array; mime: string }): string {
  const mime = ref.mime.startsWith("image/") ? ref.mime : "image/jpeg";
  return `data:${mime};base64,${bytesToB64(ref.bytes)}`;
}

/** Fotos de referência (avatar/produto) e instrução da troca. Lança erro antes de gastar créditos. */
async function buildSwapRequest(
  supabase: any,
  db: StorageClient,
  userId: string,
  avatarId: string | null | undefined,
  productId: string | null | undefined,
  notes: string | null | undefined,
) {
    // Referências primeiro: se falharem, não se gastam créditos.
    const images: string[] = [];
    let personLine = "";
    let productLine = "";
    if (avatarId) {
      const avatar = await loadAvatarRef(supabase, userId, avatarId);
      images.push(toDataUrl(avatar.ref));
      personLine = `Replace the person in @Video1 with the person shown in @Image${images.length}${avatar.description ? ` (${avatar.description})` : ""}: same face, hair, skin tone and body. `;
    }
    let productName = "";
    if (productId) {
      const { data: product } = await supabase
        .from("mm_studio_products")
        .select("name, photos")
        .eq("id", productId)
        .eq("user_id", userId)
        .maybeSingle();
      const photo = ((product as { photos?: string[] } | null)?.photos ?? [])[0];
      if (!photo) throw new Error("Este produto não tem fotos. Adiciona uma foto primeiro (não gastaste créditos).");
      try {
        images.push(toDataUrl(await fetchAsBytes(photo, db)));
      } catch {
        throw new Error("Não consegui abrir a foto do produto. Tenta outra vez (não gastaste créditos).");
      }
      productName = (product as { name?: string } | null)?.name ?? "";
      productLine = `Replace the product the person holds or shows in @Video1 with the product in @Image${images.length}${productName ? ` (${productName})` : ""}: exact same shape, colours, label and size proportions. `;
    }
    const prompt = `${personLine}${productLine}Keep everything else from @Video1 identical: the gestures, hand movements, camera movement, framing, background, lighting and timing. The person keeps talking the whole time, with natural mouth and lip movements that follow the original speech exactly.${notes ? ` ${notes}` : ""}`;

  return { prompt, images, productName };
}

export const startPersonSwap = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => StartPersonSwapSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    assertSwapUnlocked(context.claims);
    if (!data.avatarId && !data.productId) throw new Error("Escolhe uma pessoa ou um produto para trocar.");
    if (!data.videoPath.startsWith(`${userId}/`) || data.videoPath.includes("..")) throw new Error("Vídeo inválido.");
    if (data.seconds > SWAP_MAX_SECONDS + 0.05) throw new Error(`O vídeo pode ter no máximo ${SWAP_MAX_SECONDS} segundos.`);
    if (data.seconds < SWAP_MIN_SECONDS) throw new Error(`O vídeo tem de ter pelo menos ${SWAP_MIN_SECONDS} segundos.`);
    const seconds = Math.max(SWAP_MIN_SECONDS, Math.min(SWAP_MAX_SECONDS, Math.floor(data.seconds)));
    const db = supabase as unknown as StorageClient;

    // Referências primeiro: se falharem, não se gastam créditos.
    const { prompt, images, productName } = await buildSwapRequest(supabase, db, userId, data.avatarId, data.productId, data.notes);

    const signed = await supabase.storage.from(BUCKET).createSignedUrl(data.videoPath, 60 * 60 * 24);
    if (signed.error || !signed.data) throw new Error("Não consegui abrir o teu vídeo. Envia-o outra vez.");

    const cost = personSwapCost(seconds);
    await assertAiBudget(cost);
    const { data: newBal, error: spendErr } = await supabase.rpc("mm_studio_spend_credits", {
      _user_id: userId,
      _amount: cost,
      _reason: "person_swap",
    });
    if (spendErr) {
      if (String(spendErr.message).includes("insufficient_credits")) throw new Error("Créditos insuficientes para trocar a pessoa.");
      throw new Error(spendErr.message);
    }

    const { falSubmit, FAL_MODELS } = await import("./fal.server");
    let job: FalJobRef;
    const stage: SwapMeta["stage"] = "prep";
    try {
      // 1.º passo: converter o vídeo para MP4 (H.264) com 1280 px de altura, que o editor abre sempre
      // (vídeos de iPhone em HEVC/MOV, ou pequenos demais, davam "Failed to load video").
      job = await falSubmit(FAL_MODELS.scale, { video_url: signed.data.signedUrl, height: 1280, codec: "libx264", crf: 20 });
      console.log("[swap] prep submitted", { seconds: data.seconds, request: job.requestId });
    } catch (e) {
      // Sem o vídeo preparado o editor recusa vídeos de iPhone: não avança (nada pago corre) e devolve os créditos.
      console.warn("[swap] prep submit failed, stopping", e instanceof Error ? e.message : e);
      await supabase.rpc("mm_studio_refund_credits", { _user_id: userId, _amount: cost, _reason: "person_swap_failed" });
      throw e instanceof Error ? e : new Error("Não consegui preparar o vídeo. Tenta daqui a pouco.");
    }

    const voice = SWAP_VOICES.find((v) => v.id === data.voice)?.voice ?? null;
    const meta: SwapMeta = { provider: "fal_swap", status: "pending", stage, job, voice, duration: seconds, raw_seconds: data.seconds, notes: data.notes ?? null, source_url: signed.data.signedUrl, segments: [] };
    const { data: asset, error: aErr } = await supabase
      .from("mm_studio_assets")
      .insert({
        user_id: userId,
        kind: "video",
        url: `pending://${job.requestId}`,
        format: "person_swap",
        product_id: data.productId ?? null,
        credits_used: cost,
        metadata: { ...meta, avatar_id: data.avatarId ?? null, swap_product_id: data.productId ?? null, source_path: data.videoPath, product_name: productName || null } as never,
      })
      .select("id")
      .single();
    if (aErr) throw new Error(aErr.message);
    return { assetId: asset.id, balance: newBal as number };
  });

async function submitSwap(
  falSubmit: (model: string, input: Record<string, unknown>) => Promise<FalJobRef>,
  models: { swapO3: string },
  videoUrl: string,
  prompt: string,
  images: string[],
  _rawSeconds: number,
  _seconds: number,
) {
  // Kling O3 Pro (escolhido pelo victor a 01/12: mais realista). Vídeos de 3 a 15 s, até 4 imagens.
  return falSubmit(models.swapO3, {
    prompt,
    video_url: videoUrl,
    image_urls: images.slice(0, 4),
    keep_audio: true,
  });
}

async function pollPersonSwap(supabase: unknown, userId: string, asset: SwapAsset, meta: SwapMeta) {
  const db = supabase as { from: (t: string) => any; rpc: (f: string, a: Record<string, unknown>) => Promise<unknown> };
  const { falStatus, falResult, falSubmit, falDownload, FAL_MODELS } = await import("./fal.server");
  const full = (asset.metadata ?? {}) as Record<string, unknown>;
  const save = async (patch: Partial<SwapMeta> & Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    await db.from("mm_studio_assets").update({ ...extra, metadata: { ...full, ...patch } as never }).eq("id", asset.id);
  };

  const finish = async (videoUrl: string, patch: Partial<SwapMeta> = {}) => {
    const bytes = await falDownload(videoUrl);
    const path = `${userId}/videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
    const store = supabase as unknown as SupabaseCtx;
    const up = await store.storage.from(BUCKET).upload(path, bytes, { contentType: "video/mp4", upsert: false });
    if (up.error) throw new Error(up.error.message);
    const signed = await store.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
    if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
    const url = signed.data.signedUrl;
    const segments: VideoSegment[] = [{ index: 0, duration: meta.duration, interaction_id: meta.job.requestId, status: "ready", url, storage_path: path }];
    await save({ ...patch, status: "ready", segments }, { url, thumb_url: url });
    return { status: "ready" as const, url, urls: [url], id: asset.id, qc: null };
  };

  const fail = async (message: string) => {
    const amount = Number(asset.credits_used ?? 0);
    if (amount > 0) await db.rpc("mm_studio_refund_credits", { _user_id: userId, _amount: amount, _reason: "person_swap_failed" });
    await save({ status: "failed", error: message });
    return { status: "failed" as const, id: asset.id, error: `${message} Os créditos foram devolvidos.` };
  };

  if (meta.stage === "convert") {
    // Outro pedido está a converter o vídeo; se demorar demais, desiste e devolve os créditos.
    if (Date.now() - Number(meta.convert_started ?? 0) > 5 * 60_000) return fail("A preparação do vídeo demorou demasiado.");
    return { status: "pending" as const, id: asset.id };
  }

  const st = await falStatus(meta.job);
  if (st.state === "pending") return { status: "pending" as const, id: asset.id };

  if (meta.stage === "prep") {
    // Só com o vídeo preparado: o original de iPhone é recusado pelo editor (e não vale a pena gastar).
    let videoUrl = "";
    if (st.state === "completed") {
      try {
        const res = await falResult<{ video?: { url?: string }; original_width?: number; original_height?: number; scaled_width?: number; scaled_height?: number }>(meta.job);
        console.log("[swap] prep done", { asset: asset.id, from: `${res.original_width}x${res.original_height}`, to: `${res.scaled_width}x${res.scaled_height}`, ok: Boolean(res.video?.url) });
        if (res.video?.url) videoUrl = res.video.url;
      } catch (e) {
        console.warn("[swap] prep result failed", asset.id, e instanceof Error ? e.message : e);
      }
    } else {
      console.warn("[swap] prep failed", asset.id, st.error);
    }
    if (!videoUrl) return fail("Não consegui preparar o teu vídeo.");
    // Só um pedido pode avançar daqui (evita converter e cobrar duas vezes).
    const { data: claimed } = await db
      .from("mm_studio_assets")
      .update({ metadata: { ...full, stage: "convert", convert_started: Date.now() } as never })
      .eq("id", asset.id)
      .eq("metadata->>stage", "prep")
      .select("id");
    if (!claimed || (claimed as unknown[]).length === 0) return { status: "pending" as const, id: asset.id };
    // Vídeos de iPhone em HDR: o editor não os abre ("Failed to load video"). Converte para cores normais.
    if (/(^|\.)fal\.media$/.test(new URL(videoUrl).hostname)) {
      try {
        const { toSdrIfNeeded } = await import("./video-sdr.server");
        const t0 = Date.now();
        const raw = await falDownload(videoUrl);
        const sdr = await toSdrIfNeeded(raw);
        console.log("[swap] sdr", { asset: asset.id, hdr: sdr.hdr, converted: sdr.converted, ms: Date.now() - t0, note: sdr.note ?? null });
        if (!sdr.converted && (sdr.hdr || sdr.note)) throw new Error(sdr.note ?? "conversão falhou");
        if (sdr.converted) {
          const store = supabase as unknown as SupabaseCtx;
          const path = `${userId}/swap-prepared/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
          const up = await store.storage.from(BUCKET).upload(path, sdr.bytes, { contentType: "video/mp4", upsert: false });
          if (up.error) throw new Error(up.error.message);
          const signed = await store.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24);
          if (signed.error || !signed.data) throw new Error(signed.error?.message ?? "URL falhou");
          videoUrl = signed.data.signedUrl;
        }
      } catch (e) {
        console.warn("[swap] sdr failed, stopping", asset.id, e instanceof Error ? e.message.slice(0, 300) : e);
        return fail("Não consegui converter as cores do vídeo.");
      }
    }
    try {
      const store = supabase as unknown as StorageClient;
      const a = full as { avatar_id?: string | null; swap_product_id?: string | null };
      const productId = a.swap_product_id ?? null;
      const { prompt, images } = await buildSwapRequest(supabase, store, userId, a.avatar_id ?? null, productId, meta.notes ?? null);
      const job = await submitSwap(falSubmit, FAL_MODELS, videoUrl, prompt, images, meta.raw_seconds ?? meta.duration, meta.duration);
      console.log("[swap] swap submitted", { asset: asset.id, seconds: meta.raw_seconds, sdr: videoUrl.includes("swap-prepared") });
      await save({ stage: "swap", job, prepared_url: videoUrl });
      return { status: "pending" as const, id: asset.id };
    } catch (err) {
      console.warn("[swap] swap submit failed", asset.id, err instanceof Error ? err.message.slice(0, 300) : err);
      return fail(err instanceof Error ? err.message : "A troca falhou.");
    }
  }

  if (meta.stage === "swap") {
    if (st.state === "failed") {
      console.warn("[swap] swap failed", asset.id, st.error);
      return fail(st.error ?? "A troca falhou.");
    }
    let swapUrl: string;
    try {
      const res = await falResult<{ video?: { url?: string } }>(meta.job);
      if (!res.video?.url) throw new Error("O editor não devolveu vídeo.");
      swapUrl = res.video.url;
    } catch (err) {
      console.warn("[swap] swap result failed", asset.id, err instanceof Error ? err.message.slice(0, 300) : err);
      return fail(err instanceof Error ? err.message : "A troca falhou.");
    }
    if (!meta.voice) {
      // A troca pode deixar a boca parada: sincroniza os lábios com o áudio original.
      try {
        const job = await falSubmit(FAL_MODELS.lipsync, { video_url: swapUrl, audio_url: swapUrl, sync_mode: "cut_off" });
        await save({ stage: "lipsync", job, swap_video_url: swapUrl });
        return { status: "pending" as const, id: asset.id };
      } catch {
        try {
          return await finish(swapUrl, { lipsync_failed: true });
        } catch (err) {
          return fail(err instanceof Error ? err.message : "Não consegui guardar o vídeo.");
        }
      }
    }
    try {
      const job = await falSubmit(FAL_MODELS.voice, { audio_url: swapUrl, voice: meta.voice, model_id: "eleven_multilingual_sts_v2" });
      await save({ stage: "voice", job, swap_video_url: swapUrl });
      return { status: "pending" as const, id: asset.id };
    } catch {
      return finish(swapUrl, { voice_failed: true });
    }
  }

  const swapUrl = meta.swap_video_url ?? "";
  if (st.state === "failed") return finish(swapUrl, meta.stage === "lipsync" ? { lipsync_failed: true } : { voice_failed: true });
  try {
    if (meta.stage === "voice") {
      const res = await falResult<{ audio?: { url?: string } }>(meta.job);
      if (!res.audio?.url) throw new Error("sem áudio");
      // A nova voz e a boca sincronizada num só passo.
      const job = await falSubmit(FAL_MODELS.lipsync, { video_url: swapUrl, audio_url: res.audio.url, sync_mode: "cut_off" });
      await save({ stage: "lipsync", job });
      return { status: "pending" as const, id: asset.id };
    }
    const res = await falResult<{ video?: { url?: string } }>(meta.job);
    if (!res.video?.url) throw new Error("sem vídeo");
    return await finish(res.video.url);
  } catch {
    return finish(swapUrl, { voice_failed: true });
  }
}

/** Vídeos que o membro já enviou para a troca de pessoa (ficam guardados para voltar a usar). */
export type SwapSource = { path: string; url: string; created_at: string | null; size: number | null };

export const listSwapSources = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SwapSource[]> => {
    const { supabase, userId } = context;
    if (!swapUnlockedFor(context.claims)) return [];
    const folder = `${userId}/swap-sources`;
    const { data: files, error } = await supabase.storage
      .from(BUCKET)
      .list(folder, { limit: 24, sortBy: { column: "created_at", order: "desc" } });
    if (error || !files) return [];
    const real = files.filter((f) => f.id && !f.name.startsWith("."));
    if (real.length === 0) return [];
    const paths = real.map((f) => `${folder}/${f.name}`);
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 6);
    return real
      .map((f, i) => ({
        path: paths[i],
        url: signed?.[i]?.signedUrl ?? "",
        created_at: (f.created_at as string | null) ?? null,
        size: ((f.metadata as { size?: number } | null)?.size ?? null) as number | null,
      }))
      .filter((s) => s.url);
  });
