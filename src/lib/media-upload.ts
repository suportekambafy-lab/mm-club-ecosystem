import { supabase } from "@/integrations/supabase/client";
import { assertUploadAllowed, type UploadKind } from "@/lib/security/uploads";
import { tusCreate, tusSend } from "@/lib/tus-upload";

// 10 years in seconds — signed URLs are the only reliable way to serve
// media from private buckets in <img>/<video> tags without auth headers.
const SIGN_TTL = 60 * 60 * 24 * 365 * 10;

export type MediaBucket = "course-media" | "lesson-videos" | "studio-media" | "community-media" | "avatars";

export async function uploadMedia(
  bucket: MediaBucket,
  file: File,
  keyPrefix: string,
  kind?: UploadKind,
  onProgress?: (fraction: number) => void,
): Promise<{ url: string; path: string }> {
  assertUploadAllowed(file, kind ?? (bucket === "lesson-videos" ? "video" : "media"));

  const ext = file.name.split(".").pop() || "bin";
  const safe = keyPrefix.replace(/[^a-zA-Z0-9-_/]/g, "-");
  const path = `${safe}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  if (file.size > RESUMABLE_FROM) {
    await uploadResumable(bucket, path, file, onProgress);
  } else {
    const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: "31536000",
      upsert: false,
      contentType: file.type || undefined,
    });
    if (upErr) throw upErr;
    onProgress?.(1);
  }

  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, SIGN_TTL);
  if (error || !data) throw error ?? new Error("Falha ao gerar URL");
  return { url: data.signedUrl, path };
}

// Above this size files go up in 6 MB chunks (tus), so videos up to 5 GB work,
// a dropped connection resumes instead of starting over, and progress is real.
const RESUMABLE_FROM = 6 * 1024 * 1024;
const SUPABASE_TUS_CHUNK = 6 * 1024 * 1024; // Supabase requires exactly 6 MB chunks

function storageTusEndpoint(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
  const u = new URL(base);
  // Direct storage host is recommended by Supabase for large uploads.
  const m = u.hostname.match(/^([a-z0-9]+)\.supabase\.co$/);
  const host = m ? `${m[1]}.storage.supabase.co` : u.host;
  return `${u.protocol}//${host}/storage/v1/upload/resumable`;
}

async function uploadResumable(
  bucket: MediaBucket,
  path: string,
  file: File,
  onProgress?: (fraction: number) => void,
) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessão expirada. Entra de novo e repete o envio.");
  const apikey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";
  const headers = { authorization: `Bearer ${token}`, apikey, "x-upsert": "false" };
  const url = await tusCreate(storageTusEndpoint(), file.size, headers, {
    bucketName: bucket,
    objectName: path,
    contentType: file.type || "application/octet-stream",
    cacheControl: "31536000",
  });
  await tusSend(url, file, { chunkSize: SUPABASE_TUS_CHUNK, headers, onProgress });
}
