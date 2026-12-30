// MM Studio — configuração partilhada entre server e client.

export const STUDIO_COSTS = {
  imageBatch: 80, // 2 imagens por batch (40 cada)
  imageSingle: 40,
  video: 250,
} as const;

export const IMAGE_BATCH_SIZE = 2;

/** "Anúncio que vende": um plano de 8 s por cor + um detalhe, ao preço dos vídeos (250 por plano). */
export const AD_UNIT_COST = STUDIO_COSTS.video;
export function adCreativeCost(colors: number): number {
  return (Math.max(2, Math.min(4, colors)) + 1) * AD_UNIT_COST;
}

export type ImageStyle =
  | "luxo"
  | "minimalista"
  | "apple"
  | "premium"
  | "tecnologia"
  | "moda"
  | "beleza"
  | "comida"
  | "fitness"
  | "elegante"
  | "escuro"
  | "claro"
  | "lifestyle"
  | "estudio";

export const IMAGE_STYLES: { id: ImageStyle; label: string; hint: string }[] = [
  { id: "luxo", label: "Luxo", hint: "Ouro, mármore, iluminação editorial" },
  { id: "minimalista", label: "Minimalista", hint: "Espaço negativo, cores neutras" },
  { id: "apple", label: "Apple", hint: "Fundo branco/preto, sombra suave" },
  { id: "premium", label: "Premium", hint: "Textura rica, profundidade cinematográfica" },
  { id: "tecnologia", label: "Tecnologia", hint: "Néon, superfícies escuras, HUD" },
  { id: "moda", label: "Moda", hint: "Editorial de revista, contraste alto" },
  { id: "beleza", label: "Beleza", hint: "Pele, tons pastel, macro" },
  { id: "comida", label: "Comida", hint: "Vapor, luz lateral, apetitoso" },
  { id: "fitness", label: "Fitness", hint: "Dinâmico, transpiração, energia" },
  { id: "elegante", label: "Elegante", hint: "Sereno, sofisticado, atemporal" },
  { id: "escuro", label: "Dark", hint: "Fundo profundo, dourados quentes" },
  { id: "claro", label: "Light", hint: "Alta chave, arejado, luminoso" },
  { id: "lifestyle", label: "Lifestyle", hint: "Ambiente real, contexto humano" },
  { id: "estudio", label: "Estúdio", hint: "Softbox, ciclorama, produto puro" },
];

export type ImageFormat =
  | "ig_feed"
  | "ig_story"
  | "ig_reels_cover"
  | "facebook"
  | "tiktok"
  | "loja"
  | "banner"
  | "thumbnail";

export const IMAGE_FORMATS: {
  id: ImageFormat;
  label: string;
  aspect: string;
  size: "1024x1024" | "1024x1536" | "1536x1024";
}[] = [
  { id: "ig_feed", label: "Instagram Feed", aspect: "1:1", size: "1024x1024" },
  { id: "ig_story", label: "Instagram Story", aspect: "9:16", size: "1024x1536" },
  { id: "ig_reels_cover", label: "Reels Cover", aspect: "9:16", size: "1024x1536" },
  { id: "facebook", label: "Facebook", aspect: "1:1", size: "1024x1024" },
  { id: "tiktok", label: "TikTok", aspect: "9:16", size: "1024x1536" },
  { id: "loja", label: "Loja Online", aspect: "1:1", size: "1024x1024" },
  { id: "banner", label: "Banner", aspect: "16:9", size: "1536x1024" },
  { id: "thumbnail", label: "Thumbnail", aspect: "16:9", size: "1536x1024" },
];

export type VideoStyle =
  | "luxo"
  | "apple"
  | "premium"
  | "minimalista"
  | "cinematografico"
  | "ugc"
  | "tecnologia"
  | "moda"
  | "beauty"
  | "fitness"
  | "dark_luxury";

export const VIDEO_STYLES: { id: VideoStyle; label: string }[] = [
  { id: "luxo", label: "Luxo" },
  { id: "apple", label: "Apple" },
  { id: "premium", label: "Premium" },
  { id: "minimalista", label: "Minimalista" },
  { id: "cinematografico", label: "Cinematográfico" },
  { id: "ugc", label: "UGC" },
  { id: "tecnologia", label: "Tecnologia" },
  { id: "moda", label: "Moda" },
  { id: "beauty", label: "Beauty" },
  { id: "fitness", label: "Fitness" },
  { id: "dark_luxury", label: "Dark Luxury" },
];

export type VideoFormat = "reels" | "tiktok" | "facebook" | "stories" | "shorts";
export const VIDEO_FORMATS: { id: VideoFormat; label: string; aspect: "9:16" | "1:1" | "16:9" }[] = [
  { id: "reels", label: "Instagram Reels", aspect: "9:16" },
  { id: "tiktok", label: "TikTok", aspect: "9:16" },
  { id: "facebook", label: "Facebook", aspect: "1:1" },
  { id: "stories", label: "Stories", aspect: "9:16" },
  { id: "shorts", label: "YouTube Shorts", aspect: "9:16" },
];

export const VIDEO_DURATIONS = [8, 10, 15, 30] as const;

// Partes de geração. O Gemini faz até 15s numa chamada e depois "continua" o
// mesmo vídeo (até ~10s de cada vez). Cada continuação devolve o vídeo inteiro,
// por isso o resultado final é um único ficheiro, sem junções.
export const VIDEO_FIRST_MAX = 15;
export const VIDEO_EXTEND_MAX = 10;
export function videoSegments(duration: number): number[] {
  const d = Math.max(3, Math.round(duration));
  if (d <= VIDEO_FIRST_MAX) return [d];
  const out = [VIDEO_FIRST_MAX];
  let left = d - VIDEO_FIRST_MAX;
  while (left > 0) {
    const part = Math.min(VIDEO_EXTEND_MAX, left);
    out.push(part);
    left -= part;
  }
  return out;
}

/** Créditos: 1 unidade por cada 8s (mantém os preços de antes: 8s=1, 10s/15s=2, 30s=4). */
export function videoCost(duration: number): number {
  return Math.max(1, Math.ceil(duration / 8)) * STUDIO_COSTS.video;
}

export const VIDEO_OBJECTIVES: { id: string; label: string }[] = [
  { id: "showcase", label: "Mostrar produto" },
  { id: "usage", label: "Produto em utilização" },
  { id: "presentation", label: "Apresentação premium" },
  { id: "ad", label: "Vídeo publicitário" },
  { id: "unboxing", label: "Unboxing" },
  { id: "lifestyle", label: "Lifestyle" },
];

// ============ People / Scene shared ============
export type PeoplePreset = "none" | "man" | "woman" | "couple" | "group" | "hands";
export const PEOPLE_OPTIONS: { id: PeoplePreset; label: string; hint: string }[] = [
  { id: "none", label: "Sem pessoas", hint: "Apenas o produto" },
  { id: "hands", label: "Só mãos", hint: "Mãos a segurar / usar" },
  { id: "woman", label: "Mulher", hint: "Modelo feminina" },
  { id: "man", label: "Homem", hint: "Modelo masculino" },
  { id: "couple", label: "Casal", hint: "Homem + mulher" },
  { id: "group", label: "Grupo", hint: "3–4 pessoas diversas" },
];

// Cena / ambiente para imagens
export type SceneMode =
  | "ecommerce_white"
  | "ecommerce_black"
  | "ecommerce_gradient"
  | "studio_seamless"
  | "lifestyle"
  | "editorial"
  | "outdoor";
export const SCENE_MODES: { id: SceneMode; label: string; hint: string }[] = [
  { id: "ecommerce_white", label: "E-commerce · Branco", hint: "Fundo branco puro, catálogo" },
  { id: "ecommerce_black", label: "E-commerce · Preto", hint: "Fundo preto, luxo/tech" },
  { id: "ecommerce_gradient", label: "E-commerce · Gradient", hint: "Gradiente premium" },
  { id: "studio_seamless", label: "Estúdio", hint: "Ciclorama, softbox, sombra suave" },
  { id: "lifestyle", label: "Lifestyle", hint: "Ambiente real com contexto" },
  { id: "editorial", label: "Editorial", hint: "Composição de revista" },
  { id: "outdoor", label: "Exterior", hint: "Luz natural, cena aberta" },
];

// Conversion hooks — headline framing that lifts CTR
export type ConversionHook =
  | "problem_solution"
  | "before_after"
  | "social_proof"
  | "scarcity"
  | "curiosity"
  | "aspiration"
  | "none";
export const CONVERSION_HOOKS: { id: ConversionHook; label: string }[] = [
  { id: "none", label: "Sem hook" },
  { id: "problem_solution", label: "Problema → Solução" },
  { id: "before_after", label: "Antes / Depois" },
  { id: "social_proof", label: "Prova social" },
  { id: "scarcity", label: "Escassez / Urgência" },
  { id: "curiosity", label: "Curiosidade" },
  { id: "aspiration", label: "Aspiracional" },
];

// ============ AVATARES ============
// Uma pessoa IA criada uma vez e reutilizada em fotos e vídeos com o produto.

export const AVATAR_PORTRAITS = 4;
export const AVATAR_COST = 160; // 4 retratos

export type AvatarTraits = {
  gender: string;
  age: string;
  skin: string;
  hairColor: string;
  hairStyle: string;
  body: string;
  outfit: string;
  extra?: string;
};

type TraitOption = { id: string; label: string; en: string };

export const AVATAR_TRAITS: Record<Exclude<keyof AvatarTraits, "extra">, { label: string; options: TraitOption[] }> = {
  gender: {
    label: "Género",
    options: [
      { id: "mulher", label: "Mulher", en: "woman" },
      { id: "homem", label: "Homem", en: "man" },
    ],
  },
  age: {
    label: "Idade",
    options: [
      { id: "18-25", label: "18–25", en: "in their early twenties" },
      { id: "26-35", label: "26–35", en: "around 30 years old" },
      { id: "36-45", label: "36–45", en: "around 40 years old" },
      { id: "46-60", label: "46–60", en: "in their fifties" },
      { id: "60+", label: "60+", en: "in their sixties" },
    ],
  },
  skin: {
    label: "Tom de pele",
    options: [
      { id: "muito-clara", label: "Muito clara", en: "very fair skin" },
      { id: "clara", label: "Clara", en: "fair skin" },
      { id: "morena", label: "Morena", en: "olive / tan skin" },
      { id: "morena-escura", label: "Morena escura", en: "brown skin" },
      { id: "negra", label: "Negra", en: "dark brown / black skin" },
    ],
  },
  hairColor: {
    label: "Cor do cabelo",
    options: [
      { id: "loira", label: "Loira", en: "blonde hair" },
      { id: "castanha", label: "Castanho", en: "brown hair" },
      { id: "preta", label: "Preto", en: "black hair" },
      { id: "ruiva", label: "Ruivo", en: "red / ginger hair" },
      { id: "grisalha", label: "Grisalho", en: "grey hair" },
      { id: "colorida", label: "Colorido", en: "dyed fashion-colour hair" },
    ],
  },
  hairStyle: {
    label: "Tipo de cabelo",
    options: [
      { id: "liso", label: "Liso", en: "straight" },
      { id: "ondulado", label: "Ondulado", en: "wavy" },
      { id: "encaracolado", label: "Encaracolado", en: "curly" },
      { id: "afro", label: "Afro", en: "afro-textured" },
      { id: "trancas", label: "Tranças", en: "braided" },
      { id: "curto", label: "Curto", en: "short" },
      { id: "rapado", label: "Rapado", en: "buzz-cut / shaved" },
    ],
  },
  body: {
    label: "Corpo",
    options: [
      { id: "magro", label: "Magro", en: "slim build" },
      { id: "atletico", label: "Atlético", en: "athletic, toned build" },
      { id: "musculado", label: "Musculado", en: "very muscular, bodybuilder-like build" },
      { id: "curvy", label: "Curvilíneo", en: "curvy build" },
      { id: "plus", label: "Plus size", en: "plus-size build" },
    ],
  },
  outfit: {
    label: "Estilo de roupa",
    options: [
      { id: "casual", label: "Casual", en: "casual everyday outfit" },
      { id: "elegante", label: "Elegante", en: "elegant, refined outfit" },
      { id: "desportivo", label: "Desportivo", en: "sporty activewear" },
      { id: "streetwear", label: "Streetwear", en: "streetwear outfit" },
      { id: "profissional", label: "Profissional", en: "smart business outfit" },
      { id: "praia", label: "Verão / praia", en: "light summer outfit" },
    ],
  },
};

export const DEFAULT_AVATAR_TRAITS: AvatarTraits = {
  gender: "mulher",
  age: "26-35",
  skin: "clara",
  hairColor: "castanha",
  hairStyle: "ondulado",
  body: "atletico",
  outfit: "casual",
};

/** English description of the person, used in every prompt that features the avatar. */
export function describeAvatar(t: AvatarTraits): string {
  const en = (k: Exclude<keyof AvatarTraits, "extra">) => AVATAR_TRAITS[k].options.find((o) => o.id === t[k])?.en ?? "";
  const parts = [
    `a ${en("gender")} ${en("age")}`,
    en("skin"),
    `${en("hairStyle")} ${en("hairColor")}`,
    en("body"),
    `wearing a ${en("outfit")}`,
  ].filter((s) => s.trim());
  const extra = t.extra?.trim() ? `; also: ${t.extra.trim()}` : "";
  return parts.join(", ") + extra;
}

export type AvatarAction = "hold" | "use" | "talk" | "unboxing" | "pose";

export const AVATAR_ACTIONS: { id: AvatarAction; label: string; en: string }[] = [
  { id: "hold", label: "Segura o produto", en: "holds the product naturally toward the camera, product clearly visible" },
  { id: "use", label: "Usa o produto", en: "is using / applying the product in a natural, believable way" },
  { id: "talk", label: "Fala para a câmara", en: "looks into the camera as if recommending the product, product in hand" },
  { id: "unboxing", label: "Abre a embalagem", en: "is unboxing the product with an excited, genuine expression" },
  { id: "pose", label: "Posa com o produto", en: "poses confidently next to the product, editorial look" },
];

/** Trocar a pessoa e o produto num vídeo do membro (Kling via fal.ai). */
export function personSwapCost(seconds: number): number {
  return seconds <= 15 ? 600 : 1200; // a troca vai até 15 s (O3 Pro): na prática sempre 600
}

/** Vozes para a troca de pessoa (ElevenLabs via fal.ai; o texto e o ritmo mantêm-se). */
export type SwapVoice = string;
export type SwapVoiceOption = { id: SwapVoice; label: string; desc: string; voice: string | null; gender: "f" | "m" | null };
export const SWAP_VOICES: SwapVoiceOption[] = [
  { id: "keep", label: "Manter a voz original", desc: "A tua voz, sem mudanças", voice: null, gender: null },
  // Mulher
  { id: "sarah", label: "Sarah", desc: "Jovem e suave", voice: "Sarah", gender: "f" },
  { id: "jessica", label: "Jessica", desc: "Expressiva e alegre", voice: "Jessica", gender: "f" },
  { id: "laura", label: "Laura", desc: "Enérgica, estilo redes sociais", voice: "Laura", gender: "f" },
  { id: "matilda", label: "Matilda", desc: "Calorosa e próxima", voice: "Matilda", gender: "f" },
  { id: "charlotte", label: "Charlotte", desc: "Calma e envolvente", voice: "Charlotte", gender: "f" },
  { id: "alice", label: "Alice", desc: "Confiante e clara", voice: "Alice", gender: "f" },
  { id: "lily", label: "Lily", desc: "Elegante e serena", voice: "Lily", gender: "f" },
  { id: "aria", label: "Aria", desc: "Madura e marcante", voice: "Aria", gender: "f" },
  // Homem
  { id: "liam", label: "Liam", desc: "Jovem e enérgico", voice: "Liam", gender: "m" },
  { id: "will", label: "Will", desc: "Descontraído e simpático", voice: "Will", gender: "m" },
  { id: "chris", label: "Chris", desc: "Natural, conversa do dia a dia", voice: "Chris", gender: "m" },
  { id: "eric", label: "Eric", desc: "Sereno e profissional", voice: "Eric", gender: "m" },
  { id: "roger", label: "Roger", desc: "Seguro e descontraído", voice: "Roger", gender: "m" },
  { id: "brian", label: "Brian", desc: "Grave e profundo", voice: "Brian", gender: "m" },
  { id: "george", label: "George", desc: "Caloroso e maduro", voice: "George", gender: "m" },
  { id: "daniel", label: "Daniel", desc: "Firme, voz de locutor", voice: "Daniel", gender: "m" },
];
export const SWAP_MAX_SECONDS = 15; // Kling O3 Pro aceita no máximo 15 s (decisão do victor, 01/12)
export const SWAP_MIN_SECONDS = 3;
