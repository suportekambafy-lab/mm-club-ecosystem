/**
 * Meta Conversions API — envio servidor-a-servidor.
 *
 * Usado pelo navegador (via capi.functions.ts) e pelos pagamentos (Purchase
 * quando uma venda passa a paga). O mesmo `event_id` no pixel e aqui faz o
 * Meta contar a compra uma só vez. Best-effort: nunca lança.
 */
import { META_PIXEL_ID } from "./pixel";

const GRAPH_VERSION = "v21.0";

export type MetaServerEvent = {
  eventName: string;
  eventId: string;
  eventSourceUrl?: string | null;
  /** "website" quando há navegador (IP + user agent); "system_generated" para webhooks. */
  actionSource?: "website" | "system_generated";
  eventTime?: number;
  custom?: Record<string, unknown>;
  user?: {
    email?: string | null;
    phone?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    externalId?: string | null;
    country?: string | null;
    city?: string | null;
    fbp?: string | null;
    fbc?: string | null;
    ip?: string | null;
    userAgent?: string | null;
  };
};

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hashed(value?: string | null): Promise<string | undefined> {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  return sha256(normalized);
}

/** Normaliza para o formato que o Meta pede antes do hash. */
export function normalizeForMeta(user: NonNullable<MetaServerEvent["user"]>) {
  return {
    email: user.email?.trim().toLowerCase() || null,
    phone: user.phone ? user.phone.replace(/[^\d]/g, "") || null : null,
    firstName: user.firstName?.trim().toLowerCase() || null,
    lastName: user.lastName?.trim().toLowerCase() || null,
    country: user.country?.trim().toLowerCase().slice(0, 2) || null,
    city: user.city ? user.city.trim().toLowerCase().replace(/[^a-zÀ-ɏ]/g, "") || null : null,
  };
}

export function metaCapiConfigured(): boolean {
  return Boolean(process.env.META_CAPI_ACCESS_TOKEN?.trim());
}

export async function sendMetaServerEvent(
  event: MetaServerEvent,
): Promise<{ sent: boolean; reason?: string }> {
  const token = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!token) return { sent: false, reason: "not_configured" };
  const u = event.user ?? {};
  const n = normalizeForMeta(u);

  const user_data: Record<string, unknown> = {
    em: await hashed(n.email),
    ph: await hashed(n.phone),
    fn: await hashed(n.firstName),
    ln: await hashed(n.lastName),
    country: await hashed(n.country),
    ct: await hashed(n.city),
    external_id: await hashed(u.externalId),
    fbp: u.fbp ?? undefined,
    fbc: u.fbc ?? undefined,
    client_ip_address: u.ip ?? undefined,
    client_user_agent: u.userAgent ?? undefined,
  };
  for (const key of Object.keys(user_data)) {
    if (user_data[key] === undefined) delete user_data[key];
  }

  const actionSource = event.actionSource ?? (u.userAgent ? "website" : "system_generated");
  const payload = {
    data: [
      {
        event_name: event.eventName,
        event_time: event.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: event.eventId,
        ...(event.eventSourceUrl ? { event_source_url: event.eventSourceUrl } : {}),
        action_source: actionSource,
        user_data,
        custom_data: event.custom ?? {},
      },
    ],
    ...(process.env.META_CAPI_TEST_EVENT_CODE
      ? { test_event_code: process.env.META_CAPI_TEST_EVENT_CODE }
      : {}),
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) {
      console.error("[meta-capi] rejeitado", event.eventName, res.status, (await res.text()).slice(0, 500));
      return { sent: false, reason: "rejected" };
    }
    console.log("[meta-capi] enviado", event.eventName, event.eventId);
    return { sent: true };
  } catch (err) {
    console.error("[meta-capi] falhou", event.eventName, err);
    return { sent: false, reason: "error" };
  }
}
