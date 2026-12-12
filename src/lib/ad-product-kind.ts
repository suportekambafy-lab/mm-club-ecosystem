// Tipo de produto do "Anúncio que vende" e os planos certos para cada um.
// Roupa: corpo do pescoço para baixo. Calçado: dos joelhos para baixo, câmara à altura do tornozelo.
// Mala e acessórios: o produto em destaque, perto do corpo, sem rosto.
// Cada vídeo sorteia a sua coreografia (variedade entre anúncios), mas todas as cores do mesmo vídeo
// fazem exatamente os mesmos gestos: é isso que deixa cortar de uma cor para a outra no mesmo gesto.

export type AdProductKind = "clothing" | "bottoms" | "footwear" | "bag" | "accessory";

export const AD_PRODUCT_KINDS: { id: AdProductKind; label: string; hint: string }[] = [
  { id: "clothing", label: "Roupa", hint: "Casacos, camisolas, t-shirts, vestidos…" },
  { id: "bottoms", label: "Calças", hint: "Calças, calções, saias…" },
  { id: "footwear", label: "Calçado", hint: "Ténis, sapatos, botas, sandálias…" },
  { id: "bag", label: "Mala", hint: "Malas, mochilas, carteiras…" },
  { id: "accessory", label: "Acessório", hint: "Relógios, joias, chapéus, cintos, óculos…" },
];

const FOOTWEAR =
  /\b(sapat(o|os|ilha|ilhas)|t[ée]nis|mocassi(m|ns|no|nos)|bot(a|as|im|ins|ines)|sand[áa]li(a|as)|chinel(o|os)|alpargat(a|as)|calçado|scarpin|sabrinas?|zapat(o|os|illa|illas)|chaussures?|baskets?|bottines?|mocassins?|scarpe|stivali|schoen(en)?|sneakers?|trainers?|shoes?|footwear|loafers?|boots?|sandals?|slippers?|slides|espadrilles?|derby|oxfords?|brogues?|mules|heels|pumps|slip-?ons?|chelsea|clogs?|runners)\b/i;
const BAG = /\b(mal(a|as)|mochil(a|as)|bols(a|as|o)|carteir(a|as)|bags?|handbags?|backpacks?|totes?|clutch(es)?|wallets?|purses?|sacs?|tas(sen)?|rugzak|crossbody|shoulder bag)\b/i;
const BOTTOMS = /\b(cal[çc](as|[õo]es)|jeans|chinos?|joggers?|leggings?|saias?|trousers|pants|shorts|skirts?|pantal(o|ó)n(es)?|pantalons?|hosen?|broek(en)?|cargo)\b/i;
const ACCESSORY =
  /\b(rel[óo]gi(o|os)|colar(es)?|pulseir(a|as)|brincos?|anel|an[ée]is|[óo]culos|chap[ée]u|bon[ée]|gorro|cinto|gravata|len[çc]o|cachecol|watch(es)?|necklaces?|bracelets?|earrings?|rings?|sunglasses|glasses|hats?|caps?|beanies?|belts?|ties|scarf|scarves|jewel(le)?ry|bijou(x)?|montres?|lunettes|gorra|reloj|gafas|cintur[óo]n)\b/i;

/** Adivinha o tipo pelo nome, tipo e etiquetas da loja. Na dúvida é roupa (o caso mais comum). */
export function guessProductKind(...texts: Array<string | null | undefined>): AdProductKind {
  const t = texts.filter(Boolean).join(" ").replace(/[-_/]+/g, " ");
  if (FOOTWEAR.test(t)) return "footwear";
  if (BAG.test(t)) return "bag";
  if (ACCESSORY.test(t)) return "accessory";
  if (BOTTOMS.test(t)) return "bottoms";
  return "clothing";
}

/** Gerador pequeno com semente, para a coreografia poder ser refeita igual a partir da semente guardada. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
function pick<T>(r: () => number, list: T[]): T {
  return list[Math.floor(r() * list.length) % list.length];
}
function pickDistinct<T>(r: () => number, list: T[], n: number): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(r() * pool.length) % pool.length, 1)[0]);
  return out;
}

/** Gestos de 2 s. Abertura = entra no plano; meio = mostra a peça; fecho = pose parada (bom para o fecho do corte). */
type Moves = { open: string[]; middle: string[]; close: string[] };

const MOVES: Record<AdProductKind, Moves> = {
  clothing: {
    open: [
      "walks two slow relaxed steps straight toward the camera and stops",
      "walks in from the left side of the frame, stops in the centre facing the camera",
      "stands still, then takes one confident step forward",
      "turns from a side profile to face the camera",
    ],
    middle: [
      "folds the arms across the chest",
      "puts the right hand in the trouser pocket, shifting the weight to one leg",
      "slowly runs one open hand down the front of the garment, smoothing it (nothing is opened or closed)",
      "lightly touches the cuff of the left sleeve with the right hand",
      "does a slow full turn to show the back of the garment and comes back to face the camera",
      "leans one shoulder against the wall, relaxed",
      "sits down on a low white stool, forearms on the knees",
      "looks down and adjusts the shoulders of the garment with both hands, gently",
      "pushes the left sleeve up a little with the right hand, showing the wrist and a watch",
      "pinches the fabric at the chest between two fingers and lets it go, showing how soft it is",
      "walks slowly across the room, passing in front of the camera",
    ],
    close: [
      "does a slow quarter turn to the left to show the side of the garment, then holds still",
      "stands still with both hands in the pockets",
      "holds a relaxed still pose, weight on one leg, arms down",
      "crosses the arms again and holds still",
    ],
  },
  bottoms: {
    open: [
      "walks three relaxed steps straight toward the camera and stops",
      "walks in from the left side of the frame and stops in the centre",
      "stands still, then takes one step forward",
    ],
    middle: [
      "lifts the right knee up high to show the stretch of the trousers, then puts the foot down",
      "puts both hands in the front pockets, then takes them out",
      "pinches the fabric at the thigh between two fingers and lets it go, showing the stretch",
      "turns slowly to the side to show the fit of the leg, then back",
      "sits down on a low white stool, one ankle resting on the other knee",
      "does a slow full turn to show the back and comes back to face the camera",
      "crouches down slowly and stands up again, the fabric moving naturally",
    ],
    close: [
      "stands still with the feet slightly apart, hands relaxed",
      "does a slow quarter turn to the left to show the side, then holds still",
    ],
  },
  footwear: {
    open: [
      "walks three slow steps straight toward the low camera and stops with both feet side by side",
      "walks in from the left side of the frame and stops in the centre, feet side by side",
      "stands still, then takes one step forward, placing the front shoe flat toward the camera",
      "steps down from a low white block onto the floor, feet side by side",
    ],
    middle: [
      "lifts the heel of the right shoe and rolls the foot forward, briefly showing the sole, then puts it down",
      "turns the right foot to the side to show the full profile of the shoe, then back",
      "crouches down and rests one hand on the toe of the right shoe, gently pressing the upper (no laces are tied or untied)",
      "crosses the right foot in front of the left, resting it on the tip of the toe",
      "sits down on a low white block and stretches both legs forward, shoes facing the camera, heels on the floor",
      "taps the toe of the right shoe lightly on the floor twice",
      "puts the right foot up on a low white block, showing the side of the shoe",
      "walks one slow step to the side and back, the shoes always in frame",
    ],
    close: [
      "stands still with both feet side by side, shoes facing the camera",
      "turns both feet a quarter to the left to show the side of the shoes, then holds still",
      "holds a relaxed still pose with one foot slightly in front of the other",
    ],
  },
  bag: {
    open: [
      "walks two slow steps toward the camera carrying the bag, then stops",
      "walks in from the left side of the frame with the bag on the shoulder and stops in the centre",
      "stands still holding the bag by the handle, then takes one step forward",
    ],
    middle: [
      "lifts the bag slowly to chest height with both hands to show the front",
      "turns the bag in the hands to show the side",
      "moves the strap from the hand to the shoulder, calmly",
      "rests one hand on the front of the bag, running the fingers over the material (the bag stays closed)",
      "does a slow quarter turn showing the bag from the side",
      "sets the bag down on a low white block and rests a hand on it",
    ],
    close: [
      "holds the bag still in front of the body, the front facing the camera",
      "stands still with the bag on the shoulder, relaxed",
    ],
  },
  accessory: {
    open: [
      "slowly brings the product into the centre of the frame, close to the body",
      "the arm or hand wearing the product moves calmly into the frame and stops",
    ],
    middle: [
      "turns the wrist or hand slowly to show the product from the side",
      "rests the hand on the chest or the hip, the product in clear view",
      "lightly touches the product with the other hand",
      "moves slowly so light reflects on the product",
    ],
    close: ["holds the product still in clear view in the centre of the frame"],
  },
};

const FRAMING: Record<AdProductKind, { no_face: string; face: string; keep: string; camera: string }> = {
  clothing: {
    camera: "filmed on an iPhone held on a gimbal at chest height",
    no_face: "FRAMING: from just under the chin down to mid-thigh for the whole clip; the face is NEVER in frame, not even when walking or sitting. ",
    face:
      "FRAMING: chest-up to mid-thigh, the face stays small in frame. FACE REALISM: keep exactly the face of the photo (same features, skin tone, hair); natural skin texture with pores, no smoothing, no plastic look, natural eye blinks, calm neutral expression, no exaggerated smile, no talking, no lip movement. ",
    keep: "FRAMING: keep exactly the framing of the photo. If a face is visible, keep it identical, natural skin texture, calm neutral expression, no talking. ",
  },
  bottoms: {
    camera: "filmed on an iPhone held on a gimbal at hip height",
    no_face: "FRAMING: from the waist (a little of the top visible) down to the shoes for the whole clip; the trousers fill the frame; the face is NEVER in frame. ",
    face: "FRAMING: from the waist down to the shoes; the face is NEVER in frame. ",
    keep: "FRAMING: keep exactly the framing of the photo. If a face is visible, keep it identical, calm neutral expression, no talking. ",
  },
  footwear: {
    camera: "filmed on an iPhone held low, at ankle height, close to the floor",
    no_face:
      "FRAMING: low camera at ankle height; the frame shows only the lower legs and the feet, from just below the knees down to the floor, for the whole clip. The shoes are big and sharp in the lower half of the frame and always fully visible. No upper body, no face. ",
    face:
      "FRAMING: low camera at ankle height; the frame shows only the lower legs and the feet, from just below the knees down to the floor. The shoes are big and sharp and always fully visible. No face. ",
    keep: "FRAMING: keep exactly the framing of the photo; the shoes stay big, sharp and fully visible. ",
  },
  bag: {
    camera: "filmed on an iPhone held on a gimbal at waist height",
    no_face: "FRAMING: from the shoulders down to the knees; the bag is big and sharp near the centre of the frame; the face is NEVER in frame. ",
    face: "FRAMING: chest-up to the knees, the face small in frame, the bag big and sharp. Natural skin texture, calm neutral expression, no talking. ",
    keep: "FRAMING: keep exactly the framing of the photo; the bag stays big and sharp. ",
  },
  accessory: {
    camera: "filmed on an iPhone close to the product",
    no_face: "FRAMING: close-up on the product and the part of the body that wears it; the product fills a large part of the frame and stays sharp; no face. ",
    face: "FRAMING: close-up on the product and the part of the body that wears it; the product fills a large part of the frame; natural skin, no talking. ",
    keep: "FRAMING: keep exactly the framing of the photo; the product stays big and sharp. ",
  },
};

const PRODUCT_WORD: Record<AdProductKind, string> = { clothing: "garment", bottoms: "trousers", footwear: "shoes", bag: "bag", accessory: "product" };

const PHYSICS: Record<AdProductKind, string> = {
  clothing:
    "PHYSICAL REALISM: slow, simple, physically correct movements; hands and fingers never pass through clothing or the body; the garment keeps exactly the same colour, shape and state in every frame (nobody zips, unzips, buttons or ties anything). ",
  bottoms:
    "PHYSICAL REALISM: slow, simple, physically correct movements; hands never pass through the fabric or the body; the trousers keep exactly the same colour, cut and state in every frame (nobody opens, closes or rolls anything). ",
  footwear:
    "PHYSICAL REALISM: slow, natural, physically correct steps; feet always touch the floor with real weight and contact shadows; the shoes keep exactly the same shape, colour, sole and laces in every frame (no laces are tied or untied, the shoes never deform or melt into the floor); both shoes always look like the same pair. ",
  bag: "PHYSICAL REALISM: slow, physically correct movements; hands never pass through the bag; the bag stays closed and keeps exactly the same shape, colour, hardware and logo in every frame. ",
  accessory:
    "PHYSICAL REALISM: slow, physically correct movements; fingers never pass through the product; the product keeps exactly the same shape, colour, material and details in every frame. ",
};

export type AdFraming = "no_face" | "face" | "keep";

/** Coreografia de 8 s (4 gestos de 2 s) sorteada pela semente; igual para todas as cores do mesmo vídeo. */
export function adChoreography(kind: AdProductKind, framing: AdFraming, seed: number): string {
  const r = rng(seed);
  const m = MOVES[kind];
  const open = pick(r, m.open);
  const [mid1, mid2] = pickDistinct(r, m.middle, 2);
  const close = pick(r, m.close);
  const f = FRAMING[kind];
  const word = PRODUCT_WORD[kind];
  return (
    `Vertical ${kind === "footwear" ? "footwear" : "fashion"} ad clip ${f.camera}, natural daylight, real skin and real material texture. ` +
    `Use the attached photo as the first frame: same person, same ${word} and colour, same place. ONE continuous take, the camera stays locked in the same position the whole time, no cuts, no zoom. ` +
    f[framing] +
    `Choreography with exact timing: 0-2s the person ${open}. 2-4s ${mid1}. 4-6s ${mid2}. 6-8s ${close}. ` +
    PHYSICS[kind] +
    "No text, no captions, no logos, no speech; only soft ambient room sound."
  );
}

const DETAILS: Record<AdProductKind, string[]> = {
  clothing: [
    "A hand slowly runs its fingers over the fabric of the garment from the attached photo, then gently lifts the hem a little to show the texture. Very close framing on the fabric, shallow depth of field, real fibres visible.",
    "Very close shot of the collar and the shoulder seam of the garment from the attached photo; the camera slowly glides along the stitching. Real fibres visible, shallow depth of field.",
    "Close shot of the cuff and the sleeve of the garment from the attached photo; a hand rests on it and slowly turns the wrist. Real fabric texture, shallow depth of field.",
    "Two hands hold the garment from the attached photo up toward the camera by the shoulders, in a bright room, and turn it slowly to show the front and the fabric. No person visible except the hands.",
    "Close shot of the neckline and the small label of the garment from the attached photo; a finger gently lifts the collar to show it. Real fibres visible.",
  ],
  bottoms: [
    "Very close shot of the trousers from the attached photo at the thigh: two fingers pinch the fabric and gently stretch it, then let it go. Real fibres visible, shallow depth of field.",
    "Close shot of the waistband and the front pocket of the trousers from the attached photo; the camera slowly glides down along the seam. Real fabric texture.",
    "Close shot of the hem of the trousers from the attached photo over the shoe while the person takes one slow step. Real fabric texture, shallow depth of field.",
  ],
  footwear: [
    "A hand picks up one shoe from the attached photo from a light floor and slowly turns it to show the sole, then the side profile. Close framing on the shoe, shallow depth of field, real material texture.",
    "Macro close-up of the shoe from the attached photo standing on a low white block: the camera slowly glides from the toe along the side to the heel, showing the stitching, the material and the sole edge.",
    "A hand holds the pair of shoes from the attached photo by the heels, sole facing the camera, then slowly turns them to show the side. Close framing, real material texture.",
    "Low macro shot at floor level: the shoe from the attached photo on a light floor, a hand gently presses the upper near the toe to show the material, then the camera slowly moves to the heel and the collar.",
  ],
  bag: [
    "A hand slowly runs its fingers over the material of the bag from the attached photo, then over the hardware and the handle. Very close framing, shallow depth of field.",
    "The bag from the attached photo stands on a low white block; the camera slowly glides around it from the front to the side, showing stitching and hardware.",
  ],
  accessory: [
    "Macro close-up of the product from the attached photo; it turns slowly in the light so the material and the details are visible. Shallow depth of field.",
    "A hand holds the product from the attached photo close to the camera and slowly turns it to show every side. Shallow depth of field, real material texture.",
  ],
};

export function adDetailPrompt(kind: AdProductKind, seed: number): string {
  const r = rng(seed ^ 0x5bd1e995);
  return (
    "Vertical macro close-up filmed on an iPhone, natural daylight. " +
    pick(r, DETAILS[kind]) +
    " Slow, physically correct touch: fingers never pass through the product; the product keeps exactly the same shape and colour. No face, no text, no logos added, no speech."
  );
}

/** Cenários reais e claros, como nos anúncios validados (sorteado por vídeo). */
const SETTINGS = [
  "in a bright minimal studio with soft natural daylight, a plain light-grey wall and a light floor",
  "in a bright modern loft with white walls, a light polished-concrete floor, big windows with soft daylight and a tall mirror in the background",
  "in a bright apartment living room with warm white walls, a light wooden floor, a small wooden side table and a green plant, soft daylight",
  "in a calm minimal space with off-white plaster walls, a light stone floor and a low white block, soft window light",
];

/** Foto da primeira cor criada a partir da foto da loja. */
export function adModelShotPrompt(kind: AdProductKind, colorName: string, withAvatar: boolean, seed = 1): string {
  const studio = `Vertical ad photo shot on an iPhone ${pick(rng(seed ^ 0x27d4eb2d), SETTINGS)}. `;
  const ref = withAvatar ? "FIRST reference photo" : "reference photo";
  const exact = (word: string) => `EXACTLY the ${word} from the ${ref} in the colour "${colorName}": same colour, shape, material, sole, stitching, logo and every detail. `;
  if (kind === "footwear") {
    return (
      studio +
      "Low camera at ankle height, close to the floor. The frame shows only the lower legs and feet of a young adult, from just below the knees down to the floor, standing relaxed with both feet side by side, " +
      `wearing ${exact("pair of shoes")}` +
      "Plain neutral trousers ending just above the ankle, so the whole shoe is visible. The shoes are big and sharp in the lower half of the frame, centred, with soft contact shadows on the floor. No upper body, no face. Real material texture, no text, no logos added, no props."
    );
  }
  if (kind === "bottoms") {
    return (
      studio +
      "A young adult photographed from the waist down to the shoes (a little of a plain top visible, no face), standing relaxed and facing the camera, " +
      `wearing ${exact("trousers")}` +
      "Plain clean sneakers. The trousers fill most of the frame, centred. Real fabric texture, no text, no logos added, no props."
    );
  }
  if (kind === "bag") {
    return (
      studio +
      (withAvatar
        ? "The person from the SECOND reference photo (exactly the same face, hair, skin tone and body), framed from the chest up to the knees, calm neutral expression, natural skin texture, "
        : "A young adult photographed from the shoulders down to the knees (no face), ") +
      `standing relaxed and holding ${exact("bag")}` +
      "Plain neutral outfit so the bag stands out. The bag is big and sharp near the centre of the frame. No text, no logos added."
    );
  }
  if (kind === "accessory") {
    return (
      studio +
      "Close-up of a young adult wearing or holding " +
      exact("product") +
      "Only the part of the body that wears it is in frame (no face), plain neutral clothing. The product is big and sharp near the centre. Real skin, real material texture, no text, no logos added."
    );
  }
  return withAvatar
    ? studio +
        "The person from the SECOND reference photo (exactly the same face, hair, skin tone and body), framed from the chest up to mid-thigh, standing relaxed and facing the camera, calm neutral expression, " +
        `wearing EXACTLY the garment from the FIRST reference photo in the colour "${colorName}": same colour, cut, fabric, collar, buttons, logo and every detail. ` +
        "Plain neutral trousers. Natural skin texture with pores, no retouching, no plastic look. No text, no logos added, no props."
    : studio +
        "A young adult model photographed from the neck down (the frame starts just under the chin; no face), standing relaxed, facing the camera, arms down, " +
        `wearing EXACTLY the garment from the reference photo in the colour "${colorName}": same colour, cut, fabric, collar, buttons, logo and every detail. ` +
        "Plain neutral trousers. The garment fills most of the frame, upper body to mid-thigh, centred. Real skin, real fabric texture, no text, no logos added, no props.";
}

/** Fotos das outras cores: a mesma foto da primeira cor, só muda o produto. */
export function adNextColorPrompt(kind: AdProductKind, colorName: string): string {
  const word = PRODUCT_WORD[kind];
  return (
    "Two reference photos. Recreate the FIRST photo exactly (same person, same face if visible, same pose, same framing, same studio, same light, same floor, same trousers and outfit), " +
    `changing only the ${word} to EXACTLY the ${word} of the SECOND photo in the colour "${colorName}": same colour, shape, material and details. ` +
    `Vertical iPhone look, real material texture, no text. If the first photo shows no face, show no face.${kind === "footwear" ? " Keep the low ankle-height camera and the shoes fully visible." : ""}`
  );
}
