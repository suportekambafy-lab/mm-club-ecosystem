import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Check, Loader2, MessageCircle, Ticket, Volume2, VolumeX } from "lucide-react";
import { LiveBadge, WorkshopStyles, WsLogo, useDarkChrome } from "@/components/workshop/workshop-ui";
import { getWorkshopConfirmInfo, saveWorkshopGoal, type WorkshopConfirmInfo } from "@/lib/workshop/workshop.functions";
import {
  WORKSHOP_GOALS,
  WORKSHOP_STORAGE_KEY,
  countdownParts,
  sessionDayMonth,
  sessionLabel,
  sessionPhase,
  type StoredWorkshopReservation,
  type WorkshopGoalId,
} from "@/lib/workshop/session";
import { loadTikTokPixel } from "@/lib/workshop/tracking";

export const Route = createFileRoute("/workshop/confirmado")({
  head: () => ({
    meta: [
      { title: "Vaga confirmada — Workshop Marca Milionária" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ConfirmadoPage,
});

const WELCOME_HLS = "https://vz-5c879716-268.b-cdn.net/31e668ed-3a87-49ee-adbb-e26991920b4c/playlist.m3u8";
const REDIRECT_SECONDS = 3;

function readReservation(): StoredWorkshopReservation | null {
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      const raw = store().getItem(WORKSHOP_STORAGE_KEY);
      if (!raw) continue;
      const r = JSON.parse(raw) as StoredWorkshopReservation;
      if (r?.name && r?.sessionDate && r?.sessionStartsAt) return r;
    } catch {
      /* noop */
    }
  }
  return null;
}

function writeReservation(r: StoredWorkshopReservation) {
  try { sessionStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(r)); localStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(r)); } catch { /* noop */ }
}

function WelcomeVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let hls: { destroy: () => void } | null = null;
    let cancelled = false;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = WELCOME_HLS;
    } else {
      void import("hls.js").then(({ default: Hls }) => {
        if (cancelled) return;
        if (Hls.isSupported()) {
          const h = new Hls({ capLevelToPlayerSize: true });
          h.loadSource(WELCOME_HLS);
          h.attachMedia(video);
          hls = h;
        } else {
          video.src = WELCOME_HLS;
        }
      });
    }
    video.play().catch(() => {});
    return () => { cancelled = true; hls?.destroy(); };
  }, []);

  function toggleSound() {
    const v = ref.current;
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted) { v.currentTime = 0; void v.play().catch(() => {}); }
    setMuted(v.muted);
  }

  return (
    <div className="ws-border-anim relative mx-auto aspect-[9/16] w-full max-w-[320px] overflow-hidden rounded-3xl bg-black">
      <video ref={ref} className="h-full w-full object-cover" playsInline muted autoPlay loop={false} controls={!muted} preload="metadata" />
      {muted && (
        <button type="button" onClick={toggleSound} className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/70 via-transparent to-transparent p-5">
          <span className="flex items-center gap-2 rounded-full bg-[#C5A059] px-4 py-2.5 text-sm font-bold text-black shadow-lg"><Volume2 className="h-4 w-4" /> Tocar com som</span>
        </button>
      )}
      {!muted && (
        <button type="button" onClick={toggleSound} aria-label="Sem som" className="absolute right-3 top-3 rounded-full bg-black/60 p-2 text-white"><VolumeX className="h-4 w-4" /></button>
      )}
    </div>
  );
}

function Countdown({ startsAt }: { startsAt: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const phase = sessionPhase(startsAt, now);
  if (phase === "live") return <p className="mt-4 text-center text-sm font-bold text-red-300">A sessão está a decorrer agora. Abre o link que recebeste no WhatsApp.</p>;
  if (phase === "ended") return <p className="mt-4 text-center text-sm text-white/60">Esta sessão já terminou.</p>;
  const c = countdownParts(startsAt, now);
  const cells = [...(c.days ? [{ v: c.days, l: c.days === 1 ? "dia" : "dias" }] : []), { v: c.hours, l: "horas" }, { v: c.minutes, l: "min" }, { v: c.seconds, l: "seg" }];
  return (
    <div className="mt-5 flex justify-center gap-2.5">
      {cells.map((x) => (
        <div key={x.l} className="w-[68px] rounded-xl border border-[#C5A059]/25 bg-black/40 py-2.5 text-center">
          <div className="text-2xl font-extrabold tabular-nums text-white">{String(x.v).padStart(2, "0")}</div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-white/50">{x.l}</div>
        </div>
      ))}
    </div>
  );
}

function ConfirmadoPage() {
  useDarkChrome();
  const getInfo = useServerFn(getWorkshopConfirmInfo);
  const saveGoal = useServerFn(saveWorkshopGoal);
  const [res, setRes] = useState<StoredWorkshopReservation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [info, setInfo] = useState<WorkshopConfirmInfo | null>(null);
  const [left, setLeft] = useState(REDIRECT_SECONDS);
  const [goal, setGoal] = useState<WorkshopGoalId | null>(null);
  const [goalSaving, setGoalSaving] = useState(false);

  useEffect(() => {
    const r = readReservation();
    setRes(r);
    setGoal(r?.goal ?? null);
    setLoaded(true);
    loadTikTokPixel();
    if (r) {
      getInfo({ data: { sessionDate: r.sessionDate } })
        .then(setInfo)
        .catch(() => setInfo({ vipUrl: null, whatsappNumber: null }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Grupo VIP: contagem de 3 s e abre o grupo.
  useEffect(() => {
    if (!info?.vipUrl) return;
    if (left <= 0) { window.location.assign(info.vipUrl); return; }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [info, left]);

  const firstName = useMemo(() => (res?.name ?? "").trim().split(/\s+/)[0] ?? "", [res]);
  const label = res ? sessionLabel(res.sessionDate, res.sessionTime) : "";

  const privateWa = useMemo(() => {
    if (!res || !info?.whatsappNumber) return null;
    const msg = `Olá! Sou ${res.name} e reservei a minha vaga no Workshop Marca Milionária.\n\nSessão: ${sessionDayMonth(res.sessionDate)} às ${res.sessionTime} (Lisboa)\nEmail: ${res.email}\nWhatsApp: ${res.phone}\n\nQuero confirmar a minha presença.`;
    return `https://wa.me/${info.whatsappNumber}?text=${encodeURIComponent(msg)}`;
  }, [res, info]);

  async function chooseGoal(id: WorkshopGoalId) {
    if (!res) return;
    setGoal(id);
    const next = { ...res, goal: id };
    setRes(next);
    writeReservation(next);
    if (!res.id) return;
    setGoalSaving(true);
    try { await saveGoal({ data: { id: res.id, email: res.email, goal: id } }); } catch { /* fica guardado no browser */ }
    finally { setGoalSaving(false); }
  }

  if (!loaded) return <div className="ws-root min-h-screen"><WorkshopStyles /></div>;

  if (!res) {
    return (
      <div className="ws-root flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <WorkshopStyles />
        <WsLogo />
        <h1 className="mt-8 text-2xl font-extrabold text-white">Não encontrámos a tua reserva</h1>
        <p className="mt-3 max-w-sm text-white/60">Pode ter sido feita noutro navegador. Reserva a tua vaga gratuita em poucos segundos.</p>
        <Link to="/workshop" className="ws-btn mt-7 rounded-2xl px-6 py-4 font-extrabold uppercase tracking-wide">Reservar a minha vaga</Link>
      </div>
    );
  }

  return (
    <div className="ws-root relative min-h-screen overflow-x-hidden px-5 pb-16 pt-6">
      <WorkshopStyles />
      <div className="ws-glow left-1/2 top-0 h-[420px] w-[420px] -translate-x-1/2" />

      <div className="relative mx-auto max-w-lg">
        <div className="flex justify-center"><WsLogo /></div>

        {/* Grupo VIP (aviso em destaque) */}
        {info?.vipUrl && (
          <div className="mt-6 rounded-2xl border border-[#25D366]/40 bg-[#25D366]/10 p-4 text-center">
            <p className="flex items-center justify-center gap-2 text-[15px] font-bold text-white">
              <Loader2 className="h-4 w-4 animate-spin text-[#25D366]" />
              A redirecionar para o Grupo VIP em {Math.max(left, 0)} segundo{left === 1 ? "" : "s"}...
            </p>
            <a href={info.vipUrl} className="ws-btn mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-[18px] text-[15px] font-extrabold uppercase tracking-wide">
              <MessageCircle className="h-5 w-5" /> Entrar no Grupo VIP do WhatsApp
            </a>
          </div>
        )}

        {/* Bilhete */}
        <div className="ws-border-anim relative mt-6 overflow-hidden rounded-3xl bg-gradient-to-b from-[#1a1508] to-[#0c0c0c] p-6 text-center shadow-[0_30px_80px_-30px_rgba(197,160,89,.45)]">
          <span className="absolute left-0 top-1/2 h-8 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#070707]" />
          <span className="absolute right-0 top-1/2 h-8 w-4 -translate-y-1/2 translate-x-1/2 rounded-full bg-[#070707]" />
          <div className="flex justify-center"><LiveBadge label="VAGA CONFIRMADA" /></div>
          <span className="mx-auto mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#C5A059] text-black"><Check className="h-7 w-7" strokeWidth={3} /></span>
          <h1 className="mt-4 text-[24px] font-extrabold leading-tight text-white sm:text-[28px]">
            A tua vaga online está confirmada, <span className="ws-gold-text">{firstName}</span>!
          </h1>
          <div className="mx-auto mt-5 border-t border-dashed border-[#C5A059]/30" />
          <div className="mt-5 flex items-center justify-center gap-2 text-white">
            <Ticket className="h-5 w-5 text-[#C5A059]" />
            <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">Workshop Marca Milionária</span>
          </div>
          <p className="mt-2 flex items-center justify-center gap-2 text-xl font-extrabold text-white">
            <CalendarClock className="h-5 w-5 text-[#C5A059]" /> {label} <span className="text-sm font-medium text-white/55">Lisboa</span>
          </p>
          <Countdown startsAt={res.sessionStartsAt} />
          <p className="mt-5 text-[13px] text-white/55">O link de acesso chega ao teu WhatsApp <span className="text-white/80">{res.phone}</span>.</p>
        </div>

        {/* WhatsApp privado (sem Grupo VIP para este dia) */}
        {info && !info.vipUrl && privateWa && (
          <a href={privateWa} target="_blank" rel="noreferrer" className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 py-[18px] text-[15px] font-extrabold uppercase tracking-wide text-black shadow-[0_10px_30px_-10px_rgba(37,211,102,.6)]">
            <MessageCircle className="h-5 w-5" /> Confirmar no WhatsApp
          </a>
        )}

        {/* Vídeo de boas-vindas */}
        <div className="mt-10 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#C5A059]">Mensagem do Victor</p>
          <h2 className="mt-1.5 text-xl font-extrabold text-white">Vê isto antes do workshop</h2>
          <div className="mt-5"><WelcomeVideo /></div>
        </div>

        {/* Objetivo */}
        <div className="ws-card mt-10 rounded-3xl p-5 sm:p-6">
          <h2 className="text-center text-lg font-extrabold text-white">Qual é o teu principal objetivo?</h2>
          <p className="mt-1 text-center text-[13px] text-white/55">Ajuda-nos a preparar o workshop para ti.</p>
          <div className="mt-5 grid gap-2.5">
            {WORKSHOP_GOALS.map((g, i) => {
              const on = goal === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => chooseGoal(g.id)}
                  aria-pressed={on}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-[15px] font-semibold transition ${on ? "border-[#C5A059] bg-[#C5A059]/15 text-white" : "border-white/10 bg-white/[0.03] text-white/85 hover:border-white/25"}`}
                >
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${on ? "bg-[#C5A059] text-black" : "bg-white/10 text-white/70"}`}>{on ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}</span>
                  {g.label}
                </button>
              );
            })}
          </div>
          {goal && <p className="mt-3 text-center text-[13px] text-[#C5A059]">{goalSaving ? "A guardar…" : "Obrigado! Guardámos a tua resposta."}</p>}
        </div>

        <footer className="mt-12 text-center text-[12px] text-white/35">
          <div className="flex justify-center gap-4">
            <Link to="/privacidade" className="hover:text-[#C5A059]">Política de Privacidade</Link>
            <Link to="/termos" className="hover:text-[#C5A059]">Termos</Link>
          </div>
          <p className="mt-3">© {new Date().getFullYear()} MM Club · Marca Milionária</p>
        </footer>
      </div>
    </div>
  );
}
