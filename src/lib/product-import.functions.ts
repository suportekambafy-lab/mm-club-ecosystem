import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeProductUrl } from "./product-lab-mine.server";
import { formatPrice, get, plain, scrapeProduct } from "./product-scrape.server";

const BUCKET = "studio-media";
const SIGN_TTL = 60 * 60 * 24 * 365 * 10;
const MAX_PHOTOS = 6;

export type ImportedProduct = {
  name: string;
  description: string | null;
  price: string | null;
  category: string | null;
  photos: string[];
  source: string;
};

export const importProductFromUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ url: z.string().min(4).max(2000) }).parse(v))
  .handler(async ({ data, context }): Promise<ImportedProduct> => {
    const { supabase, userId } = context;
    const clean = normalizeProductUrl(data.url);
    if (!clean) throw new Error("Este link não parece válido. Copia o endereço completo da página do produto.");
    const u = new URL(clean);
    const found = await scrapeProduct(u);
    if (!found.name) throw new Error("Não consegui ler esta página. Tenta outro link ou preenche à mão.");

    const photos: string[] = [];
    for (const src of found.images.slice(0, MAX_PHOTOS * 2)) {
      if (photos.length >= MAX_PHOTOS) break;
      const res = await get(src, "image/avif,image/webp,image/png,image/jpeg,image/*", 15_000);
      const type = res?.headers.get("content-type")?.split(";")[0] ?? "";
      if (!res || !type.startsWith("image/") || type.includes("svg")) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength < 4_000 || bytes.byteLength > 10_000_000) continue; // ícones e ficheiros enormes
      const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("avif") ? "avif" : "jpg";
      const path = `${userId}/products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: false });
      if (up.error) continue;
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGN_TTL);
      if (signed.data?.signedUrl) photos.push(signed.data.signedUrl);
    }

    return {
      name: plain(found.name, 160) ?? found.name,
      description: plain(found.description) ?? null,
      price: formatPrice(found.price, found.currency),
      category: plain(found.category, 120) ?? null,
      photos,
      source: u.hostname.replace(/^www\./, ""),
    };
  });
