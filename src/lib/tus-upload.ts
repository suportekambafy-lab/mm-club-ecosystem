/**
 * Minimal browser tus 1.0 client (resumable, chunked uploads).
 *
 * Big videos (up to 5 GB) can't go up in one request: Cloudflare Stream's
 * basic direct upload stops at 200 MB and Supabase Storage's standard upload is
 * meant for small files. Both accept tus, so the file goes straight from the
 * browser to the storage provider in chunks and never passes through Vercel.
 */

const TUS_VERSION = "1.0.0";

function b64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function tusMetadata(meta: Record<string, string | null>): string {
  return Object.entries(meta)
    .map(([k, v]) => (v === null ? k : `${k} ${b64(v)}`))
    .join(",");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST to a tus endpoint to create an upload; returns its absolute URL. */
export async function tusCreate(
  endpoint: string,
  size: number,
  headers: Record<string, string>,
  metadata: Record<string, string | null>,
): Promise<string> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      ...headers,
      "Tus-Resumable": TUS_VERSION,
      "Upload-Length": String(size),
      "Upload-Metadata": tusMetadata(metadata),
    },
  });
  if (res.status !== 201) {
    const text = await res.text().catch(() => "");
    throw new Error(friendlyError(res.status, text));
  }
  const loc = res.headers.get("Location");
  if (!loc) throw new Error("O servidor de upload não devolveu o endereço do envio.");
  return new URL(loc, endpoint).toString();
}

async function tusOffset(url: string, headers: Record<string, string>): Promise<number> {
  const res = await fetch(url, {
    method: "HEAD",
    headers: { ...headers, "Tus-Resumable": TUS_VERSION },
  });
  if (!res.ok) throw new Error(`Upload HTTP ${res.status}`);
  return Number(res.headers.get("Upload-Offset") ?? "0");
}

/** PATCH the file to an existing tus upload URL, chunk by chunk, with retries. */
export async function tusSend(
  uploadUrl: string,
  file: Blob,
  opts: {
    chunkSize: number;
    headers?: Record<string, string>;
    onProgress?: (fraction: number) => void;
  },
): Promise<void> {
  const headers = opts.headers ?? {};
  let offset = 0;
  let failures = 0;
  opts.onProgress?.(0);
  while (offset < file.size) {
    const end = Math.min(offset + opts.chunkSize, file.size);
    try {
      const res = await fetch(uploadUrl, {
        method: "PATCH",
        headers: {
          ...headers,
          "Tus-Resumable": TUS_VERSION,
          "Upload-Offset": String(offset),
          "Content-Type": "application/offset+octet-stream",
        },
        body: file.slice(offset, end),
      });
      if (res.status === 409) {
        // Server has a different offset (e.g. after a dropped response): resync.
        offset = await tusOffset(uploadUrl, headers);
        continue;
      }
      if (res.status !== 204 && res.status !== 200) {
        const text = await res.text().catch(() => "");
        const err = new Error(friendlyError(res.status, text)) as Error & { fatal?: boolean };
        err.fatal = res.status >= 400 && res.status < 500 && res.status !== 423 && res.status !== 429;
        throw err;
      }
      const next = Number(res.headers.get("Upload-Offset"));
      offset = Number.isFinite(next) && next > offset ? next : end;
      failures = 0;
      opts.onProgress?.(offset / file.size);
    } catch (e) {
      if ((e as { fatal?: boolean }).fatal) throw e;
      failures += 1;
      if (failures > 8) {
        throw new Error("A ligação falhou várias vezes durante o envio. Tenta de novo.");
      }
      await sleep(Math.min(1000 * 2 ** (failures - 1), 20000));
      try {
        offset = await tusOffset(uploadUrl, headers);
      } catch {
        /* keep current offset and retry */
      }
    }
  }
  opts.onProgress?.(1);
}

function friendlyError(status: number, body: string): string {
  if (status === 413 || /maximum allowed size|too large|exceeded/i.test(body)) {
    return "Ficheiro maior do que o limite permitido pelo armazenamento.";
  }
  return `Upload HTTP ${status}${body ? `: ${body.slice(0, 200)}` : ""}`;
}
