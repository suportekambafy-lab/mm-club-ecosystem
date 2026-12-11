// Lê um link de produto para o "Anúncio que vende": nome, preço, preço antigo e uma foto por cor.
// Lojas Shopify: /products/<handle>.js traz as opções e a foto de cada variante.
// Outras lojas: JSON-LD ProductGroup/hasVariant (cor + imagem) e, em último caso, as fotos da página.
import { absolute, formatPrice, get, plain, scrapeProduct } from "./product-scrape.server";

export type AdColor = { name: string; image: string };
export type AdProductLink = {
  name: string;
  price: string | null;
  oldPrice: string | null;
  brand: string | null;
  colors: AdColor[];
  /** Outras fotos do produto, para escolher à mão quando a loja não diz as cores. */
  images: string[];
  source: string;
};

const COLOR_OPTION = /^(colou?rs?|cor(es)?|colore?s?|couleurs?|farbe|kleur|färg|colour way|colorway)$/i;

type ShopifyVariant = {
  option1?: string | null;
  option2?: string | null;
  option3?: string | null;
  price?: number;
  compare_at_price?: number | null;
  available?: boolean;
  featured_image?: { src?: string } | null;
};
type ShopifyProduct = {
  title?: string;
  vendor?: string;
  price?: number;
  compare_at_price?: number | null;
  compare_at_price_max?: number | null;
  options?: Array<{ name?: string; position?: number; values?: string[] } | string>;
  variants?: ShopifyVariant[];
  images?: string[];
  media?: Array<{ src?: string; alt?: string | null; media_type?: string }>;
};

function cents(v: number | null | undefined): string | null {
  return typeof v === "number" && v > 0 ? (v / 100).toFixed(2) : null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

async function fromShopify(u: URL, currency: string | undefined): Promise<Omit<AdProductLink, "source"> | null> {
  const m = u.pathname.match(/\/products\/[^/?#]+/);
  if (!m) return null;
  const res = await get(`${u.origin}${m[0]}.js`, "application/json");
  if (!res) return null;
  let j: ShopifyProduct;
  try {
    j = (await res.json()) as ShopifyProduct;
  } catch {
    return null;
  }
  if (!j.title) return null;
  const images = (j.images ?? []).map((i) => absolute(i, u)).filter((i): i is string => !!i);
  const options = (j.options ?? []).map((o, i) => (typeof o === "string" ? { name: o, position: i + 1 } : { name: o.name ?? "", position: o.position ?? i + 1 }));
  const colorOpt = options.find((o) => COLOR_OPTION.test(o.name.trim()));
  const colors: AdColor[] = [];
  if (colorOpt) {
    const key = `option${colorOpt.position}` as "option1" | "option2" | "option3";
    const seen = new Set<string>();
    for (const v of j.variants ?? []) {
      const name = String(v[key] ?? "").trim();
      if (!name || seen.has(name)) continue;
      let image = v.featured_image?.src ? absolute(v.featured_image.src, u) : null;
      if (!image) {
        // Sem foto na variante: procurar pelo texto alternativo ou pelo nome do ficheiro.
        const n = norm(name);
        const byAlt = (j.media ?? []).find((md) => md.alt && norm(md.alt).includes(n));
        image = byAlt?.src ? absolute(byAlt.src, u) : null;
        image ??= images.find((i) => norm(decodeURIComponent(i.split("/").pop() ?? "")).includes(n)) ?? null;
      }
      if (!image) continue;
      seen.add(name);
      colors.push({ name, image });
    }
  }
  const variant = (j.variants ?? []).find((v) => v.available !== false) ?? j.variants?.[0];
  const priceC = variant?.price ?? j.price;
  const oldC = variant?.compare_at_price ?? j.compare_at_price ?? null;
  return {
    name: j.title,
    price: formatPrice(cents(priceC) ?? undefined, currency),
    oldPrice: oldC && priceC && oldC > priceC ? formatPrice(cents(oldC) ?? undefined, currency) : null,
    brand: j.vendor?.trim() || null,
    colors,
    images,
  };
}

/** JSON-LD: ProductGroup.hasVariant ou vários Product com "color". */
function colorsFromJsonLd(html: string, base: URL): AdColor[] {
  const out: AdColor[] = [];
  const seen = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const o = node as Record<string, unknown>;
    const color = typeof o.color === "string" ? o.color.trim() : "";
    const img = Array.isArray(o.image) ? o.image[0] : o.image;
    const src = typeof img === "string" ? img : img && typeof img === "object" ? String((img as Record<string, unknown>).url ?? "") : "";
    if (color && src && !seen.has(color)) {
      const abs = absolute(src, base);
      if (abs) {
        seen.add(color);
        out.push({ name: color, image: abs });
      }
    }
    visit(o["@graph"]);
    visit(o.hasVariant);
    visit(o.mainEntity);
  };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
      /* JSON inválido: ignorar */
    }
  }
  return out;
}

function currencyOf(html: string): string | undefined {
  return (
    html.match(/<meta[^>]+(?:product:price:currency|og:price:currency)["'][^>]+content=["']([A-Z]{3})/i)?.[1] ??
    html.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/)?.[1]
  );
}

export async function readAdProductLink(u: URL): Promise<AdProductLink> {
  const page = await get(u.toString(), "text/html,application/xhtml+xml");
  const html = page ? (await page.text()).slice(0, 2_000_000) : "";
  const currency = currencyOf(html) ?? "EUR";
  const source = u.hostname.replace(/^www\./, "");

  const shop = await fromShopify(u, currency);
  if (shop) {
    if (shop.colors.length < 2 && html) {
      const ld = colorsFromJsonLd(html, u);
      if (ld.length > shop.colors.length) shop.colors = ld;
    }
    return { ...shop, name: plain(shop.name, 120) ?? shop.name, source };
  }

  const found = await scrapeProduct(u);
  if (!found.name) throw new Error("Não consegui ler esta página. Tenta outro link ou junta as fotos à mão.");
  return {
    name: plain(found.name, 120) ?? found.name,
    price: formatPrice(found.price, found.currency ?? currency),
    oldPrice: null,
    brand: null,
    colors: html ? colorsFromJsonLd(html, u) : [],
    images: found.images.slice(0, 12),
    source,
  };
}
