import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Shared Realtime presence room for MMpay checkouts. Payload carries no personal data. */
export const CHECKOUT_LIVE_CHANNEL = "mmpay-checkout-live";
export type CheckoutStage = "viewing" | "filling" | "paying";
export type CheckoutPresence = { code: string; title: string; /** Checkout aberto por um link do Comercial (?ref= do lead). */ commercial?: boolean; stage: CheckoutStage; method: string; amountCents: number; currency: string; since: string; active?: string; left?: Partial<Record<CheckoutStage, string>>; country?: string; city?: string; lat?: number; lng?: number };

/** Um visitante parado há mais do que isto deixa de contar como "no checkout" (como no Shopify). */
export const CHECKOUT_IDLE_MS = 5 * 60_000;
/** Ninguém fica mais de 1 hora no mesmo checkout: depois disso é uma página esquecida aberta. */
export const CHECKOUT_MAX_MS = 60 * 60_000;
/** Página aberta há mais de 1 hora: já não conta como visitante. */
export function expiredPresence(p: Pick<CheckoutPresence, "since">, now: number): boolean {
  const t = Date.parse(p.since);
  return Number.isFinite(t) && now - t >= CHECKOUT_MAX_MS;
}
/** Visitante ativo: mexeu na página nos últimos 5 minutos (sem "active", conta desde que entrou). */
export function isActivePresence(p: Pick<CheckoutPresence, "since" | "active">, now: number): boolean {
  const t = Date.parse(p.active ?? p.since);
  return Number.isFinite(t) && now - t < CHECKOUT_IDLE_MS && !expiredPresence(p, now);
}

type Geo = { country?: string; city?: string; lat?: number; lng?: number };
let geoPromise: Promise<Geo> | null = null;
/** Approximate location only (city level); the IP itself is never shared. */
function loadGeo(): Promise<Geo> {
  geoPromise ??= fetch("https://get.geojs.io/v1/ip/geo.json").then(r => r.json()).then((g: Record<string, string>) => ({ country: g["country"], city: g["city"], lat: Number(g["latitude"]) || undefined, lng: Number(g["longitude"]) || undefined })).catch(() => ({}));
  return geoPromise;
}

/** O que o Live View guarda de cada visitante, incluindo quem já saiu há menos de 5 minutos. */
export type CheckoutVisitor = { key: string; p: CheckoutPresence; online: boolean; activeAt: number; lastSeen: number; stageAt: Partial<Record<CheckoutStage, number>> };

/** Junta o estado de presença atual com o que já se tinha visto, para manter quem saiu durante 5 minutos. */
export function mergeVisitors(prev: Record<string, CheckoutVisitor>, state: Record<string, CheckoutPresence[]>, now: number): Record<string, CheckoutVisitor> {
  const next: Record<string, CheckoutVisitor> = {};
  for (const [key, list] of Object.entries(state)) {
    const p = list[list.length - 1];
    if (!p?.code) continue;
    const old = prev[key];
    const stageAt: Partial<Record<CheckoutStage, number>> = { ...old?.stageAt };
    for (const [st, iso] of Object.entries(p.left ?? {})) { const t = Date.parse(iso ?? ""); if (Number.isFinite(t)) stageAt[st as CheckoutStage] = Math.max(stageAt[st as CheckoutStage] ?? 0, t); }
    if (old && old.p.stage !== p.stage) stageAt[old.p.stage] = Math.max(stageAt[old.p.stage] ?? 0, now);
    const activeAt = Date.parse(p.active ?? p.since);
    next[key] = { key, p, online: true, activeAt: Number.isFinite(activeAt) ? activeAt : now, lastSeen: now, stageAt };
  }
  for (const [key, v] of Object.entries(prev)) {
    if (next[key] || (v.online && expiredPresence(v.p, now))) continue;
    // Acabou de sair: se saiu por estar parado, conta desde a última atividade; se fechou a página, conta a partir de agora.
    const gone = v.online ? { ...v, online: false, lastSeen: now - v.activeAt >= CHECKOUT_IDLE_MS - 30_000 ? v.activeAt : now } : v;
    if (now - gone.lastSeen < CHECKOUT_IDLE_MS) next[key] = gone;
  }
  return next;
}

/** Visitante a mostrar: está ativo agora, ou saiu há menos de 5 minutos. */
export function visitorVisible(v: CheckoutVisitor, now: number): boolean {
  if (v.online && expiredPresence(v.p, now)) return false;
  return v.online ? now - v.activeAt < CHECKOUT_IDLE_MS : now - v.lastSeen < CHECKOUT_IDLE_MS;
}

/** Cada etapa conta quem lá esteve nos últimos 5 minutos (como no Shopify): passar à etapa seguinte não tira a pessoa da anterior. */
export function stageCounts(visitors: CheckoutVisitor[], now: number): Record<CheckoutStage, number> {
  const out: Record<CheckoutStage, number> = { viewing: 0, filling: 0, paying: 0 };
  for (const v of visitors) {
    for (const st of ["viewing", "filling", "paying"] as const) {
      const here = v.p.stage === st && visitorVisible(v, now);
      const t = v.stageAt[st];
      if (here || (t != null && now - t < CHECKOUT_IDLE_MS)) out[st]++;
    }
  }
  return out;
}

export function useTrackCheckoutPresence(info: Omit<CheckoutPresence, "since" | "active"> | null) {
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const readyRef = useRef(false);
  const since = useRef(new Date().toISOString());
  const lastActive = useRef(Date.now());
  const sentActive = useRef(0);
  const tracked = useRef(false);
  const payload = useRef<Omit<CheckoutPresence, "since" | "active"> | null>(null);
  const left = useRef<Partial<Record<CheckoutStage, string>>>({});
  const prevStage = useRef<CheckoutStage | null>(null);
  const [geo, setGeo] = useState<Geo>({});
  useEffect(() => { void loadGeo().then(g => setGeo(Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)) as Geo)); }, []);
  payload.current = info ? { ...info, ...geo } : null;
  const code = info?.code ?? null;

  const send = () => {
    if (Date.now() - Date.parse(since.current) >= CHECKOUT_MAX_MS) return true;
    const ch = channelRef.current;
    if (!readyRef.current || !ch || !payload.current) return false;
    sentActive.current = lastActive.current;
    tracked.current = true;
    void ch.track({ ...payload.current, since: since.current, active: new Date(lastActive.current).toISOString(), left: left.current });
    return true;
  };

  useEffect(() => {
    if (!code) return;
    const ch = supabase.channel(CHECKOUT_LIVE_CHANNEL, { config: { presence: { key: crypto.randomUUID() } } });
    channelRef.current = ch;
    ch.subscribe((s) => { if (s === "SUBSCRIBED") readyRef.current = true; });
    // Atividade na página: volta a aparecer se estava parado; renova no máximo 1x por minuto.
    // O browser também gera "pointermove" falsos quando a página mexe por baixo do rato parado,
    // por isso só conta se o rato andou mesmo alguns píxeis.
    let lastX = -1, lastY = -1;
    const onActivity = (e?: Event) => {
      if (document.visibilityState === "hidden") return;
      if (e && e.type === "pointermove") {
        const pe = e as PointerEvent;
        if (!pe.isTrusted || (Math.abs(pe.clientX - lastX) < 6 && Math.abs(pe.clientY - lastY) < 6)) return;
        lastX = pe.clientX; lastY = pe.clientY;
      } else if (e && !e.isTrusted) return;
      lastActive.current = Date.now();
      if (!tracked.current || lastActive.current - sentActive.current > 60_000) send();
    };
    const events = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart", "input", "focus"] as const;
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onActivity);
    // Parado há 5 minutos: sai da lista do Live View.
    // Também sai ao fim de 1 hora no mesmo checkout, mesmo com atividade (página esquecida aberta).
    const idle = setInterval(() => {
      const stale = Date.now() - lastActive.current >= CHECKOUT_IDLE_MS || Date.now() - Date.parse(since.current) >= CHECKOUT_MAX_MS;
      if (tracked.current && stale) { tracked.current = false; void channelRef.current?.untrack(); }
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
    if (prevStage.current && prevStage.current !== info.stage) left.current = { ...left.current, [prevStage.current]: new Date().toISOString() };
    prevStage.current = info.stage;
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (send() || tries > 60) clearInterval(t);
    }, 250);
    return () => clearInterval(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
