/**
 * Link that downloads the file straight away instead of opening it in a new tab.
 * Supabase storage sends `Content-Disposition: attachment` when the URL has `download=<name>`.
 */
export function directDownloadUrl(url: string, filename: string): string {
  try {
    const u = new URL(url);
    if (u.pathname.includes("/storage/v1/object/")) {
      u.searchParams.set("download", filename);
      return u.toString();
    }
  } catch {
    /* keep the original link */
  }
  return url;
}

/** File name with the right extension for a studio creative. */
export function creativeFilename(id: string, kind: string, url?: string): string {
  if (kind === "video") return `mm-studio-${id}.mp4`;
  const ext = /\.(png|jpe?g|webp)(?:\?|$)/i.exec(url ?? "")?.[1]?.toLowerCase() ?? "png";
  return `mm-studio-${id}.${ext === "jpeg" ? "jpg" : ext}`;
}
