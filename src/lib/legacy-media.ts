// Imagens antigas (capas de cursos, módulos e aulas) ainda apontam para o
// Supabase do Lovable. Os mesmos ficheiros já estão no Supabase novo, por
// isso trocamos esses links por links assinados do projeto novo. Assim as
// capas continuam a aparecer quando o projeto antigo for desligado.

const LEGACY_HOST = "yarjxrbhxaawzdizmvlh.supabase.co";
const LEGACY_RE =
  /^https:\/\/yarjxrbhxaawzdizmvlh\.supabase\.co\/storage\/v1\/object\/(?:sign|public)\/([a-z0-9-]+)\/([^?#]+)/i;
const CACHE_KEY = "mm-legacy-media-v1";
const SIGN_TTL = 60 * 60 * 24 * 365 * 10;
const BUCKETS = new Set(["course-media", "studio-media", "community-media", "avatars", "mmpay-covers"]);

type Cache = Record<string, string>;

export function parseLegacyMediaUrl(url: string): { bucket: string; path: string } | null {
  if (!url.includes(LEGACY_HOST)) return null;
  const m = LEGACY_RE.exec(url);
  if (!m || !BUCKETS.has(m[1])) return null;
  try {
    return { bucket: m[1], path: decodeURIComponent(m[2]) };
  } catch {
    return { bucket: m[1], path: m[2] };
  }
}

function collect(value: unknown, out: Set<string>, depth = 0) {
  if (depth > 12 || value == null) return;
  if (typeof value === "string") {
    if (value.includes(LEGACY_HOST)) out.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collect(v, out, depth + 1);
    return;
  }
  if (typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) collect(v, out, depth + 1);
  }
}

/** Devolve uma cópia com os links antigos trocados (o original não muda). */
export function replaceLegacyMedia<T>(value: T, map: Cache, depth = 0): T {
  if (depth > 12 || value == null) return value;
  if (typeof value === "string") return ((map[value] ?? value) as unknown) as T;
  if (Array.isArray(value)) return value.map((v) => replaceLegacyMedia(v, map, depth + 1)) as unknown as T;
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = replaceLegacyMedia(v, map, depth + 1);
    }
    return out as T;
  }
  return value;
}

function readCache(): Cache {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cache) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Cache) {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Melhor esforço.
  }
}

/**
 * Prepara a tabela "link antigo → link novo" para todos os links antigos
 * encontrados em `value`. Só funciona com sessão iniciada (os ficheiros são
 * privados). Links que não for possível assinar ficam como estão.
 */
export async function resolveLegacyMedia(value: unknown): Promise<Cache> {
  const cache = readCache();
  if (typeof window === "undefined") return cache;
  const found = new Set<string>();
  collect(value, found);
  const missing = [...found].filter((u) => !cache[u]);
  if (!missing.length) return cache;

  const byBucket = new Map<string, Array<{ url: string; path: string }>>();
  for (const url of missing) {
    const parsed = parseLegacyMediaUrl(url);
    if (!parsed) continue;
    const list = byBucket.get(parsed.bucket) ?? [];
    list.push({ url, path: parsed.path });
    byBucket.set(parsed.bucket, list);
  }
  if (!byBucket.size) return cache;

  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) return cache;
    for (const [bucket, items] of byBucket) {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrls(
          items.map((i) => i.path),
          SIGN_TTL,
        );
      if (error || !data) continue;
      data.forEach((row, idx) => {
        if (row?.signedUrl && !row.error) cache[items[idx].url] = row.signedUrl;
      });
    }
    writeCache(cache);
  } catch {
    // Sem rede ou sem permissão: fica o link antigo.
  }
  return cache;
}

export function cachedLegacyMedia(): Cache {
  return readCache();
}

/** Troca os links antigos nas linhas acabadas de ler da base de dados. */
export async function withCurrentMedia<T>(rows: T): Promise<T> {
  return replaceLegacyMedia(rows, await resolveLegacyMedia(rows));
}
