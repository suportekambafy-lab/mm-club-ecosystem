/** Aparência do boneco. Guarda-se só isto; o desenho é feito no navegador. */
export const SKINS = ["#f6d3b8", "#e8b48f", "#cf9468", "#a86f47", "#7d4e31", "#583622"] as const;
export const HAIR_COLORS = [
  "#1f1a1c",
  "#4a2e20",
  "#7d4a26",
  "#b9762f",
  "#e0b45c",
  "#a8482e",
  "#9aa0a8",
  "#3d4f8a",
] as const;
export const SHIRTS = [
  "#072135",
  "#b9915b",
  "#f4f1ea",
  "#b8433f",
  "#2f7f6d",
  "#4a6fa5",
  "#6b4f8f",
  "#2b2b30",
  "#d98aa0",
  "#d9a23c",
] as const;
export const HAIR_STYLES = [
  ["curto", "Curto"],
  ["risco", "Risco ao lado"],
  ["comprido", "Comprido"],
  ["coque", "Coque"],
  ["caracois", "Caracóis"],
  ["afro", "Afro"],
  ["trancas", "Tranças"],
  ["lenco", "Lenço"],
  ["bone", "Boné"],
  ["careca", "Careca"],
] as const;
export const OUTFITS = [
  ["tshirt", "T-shirt"],
  ["camisa", "Camisa"],
  ["fato", "Fato"],
  ["hoodie", "Hoodie"],
] as const;
export const EXTRAS = [
  ["nenhum", "Nada"],
  ["oculos", "Óculos"],
  ["barba", "Barba"],
  ["auscultadores", "Auscultadores"],
] as const;

export type Look = {
  skin: string;
  hair: (typeof HAIR_STYLES)[number][0];
  hairColor: string;
  outfit: (typeof OUTFITS)[number][0];
  shirt: string;
  extra: (typeof EXTRAS)[number][0];
};
export const DEFAULT_LOOK: Look = {
  skin: SKINS[2],
  hair: "curto",
  hairColor: HAIR_COLORS[0],
  outfit: "fato",
  shirt: SHIRTS[0],
  extra: "barba",
};
