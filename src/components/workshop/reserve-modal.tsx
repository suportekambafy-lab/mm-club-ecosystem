import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Check, ChevronDown, Loader2, Lock, X } from "lucide-react";
import { PAISES_TEL_TODOS, validarTelefone } from "@/lib/aplicacao/config";
import { buildInternationalPhone, findCountry } from "@/lib/mmpay/countries";
import { getVisitorCountry } from "@/lib/mmpay.functions";
import { reserveWorkshopSeat } from "@/lib/workshop/workshop.functions";
import {
  WORKSHOP_STORAGE_KEY,
  normalizePhone,
  sessionLabel,
  workshopSessionFor,
  type StoredWorkshopReservation,
} from "@/lib/workshop/session";
import { readCookie, trackWorkshopSignup } from "@/lib/workshop/tracking";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref", "fbclid", "ttclid"] as const;
const ATTR_KEY = "workshop_attribution";

/** Guarda as UTMs da primeira visita desta aba, para não se perderem ao navegar. */
export function captureWorkshopAttribution() {
  try {
    const p = new URLSearchParams(window.location.search);
    const prev = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}") as Record<string, string>;
    const next: Record<string, string> = { ...prev };
    let changed = false;
    for (const k of UTM_KEYS) {
      const v = p.get(k);
      if (v) { next[k] = v.slice(0, 200); changed = true; }
    }
    if (!prev.landingUrl) { next.landingUrl = window.location.href.slice(0, 1000); changed = true; }
    if (!prev.referrer && document.referrer) { next.referrer = document.referrer.slice(0, 1000); changed = true; }
    // fbc a partir do fbclid, quando o pixel ainda não criou o cookie.
    if (next.fbclid && !prev.fbc) { next.fbc = `fb.1.${Date.now()}.${next.fbclid}`; changed = true; }
    if (changed) sessionStorage.setItem(ATTR_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function guessCountryFromBrowser(): string {
  const langs = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
  for (const l of langs) {
    const region = l?.split("-")[1]?.toUpperCase();
    if (region && findCountry(region)) return region;
  }
  if (langs.some((l) => l?.toLowerCase().startsWith("pt-br"))) return "BR";
  return "PT";
}

export function WorkshopReserveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const reserve = useServerFn(reserveWorkshopSeat);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("PT");
  const [countryTouched, setCountryTouched] = useState(false);
  const [phone, setPhone] = useState("");
  // Já marcada a pedido do victor (12/12/2026); continua obrigatória e a pessoa pode desmarcar.
  const [consent, setConsent] = useState(true);
  const [website, setWebsite] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const nameRef = useRef<HTMLInputElement>(null);

  // Deteção do indicativo: IP (Vercel) → língua do navegador → Portugal.
  useEffect(() => {
    setCountry((c) => (countryTouched ? c : guessCountryFromBrowser()));
    let alive = true;
    getVisitorCountry()
      .then((r) => { if (alive && r.country && findCountry(r.country) && !countryTouched) setCountry(r.country); })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recalcula a sessão sempre que o modal abre e a cada 30 s (abas antigas não ficam com data expirada).
  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    const f = setTimeout(() => nameRef.current?.focus(), 80);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { clearInterval(t); clearTimeout(f); window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, busy, onClose]);

  const session = useMemo(() => workshopSessionFor(now), [now]);
  const dial = findCountry(country)?.dial ?? "351";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const n = name.trim().replace(/\s+/g, " ");
    if (n.length < 2 || !n.includes(" ")) return setErr("Escreve o teu nome completo.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setErr("Confirma o teu email.");
    const digits = phone.replace(/\D/g, "");
    const phoneErr = phone.trim().startsWith("+") ? (digits.length < 8 ? "Confirma o teu WhatsApp." : null) : validarTelefone(country, digits);
    if (phoneErr) return setErr(phoneErr);
    if (!consent) return setErr("Para receberes o link, aceita os avisos por WhatsApp.");

    const intl = buildInternationalPhone(country, phone);
    const normalized = normalizePhone(intl);
    let attr: Record<string, string> = {};
    try { attr = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}"); } catch { /* noop */ }

    setBusy(true);
    // Sessão calculada no momento do clique; o servidor confirma com o relógio dele.
    const clickSession = workshopSessionFor(new Date());
    let stored: StoredWorkshopReservation = {
      id: null, name: n, email: email.trim().toLowerCase(), phone: normalized,
      sessionDate: clickSession.date, sessionTime: clickSession.time, sessionStartsAt: clickSession.startsAt,
      createdAt: new Date().toISOString(), goal: null,
    };
    try {
      const res = await Promise.race([
        reserve({
          data: {
            name: n, email: stored.email, phone: intl, phoneCountry: country, consent: true, website,
            utm_source: attr.utm_source, utm_medium: attr.utm_medium, utm_campaign: attr.utm_campaign,
            utm_content: attr.utm_content, utm_term: attr.utm_term, ref: attr.ref, fbclid: attr.fbclid, ttclid: attr.ttclid,
            fbc: readCookie("_fbc") ?? attr.fbc ?? null, fbp: readCookie("_fbp"),
            referrer: attr.referrer, landingUrl: attr.landingUrl ?? window.location.href,
          },
        }),
        new Promise<null>((r) => setTimeout(() => r(null), 8000)),
      ]);
      if (res && !res.ok) { setBusy(false); return setErr("Muitas inscrições seguidas a partir desta ligação. Tenta daqui a pouco."); }
      if (res && res.ok) stored = { ...stored, id: res.id, sessionDate: res.sessionDate, sessionTime: res.sessionTime, sessionStartsAt: res.sessionStartsAt };
    } catch {
      // Falha de rede: a pessoa segue na mesma para a confirmação, com a sessão calculada no clique.
    }
    try { sessionStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(stored)); localStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(stored)); } catch { /* noop */ }
    trackWorkshopSignup({ id: stored.id, name: stored.name, email: stored.email, phone: stored.phone });
    void navigate({ to: "/workshop/confirmado" });
  }

  if (!open) return null;
  const field = "w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3.5 text-[15px] text-white placeholder:text-white/35 outline-none transition focus:border-[#C5A059] focus:bg-white/[0.06]";

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="ws-modal-title">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div className="ws-border-anim relative max-h-[94dvh] w-full overflow-y-auto rounded-t-3xl border border-[#C5A059]/25 bg-[#0d0d0d] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-7">
        <button type="button" onClick={() => !busy && onClose()} aria-label="Fechar" className="absolute right-4 top-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
          <X className="h-5 w-5" />
        </button>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#C5A059]">Vaga gratuita</p>
        <h2 id="ws-modal-title" className="mt-1.5 pr-8 text-[22px] font-extrabold leading-tight text-white">Reserva a tua vaga no workshop</h2>
        <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-[#C5A059]/25 bg-[#C5A059]/[0.08] px-3.5 py-2.5 text-sm text-white/90">
          <CalendarClock className="h-4 w-4 shrink-0 text-[#C5A059]" />
          <span>Sessão: <strong className="text-white">{sessionLabel(session.date, session.time, now)}</strong> <span className="text-white/55">(Lisboa)</span></span>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-3.5" noValidate>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-white/60">Nome completo</span>
            <input ref={nameRef} className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} placeholder="O teu nome e apelido" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-white/60">Email</span>
            <input className={field} type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={320} placeholder="o.teu@email.com" />
          </label>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-white/60">WhatsApp</span>
            <div className="flex rounded-xl border border-white/10 bg-white/[0.04] focus-within:border-[#C5A059]">
              <label className="relative flex shrink-0 items-center border-r border-white/10">
                <span className="sr-only">País</span>
                <span className="pointer-events-none flex items-center gap-1.5 pl-3.5 pr-7 text-[15px] text-white">
                  <span className="text-lg leading-none">{PAISES_TEL_TODOS.find((p) => p.code === country)?.flag}</span>
                  <span className="tabular-nums">+{dial}</span>
                </span>
                <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-white/50" />
                <select
                  value={country}
                  onChange={(e) => { setCountry(e.target.value); setCountryTouched(true); }}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label="Indicativo do país"
                >
                  {PAISES_TEL_TODOS.map((p) => (
                    <option key={p.code} value={p.code}>{p.flag} {p.name} (+{p.dial})</option>
                  ))}
                </select>
              </label>
              <input
                className="min-w-0 flex-1 bg-transparent px-3.5 py-3.5 text-[15px] text-white placeholder:text-white/35 outline-none"
                type="tel" inputMode="tel" autoComplete="tel-national" value={phone} maxLength={24}
                onChange={(e) => setPhone(e.target.value)} placeholder={country === "BR" ? "11 91234 5678" : country === "MZ" ? "84 123 4567" : "912 345 678"}
              />
            </div>
          </div>
          <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${consent ? "border-[#C5A059] bg-[#C5A059] text-black" : "border-white/30"}`}>
              {consent && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <input type="checkbox" className="sr-only" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="text-[13px] leading-snug text-white/75">
              Aceito receber no WhatsApp o link de acesso e os lembretes do workshop. Podes cancelar quando quiseres. Ver a <a href="/privacidade" target="_blank" rel="noreferrer" className="text-[#C5A059] underline underline-offset-2">Política de Privacidade</a>.
            </span>
          </label>

          {err && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}

          <button type="submit" disabled={busy} className="ws-btn flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-[15px] font-extrabold uppercase tracking-wide disabled:opacity-70">
            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> A reservar…</> : "Confirmar a minha vaga"}
          </button>
          <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-white/45"><Lock className="h-3 w-3" /> Os teus dados ficam seguros. Sem spam.</p>
        </form>
      </div>
    </div>
  );
}
