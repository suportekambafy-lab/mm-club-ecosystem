
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
/** Ver SAFE_MODE_PUBLIC_READ_HEADER em outbound-shim.server.ts (leitura pública, sem credenciais). */
const PUBLIC_READ = { "x-mm-public-read": "1" };


export type Found = { name?: string; description?: string; price?: number | string; currency?: string; category?: string; images: string[] };

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

export function plain(html: string | undefined | null, max = 600): string | undefined {
  if (!html) return undefined;
  const t = decode(String(html).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  return t ? (t.length > max ? `${t.slice(0, max - 1)}…` : t) : undefined;
}

export function absolute(src: string, base: URL): string | null {
  try {
    const u = new URL(src.startsWith("//") ? `https:${src}` : src, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function imagesOf(v: unknown): string[] {
  if (!v) return [];
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(imagesOf);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return imagesOf(o.url ?? o.contentUrl ?? o.src);
  }
  return [];
}

function findProduct(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findProduct(n);
      if (f) return f;
    }
    return null;
  }
  const o = node as Record<string, unknown>;
  const t = o["@type"];
  if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) return o;
  return findProduct(o["@graph"]) ?? findProduct(o.mainEntity);
}

function fromJsonLd(html: string): Found {
  const out: Found = { images: [] };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const p = findProduct(data);
    if (!p) continue;
    out.name ??= typeof p.name === "string" ? p.name : undefined;
    out.description ??= typeof p.description === "string" ? p.description : undefined;
    out.category ??= typeof p.category === "string" ? p.category : undefined;
    out.images.push(...imagesOf(p.image));
    const offers = Array.isArray(p.offers) ? p.offers[0] : p.offers;
    if (offers && typeof offers === "object") {
      const o = offers as Record<string, unknown>;
      out.price ??= (o.price ?? o.lowPrice) as string | number | undefined;
      out.currency ??= o.priceCurrency as string | undefined;
    }
  }
  return out;
}

function meta(html: string, key: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)\\s*=\\s*["']${key}["'][^>]*>`, "gi");
  for (const tag of html.match(re) ?? []) {
    const c = tag.match(/content\s*=\s*["']([^"']*)["']/i);
    if (c?.[1]) out.push(decode(c[1]));
  }
  return out;
}

export async function get(url: string, accept: string, timeoutMs = 12_000): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8", ...PUBLIC_READ },
    });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

/** Lojas Shopify expõem /products/<handle>.js com fotos e preço. */
async function fromShopify(u: URL): Promise<Found | null> {
  const m = u.pathname.match(/\/products\/[^/?#]+/);
  if (!m) return null;
  const res = await get(`${u.origin}${m[0]}.js`, "application/json");
  if (!res) return null;
  try {
    const j = (await res.json()) as { title?: string; description?: string; price?: number; images?: string[]; type?: string };
    if (!j.title) return null;
    return {
      name: j.title,
      description: j.description,
      price: typeof j.price === "number" ? (j.price / 100).toFixed(2) : undefined,
      category: j.type || undefined,
      images: j.images ?? [],
    };
  } catch {
    return null;
  }
}

const BLOCKED = /just a moment|attention required|access denied|lo sentimos|robot check|captcha|are you a robot|forbidden|^\s*$/i;

/** Leitor público, para lojas que bloqueiam pedidos diretos. */
async function fromReader(url: string): Promise<Found | null> {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      signal: AbortSignal.timeout(20_000),
      headers: { Accept: "application/json", "X-With-Images-Summary": "true", "User-Agent": UA },
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { data?: { title?: string; description?: string; content?: string; images?: Record<string, string> } };
    const d = j.data;
    if (!d?.title || BLOCKED.test(d.title)) return null;
    const price = d.content?.match(/(\d{1,5}(?:[.,]\d{2}))\s?(€|EUR|\$|USD|£|R\$|Kz|AOA)/i) ?? d.content?.match(/(€|\$|£|R\$)\s?(\d{1,5}(?:[.,]\d{2}))/);
    return {
      name: d.title,
      description: d.description,
      price: price ? price[0] : undefined,
      images: Object.values(d.images ?? {}),
    };
  } catch {
    return null;
  }
}

export function formatPrice(price: number | string | undefined, currency: string | undefined): string | null {
  if (price === undefined || price === null || price === "") return null;
  const n = typeof price === "number" ? price : Number(String(price).replace(",", "."));
  if (!Number.isFinite(n) || typeof price === "string" && /[^\d.,\s]/.test(price)) return String(price).trim() || null;
  try {
    return new Intl.NumberFormat("pt-PT", { style: "currency", currency: (currency || "EUR").toUpperCase() }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency ?? ""}`.trim();
  }
}


/** Lê nome, descrição, preço e fotos de uma página de produto (sem guardar nada). */
export async function scrapeProduct(u: URL): Promise<Found> {
  const found: Found = { images: [] };
  const merge = (f: Found | null) => {
    if (!f) return;
    found.name ??= f.name;
    found.description ??= f.description;
    found.price ??= f.price;
    found.currency ??= f.currency;
    found.category ??= f.category;
    found.images.push(...f.images);
  };
  const shop = await fromShopify(u);
  merge(shop);
  const page = await get(u.toString(), "text/html,application/xhtml+xml");
  let html = page ? (await page.text()).slice(0, 2_000_000) : "";
  const title = plain(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1], 160) ?? "";
  // Páginas de bloqueio (Cloudflare, Amazon, etc.) não contam.
  if (BLOCKED.test(title)) html = "";
  const ld = html ? fromJsonLd(html) : null;
  merge(ld);
  // Sem dados estruturados de produto: o leitor público costuma dar melhor nome, preço e fotos.
  if (!shop && !ld?.name) merge(await fromReader(u.toString()));
  if (html) {
    merge({
      name: meta(html, "og:title")[0] ?? (title || undefined),
      description: meta(html, "og:description")[0] ?? meta(html, "description")[0],
      price: meta(html, "product:price:amount")[0] ?? meta(html, "og:price:amount")[0],
      currency: meta(html, "product:price:currency")[0] ?? meta(html, "og:price:currency")[0],
      images: [...meta(html, "og:image"), ...meta(html, "og:image:secure_url"), ...meta(html, "twitter:image")],
    });
  }
  // Nunca devolver o título de uma página de bloqueio como nome do produto.
  if (found.name && BLOCKED.test(found.name)) {
    found.name = undefined;
    found.images = [];
  }
  found.images = Array.from(new Set(found.images.map((i) => absolute(i, u)).filter((i): i is string => !!i)));
  return found;
}
