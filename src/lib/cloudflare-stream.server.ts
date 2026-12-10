// Server-only helpers to talk to the Cloudflare Stream API.
// Do NOT import this from client code or module scope of *.functions.ts.

import { SignJWT, importJWK, importPKCS8 } from "jose";

const API_BASE = "https://api.cloudflare.com/client/v4";

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

type CfResponse<T> = {
  success: boolean;
  errors?: Array<{ message: string }>;
  result: T;
};

async function cfFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
  const token = requireEnv("CLOUDFLARE_STREAM_API_TOKEN");
  const res = await fetch(`${API_BASE}/accounts/${accountId}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const json = (await res.json()) as CfResponse<T>;
  if (!res.ok || !json.success) {
    const msg = json.errors?.map((e) => e.message).join("; ") ?? res.statusText;
    throw new Error(`Cloudflare Stream API error: ${msg}`);
  }
  return json.result;
}

export type CfLiveInput = {
  uid: string;
  rtmps: { url: string; streamKey: string };
  rtmpsPlayback?: { url: string; streamKey: string };
  webRTC?: { url: string };
  webRTCPlayback?: { url: string };
  meta?: Record<string, unknown>;
};

export async function createLiveInput(meta: { title: string }): Promise<CfLiveInput> {
  return cfFetch<CfLiveInput>("/stream/live_inputs", {
    method: "POST",
    body: JSON.stringify({
      meta: { name: meta.title },
      recording: RECORDING_SETTINGS,
    }),
  });
}

/**
 * Quanto tempo a Cloudflare espera depois de a ligação cair antes de fechar a
 * gravação. Com 30 s, cada falha de rede de mais de 30 s criava uma parte nova
 * (a live de 04/12 ficou em 15 partes). Com 5 min, uma ligação que volta a
 * tempo continua no mesmo ficheiro. Só o fim real da live fecha a gravação.
 */
export const RECORDING_TIMEOUT_SECONDS = 300;
const RECORDING_SETTINGS = {
  mode: "automatic",
  requireSignedURLs: true,
  timeoutSeconds: RECORDING_TIMEOUT_SECONDS,
} as const;

/** Aplica as definições de gravação atuais a um live input já criado. */
export async function applyLiveInputRecordingSettings(uid: string): Promise<void> {
  await cfFetch(`/stream/live_inputs/${uid}`, {
    method: "PUT",
    body: JSON.stringify({ recording: RECORDING_SETTINGS }),
  });
}

/** Force-close any recording still open on a live input (idempotent). */
export async function disableLiveInputRecording(uid: string): Promise<void> {
  await cfFetch(`/stream/live_inputs/${uid}`, {
    method: "PUT",
    body: JSON.stringify({
      recording: { mode: "automatic", requireSignedURLs: true, timeoutSeconds: 30 },
    }),
  });
}


export async function deleteLiveInput(uid: string): Promise<void> {
  await cfFetch(`/stream/live_inputs/${uid}`, { method: "DELETE" });
}

export async function deleteVideo(uid: string): Promise<void> {
  await cfFetch(`/stream/${uid}`, { method: "DELETE" });
}

export async function listVideosForLiveInput(uid: string): Promise<Array<{ uid: string; readyToStream: boolean; duration?: number; created?: string; status?: { state?: string } }>> {
  return cfFetch(`/stream/live_inputs/${uid}/videos`);
}

export async function getVideoDetails(uid: string): Promise<{ uid: string; duration?: number; readyToStream?: boolean }> {
  return cfFetch(`/stream/${uid}`);
}


export type CfDirectUpload = {
  uid: string;
  uploadURL: string;
};

export async function createDirectUpload(meta: Record<string, string>): Promise<CfDirectUpload> {
  return cfFetch<CfDirectUpload>("/stream/direct_upload", {
    method: "POST",
    body: JSON.stringify({
      maxDurationSeconds: 21600,
      requireSignedURLs: true,
      meta,
    }),
  });
}

function tusMeta(meta: Record<string, string | null>): string {
  return Object.entries(meta)
    .map(([k, v]) => (v === null ? k : `${k} ${Buffer.from(v, "utf8").toString("base64")}`))
    .join(",");
}

/**
 * Resumable (tus) direct creator upload. The basic direct upload above is
 * capped at 200 MB by Cloudflare; tus accepts files of any size (we cap at
 * 5 GB). The browser PATCHes the file in chunks straight to `uploadURL`.
 */
export async function createTusDirectUpload(sizeBytes: number, name: string): Promise<CfDirectUpload> {
  const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
  const token = requireEnv("CLOUDFLARE_STREAM_API_TOKEN");
  const res = await fetch(`${API_BASE}/accounts/${accountId}/stream?direct_user=true`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Tus-Resumable": "1.0.0",
      "Upload-Length": String(sizeBytes),
      "Upload-Metadata": tusMeta({
        name: name.slice(0, 200),
        maxDurationSeconds: "21600",
        requiresignedurls: null,
      }),
    },
  });
  const uploadURL = res.headers.get("Location");
  const uid = res.headers.get("stream-media-id");
  if (res.status !== 201 || !uploadURL || !uid) {
    const text = await res.text().catch(() => "");
    throw new Error(`Cloudflare Stream API error: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  return { uid, uploadURL };
}

/**
 * Sign a JWT to allow playback of a Cloudflare Stream video / live playback ID.
 * Requires a Stream Signing Key (PEM private key + key ID).
 */
export async function signPlaybackToken(
  videoUid: string,
  opts: { ttlSeconds?: number; downloadable?: boolean } = {},
): Promise<string> {
  const extra = opts.downloadable ? { downloadable: true } : {};
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (opts.ttlSeconds ?? 7200);

  // Without a signing key, ask Cloudflare to mint the token with the API token.
  // One extra API call per playback, but no private key has to be stored.
  if (!process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID || !process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM) {
    const result = await cfFetch<{ token: string }>(`/stream/${encodeURIComponent(videoUid)}/token`, {
      method: "POST",
      body: JSON.stringify({ exp, nbf: now, ...extra }),
    });
    return result.token;
  }

  const kid = requireEnv("CLOUDFLARE_STREAM_SIGNING_KEY_ID");
  const key = await importStreamSigningKey(requireEnv("CLOUDFLARE_STREAM_SIGNING_KEY_PEM"));

  return await new SignJWT({ sub: videoUid, kid, exp, nbf: now, ...extra })
    .setProtectedHeader({ alg: "RS256", kid })
    .setIssuedAt(now)
    .setNotBefore(now)
    .setExpirationTime(exp)
    .sign(key);
}

async function importStreamSigningKey(raw: string) {
  const material = decodeSecretMaterial(raw);

  const parsed = tryParseJson(material);
  if (parsed && typeof parsed === "object") {
    if ("jwk" in parsed && parsed.jwk && typeof parsed.jwk === "object") {
      return importJWK(parsed.jwk as Parameters<typeof importJWK>[0], "RS256");
    }
    if ("kty" in parsed) {
      return importJWK(parsed as Parameters<typeof importJWK>[0], "RS256");
    }
    for (const field of ["pem", "privateKey", "private_key", "key"] as const) {
      const value = (parsed as Record<string, unknown>)[field];
      if (typeof value === "string" && value.trim()) return importStreamSigningKey(value);
    }
  }

  const pem = material.replace(/\\n/g, "\n").trim();
  if (pem.includes("BEGIN RSA PRIVATE KEY")) {
    const { createPrivateKey } = await import("crypto");
    const keyObject = createPrivateKey({ key: pem, format: "pem", type: "pkcs1" });
    const pkcs8 = keyObject.export({ format: "pem", type: "pkcs8" });
    return importPKCS8(pkcs8.toString(), "RS256");
  }

  if (pem.includes("BEGIN PRIVATE KEY")) {
    return importPKCS8(pem, "RS256");
  }

  throw new Error("Cloudflare Stream signing key is not a supported private key format.");
}

function decodeSecretMaterial(raw: string): string {
  let value = raw.trim();
  const parsedString = tryParseJson(value);
  if (typeof parsedString === "string") value = parsedString.trim();
  value = value.replace(/\\n/g, "\n");

  if (value.includes("BEGIN") || value.startsWith("{")) return value;

  try {
    const decoded = Buffer.from(value, "base64").toString("utf8").trim();
    if (decoded.includes("BEGIN") || decoded.startsWith("{")) return decoded;
  } catch {
    /* keep original */
  }

  return value;
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * Espaço de armazenamento usado na conta Cloudflare Stream.
 * Quando o limite é excedido, o Cloudflare recusa QUALQUER ingest novo — foi
 * essa a causa silenciosa de lives que "correram" sem ficar gravadas.
 */
export async function getStorageUsage(): Promise<{
  usedMinutes: number;
  limitMinutes: number;
  full: boolean;
}> {
  const r = await cfFetch<{ totalStorageMinutes: number; totalStorageMinutesLimit: number }>(
    "/stream/storage-usage",
  );
  const usedMinutes = Number(r.totalStorageMinutes ?? 0);
  const limitMinutes = Number(r.totalStorageMinutesLimit ?? 0);
  return { usedMinutes, limitMinutes, full: limitMinutes > 0 && usedMinutes >= limitMinutes };
}

/** Pede à Cloudflare a versão MP4 de um vídeo (para descarregar). */
export async function enableVideoDownload(uid: string): Promise<{ url?: string; status?: string; percentComplete?: number }> {
  const r = await cfFetch<{ default?: { url?: string; status?: string; percentComplete?: number } }>(
    `/stream/${uid}/downloads`,
    { method: "POST" },
  );
  return r?.default ?? {};
}
