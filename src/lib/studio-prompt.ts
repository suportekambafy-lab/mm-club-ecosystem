// Prompt builder — determinístico. Focado em alta conversão.
import type {
  ConversionHook,
  ImageFormat,
  ImageStyle,
  PeoplePreset,
  SceneMode,
  VideoFormat,
  VideoStyle,
} from "./studio-config";

export type BrandDna = {
  brand_name?: string | null;
  colors?: string[] | null;
  typography?: string | null;
  segment?: string | null;
  audience?: string | null;
  tone?: string | null;
  description?: string | null;
} | null;

export type ProductCtx = {
  name?: string | null;
  category?: string | null;
  brand_colors?: string[] | null;
  notes?: string | null;
} | null;

// Linguagem de FOTÓGRAFO, não de publicitário: palavras como "high-conversion", "4k",
// "flawless" ou "aspirational" empurram o modelo para o aspeto brilhante e plástico de IA.
const STYLE_DIRECTIVES: Record<ImageStyle, string> = {
  luxo: "quiet luxury: real marble or dark wood surface, soft warm window light, a few tasteful props, calm editorial framing",
  minimalista:
    "minimal composition, lots of empty space, muted natural palette, soft even daylight",
  apple:
    "clean product photo on a seamless light-grey paper backdrop, one large soft light, soft natural shadow",
  premium:
    "moody premium look, low-key lighting from one side, real textures, gentle falloff into shadow",
  tecnologia:
    "modern desk or workspace setting, cool daylight mixed with a practical lamp, real screens and cables, matte surfaces",
  moda: "fashion editorial shot on location, natural light, real fabric texture and creases, relaxed pose",
  beleza:
    "beauty photo with soft daylight, real skin with visible pores and fine texture, natural makeup, true-to-life colours",
  comida:
    "food photo with soft side window light, real crumbs and imperfections, natural steam only if hot, appetising but not glossy",
  fitness:
    "real gym or outdoor training setting, natural light, real sweat and effort, unposed movement",
  elegante: "elegant and calm setting, natural window light, neutral palette, simple real props",
  escuro: "dark background, single soft light source, warm highlights, deep but natural shadows",
  claro: "bright airy room, soft daylight, white and light wood tones, fresh and natural",
  lifestyle:
    "real everyday home or street moment, natural light, lived-in environment, candid framing",
  estudio: "studio product photo, one large softbox, seamless paper backdrop, soft natural shadow",
};

const FORMAT_DIRECTIVES: Record<ImageFormat, string> = {
  ig_feed: "square 1:1 framing, product clearly visible",
  ig_story:
    "vertical 9:16 framing, main subject in the middle, some empty space at the top and bottom",
  ig_reels_cover: "vertical 9:16 framing, one clear subject that reads well small",
  facebook: "square 1:1 framing, one clear subject that reads well small",
  tiktok: "vertical 9:16 framing, subject filling most of the frame, phone-native look",
  loja: "square 1:1 e-commerce product photo, whole product visible, clean edges, catalogue-ready",
  banner:
    "horizontal 16:9 wide framing, subject on one third, open space on the other side for text added later",
  thumbnail: "horizontal 16:9 framing, one clear subject, readable when small",
};

const SCENE_DIRECTIVES: Record<SceneMode, string> = {
  ecommerce_white:
    "pure white seamless background, product alone, sharp edges, soft natural contact shadow, catalogue photo, no props",
  ecommerce_black:
    "black seamless background, soft side light with a gentle highlight along the product edge, subtle reflection on the surface",
  ecommerce_gradient:
    "smooth soft-coloured paper backdrop with natural light falloff, product centred, soft contact shadow",
  studio_seamless:
    "photo studio with a seamless paper backdrop, one large soft key light and a little fill, soft shadow under the product",
  lifestyle:
    "real everyday setting where this product is actually used, real props that belong there, product clearly visible",
  editorial: "magazine-style still life on real surfaces, a few simple props, one clear subject",
  outdoor:
    "real outdoor location, soft overcast or late-afternoon light, real-world textures, product in a believable moment of use",
};

const PEOPLE_DIRECTIVES: Record<PeoplePreset, string> = {
  none: "no people in frame, only the product",
  hands:
    "only a real person's hands holding or using the product naturally, face out of frame; normal hands with natural skin texture, knuckle creases and short natural nails; the hands never hide the label",
  woman:
    "one real-looking woman around 30, like a genuine customer rather than a model: natural skin texture with pores and small imperfections, slightly asymmetric face, a few loose hairs, everyday clothes, relaxed natural expression; she holds or uses the product so it is clearly visible",
  man: "one real-looking man around 30, like a genuine customer rather than a model: natural skin texture with pores and small imperfections, slightly asymmetric face, everyday clothes, relaxed natural expression; he holds or uses the product so it is clearly visible",
  couple:
    "a real-looking man and woman together, ordinary people rather than models, natural skin texture, candid interaction around the product",
  group:
    "3 or 4 real-looking friends of different ages and looks, candid genuine moment, the product visible in the middle of the scene",
};

const HOOK_DIRECTIVES: Record<ConversionHook, string> = {
  none: "",
  problem_solution:
    "the moment just after the product solved an everyday problem, shown naturally in the scene",
  before_after: "a clear before and after shown side by side, same light and camera in both halves",
  social_proof: "a real social moment where several people are enjoying or using the product",
  scarcity: "a single unit of the product presented as something special, simple and uncluttered",
  curiosity: "an unusual close angle or detail of the product that makes people look twice",
  aspiration: "a calm, desirable everyday moment with the product, believable and not staged",
};

/** Regras de realismo: o que separa uma foto real de uma imagem com "cara de IA". */
const REALISM_RULES = [
  "It must look like a real photograph taken by a person with a real camera, not a 3D render or digital illustration.",
  "Real materials and imperfections: natural skin texture with pores, fabric creases, tiny dust or fingerprints on surfaces, real reflections.",
  "Natural light with believable shadows; neutral white balance with no yellow or orange colour cast; true-to-life colours, not over-saturated.",
  "Moderate depth of field: the product is sharp and the background is still recognisable, not a heavy artificial blur.",
  "No retouched or plastic-looking skin, no glossy CGI shine, no perfect symmetry, no glowing rim light around people, no HDR look.",
  "Correct anatomy: five fingers per hand, natural hand poses, natural teeth and eyes.",
  "No text, letters, watermarks, logos, captions, price tags or interface elements added to the image (the product's own label is fine).",
];

/** Enquadramentos diferentes para cada foto do mesmo pedido (dão escolha real ao membro). */
export const IMAGE_VARIATIONS = [
  "Framing: medium shot at eye level, the whole product clearly visible.",
  "Framing: closer shot showing the product's details and texture, slightly from above.",
  "Framing: wider shot showing more of the place where it is used, product still easy to see.",
  "Framing: candid three-quarter angle, as if caught in the middle of a natural moment.",
];

export function buildImagePrompt(input: {
  style: ImageStyle;
  format: ImageFormat;
  scene?: SceneMode;
  people?: PeoplePreset;
  hook?: ConversionHook;
  brand: BrandDna;
  product: ProductCtx;
  notes?: string;
  /** Bloco "Consistency Lock" partilhado por todas as variações do lote. */
  consistency?: string;
}): string {
  const parts: string[] = [];
  parts.push("A real, unretouched photograph for a small brand's social media and online shop.");
  if (input.consistency) parts.push(input.consistency);
  parts.push(`Look: ${STYLE_DIRECTIVES[input.style]}.`);
  parts.push(`${FORMAT_DIRECTIVES[input.format]}.`);
  if (input.scene) parts.push(`Scene: ${SCENE_DIRECTIVES[input.scene]}.`);
  if (input.people && input.people !== "none")
    parts.push(`People: ${PEOPLE_DIRECTIVES[input.people]}.`);
  else parts.push(PEOPLE_DIRECTIVES.none + ".");
  if (input.hook && input.hook !== "none") parts.push(`Moment: ${HOOK_DIRECTIVES[input.hook]}.`);

  if (input.product?.name) {
    parts.push(
      `Product: "${input.product.name}"${input.product.category ? ` (${input.product.category})` : ""}; it is the main subject, with its real shape, colours, label and packaging.`,
    );
  }
  const colors = input.product?.brand_colors?.length
    ? input.product.brand_colors
    : input.brand?.colors;
  if (colors && colors.length)
    parts.push(
      `Brand colours (only as small accents in props or background, never as a colour filter): ${colors.join(", ")}.`,
    );
  if (input.brand?.brand_name) parts.push(`Brand: ${input.brand.brand_name}.`);
  if (input.brand?.tone) parts.push(`Brand tone: ${input.brand.tone}.`);
  if (input.brand?.audience) parts.push(`Customers: ${input.brand.audience}.`);
  if (input.brand?.description) parts.push(`Brand context: ${input.brand.description}.`);
  if (input.product?.notes) parts.push(`Product notes: ${input.product.notes}.`);
  if (input.notes) parts.push(`Extra direction from the customer: ${input.notes}.`);

  parts.push(REALISM_RULES.join(" "));
  return parts.join(" ");
}

// ============ VIDEO ============

const VIDEO_STYLE_DIRECTIVES: Partial<Record<VideoStyle, string>> = {
  luxo: "calm premium setting with real marble or wood, soft warm window light, slow steady camera",
  apple: "clean light backdrop, one large soft light, slow steady camera move",
  premium: "moody low-key light from one side, real textures, slow steady camera",
  minimalista: "simple uncluttered space, soft daylight, calm steady camera",
  cinematografico:
    "filmed like a short film scene: steady camera on a slow dolly or gimbal, natural light, gentle film look",
  ugc: "filmed by a real person on a smartphone, handheld with small natural shakes, natural light, real home",
  tecnologia: "real desk or workspace, cool daylight mixed with a desk lamp, steady camera",
  moda: "fashion shot on location, natural light, real fabric movement, steady camera",
  beauty:
    "bathroom or vanity in soft daylight, real skin with visible texture, close steady camera",
  fitness: "real gym or outdoors, natural light, real effort and sweat, handheld camera",
  dark_luxury: "dark room with one soft warm light, deep natural shadows, slow steady camera",
};

export function buildVideoPrompt(input: {
  style: VideoStyle;
  format: VideoFormat;
  duration: number;
  objective: string;
  people?: PeoplePreset;
  hook?: ConversionHook;
  brand: BrandDna;
  product: ProductCtx;
  /** Requisitos não-negociáveis (narração, legendas, música, idioma). */
  hardRequirements?: string[];
  /** Bloco "Consistency Lock". */
  consistency?: string;
}): string {
  const parts: string[] = [];
  if (input.hardRequirements?.length) {
    parts.push(
      `=== HARD REQUIREMENTS (non-negotiable) === ${input.hardRequirements
        .map((r, i) => `(${i + 1}) ${r}`)
        .join(" ")}`,
    );
  }
  if (input.consistency) parts.push(input.consistency);

  parts.push(
    `A ${input.duration}-second ${input.format} social media video that looks like real footage filmed with a real camera, not an animation or 3D render.`,
  );
  parts.push(`Look: ${VIDEO_STYLE_DIRECTIVES[input.style] ?? input.style}.`);
  parts.push(`Native aspect for ${input.format}.`);
  parts.push(`Goal: ${input.objective}.`);
  if (input.people && input.people !== "none")
    parts.push(`Person on screen: ${PEOPLE_DIRECTIVES[input.people]}.`);
  else parts.push("No people on screen, only the product.");
  if (input.hook && input.hook !== "none") parts.push(`Moment: ${HOOK_DIRECTIVES[input.hook]}.`);
  if (input.product?.name)
    parts.push(`Product: ${input.product.name}, with its real shape, colours and label.`);
  if (input.brand?.brand_name) parts.push(`Brand: ${input.brand.brand_name}.`);
  if (input.brand?.tone) parts.push(`Tone: ${input.brand.tone}.`);
  if (input.brand?.audience) parts.push(`Customers: ${input.brand.audience}.`);

  parts.push(
    "ONE continuous shot from start to finish: no cuts, no scene changes, no jump to a separate product shot. The product is already in the frame in the very first frame and stays in the same hand or place, moving only when someone moves it. The first second is already interesting (a gesture, a reveal or a look into the camera) without any cut.",
  );
  parts.push(
    "Realism: natural light, real skin texture with pores, natural blinking and small facial movements, real physics for hands, liquids and fabric, neutral colours that are not over-saturated, no glossy CGI shine, no plastic skin, no warping, no flicker.",
  );
  return parts.join(" ");
}
