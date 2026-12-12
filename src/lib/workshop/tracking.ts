import { trackMeta } from "@/lib/meta/pixel";

/**
 * Eventos da inscrição no workshop: Lead + CompleteRegistration para a Meta (pixel + API de
 * conversões, mesmo event_id) e para o TikTok. NUNCA enviar Purchase daqui (pedido do victor).
 */

/** ID do pixel do TikTok. Vazio = desligado (falta o victor enviar o ID). */
export const TIKTOK_PIXEL_ID = "";

declare global {
  interface Window {
    ttq?: { load: (id: string) => void; page: () => void; track: (e: string, d?: Record<string, unknown>, o?: Record<string, unknown>) => void; identify?: (d: Record<string, unknown>) => void } & Record<string, unknown>;
    TiktokAnalyticsObject?: string;
  }
}

/** Carrega o pixel do TikTok só nas páginas do workshop (se houver ID). */
export function loadTikTokPixel(): void {
  if (typeof window === "undefined" || !TIKTOK_PIXEL_ID || window.ttq) return;
  /* Snippet oficial do TikTok, condensado. */
  const w = window as any;
  const t = "ttq";
  w.TiktokAnalyticsObject = t;
  const ttq: any = (w[t] = w[t] || []);
  ttq.methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
  ttq.setAndDefer = (o: any, m: string) => { o[m] = (...a: unknown[]) => { o.push([m, ...a]); }; };
  for (const m of ttq.methods) ttq.setAndDefer(ttq, m);
  ttq.load = (id: string) => {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${id}&lib=${t}`;
    document.head.appendChild(s);
  };
  ttq.load(TIKTOK_PIXEL_ID);
  ttq.page();
}

async function sha256Hex(v: string): Promise<string | null> {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v.trim().toLowerCase()));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Dispara os eventos de inscrição. Nunca lança nem espera pela rede. */
export function trackWorkshopSignup(r: { id: string | null; name: string; email: string; phone: string }): void {
  const parts = r.name.trim().split(/\s+/);
  const user = { email: r.email, phone: r.phone, firstName: parts[0] || null, lastName: parts.length > 1 ? parts[parts.length - 1] : null };
  const key = r.id ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const data = { content_name: "Workshop Marca Milionária", content_type: "workshop" };
  void trackMeta("Lead", data, user, { eventId: `workshop_lead_${key}` });
  void trackMeta("CompleteRegistration", data, user, { eventId: `workshop_reg_${key}` });

  if (TIKTOK_PIXEL_ID && window.ttq) {
    void (async () => {
      try {
        const [email, phone] = await Promise.all([sha256Hex(r.email), sha256Hex(r.phone)]);
        window.ttq?.identify?.({ email, phone_number: phone });
        window.ttq?.track("SubmitForm", { content_name: data.content_name }, { event_id: `workshop_lead_${key}` });
        window.ttq?.track("CompleteRegistration", { content_name: data.content_name }, { event_id: `workshop_reg_${key}` });
      } catch {
        /* ignore */
      }
    })();
  }
}
