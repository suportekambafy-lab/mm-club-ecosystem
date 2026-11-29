import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Shared Realtime presence room for MMpay checkouts. Payload carries no personal data. */
export const CHECKOUT_LIVE_CHANNEL = "mmpay-checkout-live";
export type CheckoutStage = "viewing" | "filling" | "paying";
export type CheckoutPresence = { code: string; title: string; stage: CheckoutStage; method: string; amountCents: number; currency: string; since: string; active?: string; country?: string; city?: string; lat?: number; lng?: number };

/** Um visitante parado há mais do que isto deixa de contar como "no checkout" (como no Shopify). */
export const CHECKOUT_IDLE_MS = 5 * 60_000;
/** Visitante ativo: mexeu na página nos últimos 5 minutos (sem "active", conta desde que entrou). */
export function isActivePresence(p: Pick<CheckoutPresence, "since" | "active">, now: number): boolean {
  const t = Date.parse(p.active ?? p.since);
  return Number.isFinite(t) && now - t < CHECKOUT_IDLE_MS;
}

type Geo = { country?: string; city?: string; lat?: number; lng?: number };
let geoPromise: Promise<Geo> | null = null;
/** Approximate location only (city level); the IP itself is never shared. */
function loadGeo(): Promise<Geo> {
  geoPromise ??= fetch("https://get.geojs.io/v1/ip/geo.json").then(r => r.json()).then((g: Record<string, string>) => ({ country: g["country"], city: g["city"], lat: Number(g["latitude"]) || undefined, lng: Number(g["longitude"]) || undefined })).catch(() => ({}));
  return geoPromise;
}

export function useTrackCheckoutPresence(info: Omit<CheckoutPresence, "since" | "active"> | null) {
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const readyRef = useRef(false);
  const since = useRef(new Date().toISOString());
  const lastActive = useRef(Date.now());
  const sentActive = useRef(0);
  const tracked = useRef(false);
  const payload = useRef<Omit<CheckoutPresence, "since" | "active"> | null>(null);
  const [geo, setGeo] = useState<Geo>({});
  useEffect(() => { void loadGeo().then(g => setGeo(Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)) as Geo)); }, []);
  payload.current = info ? { ...info, ...geo } : null;
  const code = info?.code ?? null;

  const send = () => {
    const ch = channelRef.current;
    if (!readyRef.current || !ch || !payload.current) return false;
    sentActive.current = lastActive.current;
    tracked.current = true;
    void ch.track({ ...payload.current, since: since.current, active: new Date(lastActive.current).toISOString() });
    return true;
  };

  useEffect(() => {
    if (!code) return;
    const ch = supabase.channel(CHECKOUT_LIVE_CHANNEL, { config: { presence: { key: crypto.randomUUID() } } });
    channelRef.current = ch;
    ch.subscribe((s) => { if (s === "SUBSCRIBED") readyRef.current = true; });
    // Atividade na página: volta a aparecer se estava parado; renova no máximo 1x por minuto.
    const onActivity = () => {
      if (document.visibilityState === "hidden") return;
      lastActive.current = Date.now();
      if (!tracked.current || lastActive.current - sentActive.current > 60_000) send();
    };
    const events = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart", "input", "focus"] as const;
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onActivity);
    // Parado há 5 minutos: sai da lista do Live View.
    const idle = setInterval(() => {
      if (tracked.current && Date.now() - lastActive.current >= CHECKOUT_IDLE_MS) { tracked.current = false; void channelRef.current?.untrack(); }
    }, 15_000);
    return () => {
      events.forEach(e => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onActivity);
      clearInterval(idle);
      readyRef.current = false; tracked.current = false; channelRef.current = null; void supabase.removeChannel(ch);
    };
  }, [code]);

  const key = info ? `${info.stage}|${info.method}|${info.title}|${geo.city ?? ""}` : "";
  useEffect(() => {
    if (!info) return;
    lastActive.current = Date.now(); // mudar de etapa também é atividade
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (send() || tries > 60) clearInterval(t);
    }, 250);
    return () => clearInterval(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
