import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Check, Loader2, MessageCircle, Ticket } from "lucide-react";
import { LiveBadge, WorkshopStyles, WsLogo, useDarkChrome } from "@/components/workshop/workshop-ui";
import { getWorkshopConfirmInfo, saveWorkshopGoal, saveWorkshopInvestment, type WorkshopConfirmInfo } from "@/lib/workshop/workshop.functions";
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
import { WORKSHOP_INVESTMENTS, type WorkshopInvestmentId } from "@/lib/workshop/segments";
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

/** Falta responder à pergunta do investimento (só enquanto a sessão não acabou). */
function needsInvestment(r: StoredWorkshopReservation): boolean {
  return !WORKSHOP_INVESTMENTS.some((i) => i.id === r.investment) && sessionPhase(r.sessionStartsAt) !== "ended";
}

function writeReservation(r: StoredWorkshopReservation) {
  try { sessionStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(r)); localStorage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify(r)); } catch { /* noop */ }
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
  const saveInvestment = useServerFn(saveWorkshopInvestment);
  const [res, setRes] = useState<StoredWorkshopReservation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [info, setInfo] = useState<WorkshopConfirmInfo | null>(null);
  const [left, setLeft] = useState(REDIRECT_SECONDS);
  const [goal, setGoal] = useState<WorkshopGoalId | null>(null);
  /** Opção marcada, ainda por confirmar em "Continuar". */
  const [choice, setChoice] = useState<WorkshopInvestmentId | null>(null);
  const [picked, setPicked] = useState<WorkshopInvestmentId | null>(null);
  const [goalSaving, setGoalSaving] = useState(false);

  useEffect(() => {
    const r = readReservation();
    setRes(r);
    setGoal(r?.goal ?? null);
    setLoaded(true);
    loadTikTokPixel();
    // O link do grupo depende da resposta: só se pede depois dela (ou se a sessão já terminou).
    if (r && !needsInvestment(r)) loadInfo(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function loadInfo(r: StoredWorkshopReservation) {
    getInfo({ data: { sessionDate: r.sessionDate, investment: (r.investment as WorkshopInvestmentId | undefined) ?? null } })
      .then(setInfo)
      .catch(() => setInfo({ vipUrl: null, whatsappNumber: null }));
  }

  async function chooseInvestment(id: WorkshopInvestmentId) {
    if (!res || picked) return;
    setPicked(id);
    const next = { ...res, investment: id };
    writeReservation(next);
    // Espera pela gravação (no máximo 6 s) para a resposta não se perder quando a página abre o grupo.
    if (res.id) {
      await Promise.race([
        saveInvestment({ data: { id: res.id, email: res.email, investment: id } }).catch(() => null),
        new Promise((done) => setTimeout(done, 6000)),
      ]);
    }
    setRes(next);
    loadInfo(next);
    window.scrollTo({ top: 0 });
  }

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

  if (needsInvestment(res)) {
    return (
      <div className="ws-root relative min-h-screen overflow-x-hidden px-5 pb-16 pt-6">
        <WorkshopStyles />
        <div className="ws-glow left-1/2 top-0 h-[420px] w-[420px] -translate-x-1/2" />
        <div className="relative mx-auto max-w-lg">
          <div className="flex justify-center"><WsLogo /></div>
          <p className="mt-7 flex items-center justify-center gap-2 text-center text-sm font-semibold text-white/75">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#C5A059] text-black"><Check className="h-3 w-3" strokeWidth={3} /></span>
            Vaga reservada{firstName ? `, ${firstName}` : ""}. Falta só uma resposta.
          </p>
          <h1 id="ws-inv-title" className="mt-5 text-center text-[24px] font-extrabold leading-tight text-white sm:text-[28px]">
            Quanto podes investir para começar o teu <span className="ws-gold-text">negócio online</span>?
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-center text-sm text-white/60">Pensa no total para arrancar: loja, produtos e anúncios. Não pagas nada agora, o workshop é gratuito. Responde com o valor real, para receberes o acesso certo para ti.</p>
          <div role="radiogroup" aria-labelledby="ws-inv-title" className="mt-7 grid gap-3">
            {WORKSHOP_INVESTMENTS.map((o) => {
              const on = choice === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  onClick={() => setChoice(o.id)}
                  disabled={!!picked}
                  aria-checked={on}
                  className={`flex min-h-[60px] items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-left text-base font-semibold transition ${on ? "border-[#C5A059] bg-[#C5A059]/15 text-white" : "border-white/12 bg-white/[0.04] text-white/90 hover:border-[#C5A059]/60 disabled:opacity-45"}`}
                >
                  {o.label}
                  {on ? <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C5A059] text-black"><Check className="h-3 w-3" strokeWidth={3} /></span> : <span className="h-5 w-5 shrink-0 rounded-full border border-white/30" />}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => choice && void chooseInvestment(choice)}
            disabled={!choice || !!picked}
            className="ws-btn mt-6 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-[18px] text-[15px] font-extrabold uppercase tracking-wide disabled:opacity-45"
          >
            {picked ? <Loader2 className="h-5 w-5 animate-spin" /> : "Continuar"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ws-root relative min-h-screen overflow-x-hidden px-5 pb-16 pt-6">
      <WorkshopStyles />
      <div className="ws-glow left-1/2 top-0 h-[420px] w-[420px] -translate-x-1/2" />

      <div className="relative mx-auto max-w-lg">
        <div className="flex justify-center"><WsLogo /></div>

        {/* Grupo VIP: aviso no topo */}
        {info?.vipUrl && (
          <p role="status" className="mt-6 flex items-center justify-center gap-2 rounded-2xl border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-3 text-center text-[15px] font-bold text-white">
            <Loader2 className="h-4 w-4 animate-spin text-[#25D366]" />
            A redirecionar para o Grupo VIP em {Math.max(left, 0)} segundo{left === 1 ? "" : "s"}...
          </p>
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

        {/* Botão do Grupo VIP, logo a seguir ao bilhete */}
        {info?.vipUrl && (
          <a href={info.vipUrl} className="ws-btn mt-5 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-[18px] text-[15px] font-extrabold uppercase tracking-wide">
            <MessageCircle className="h-5 w-5" /> Entrar no Grupo VIP do WhatsApp
          </a>
        )}

        {/* WhatsApp privado (sem Grupo VIP para este dia) */}
        {info && !info.vipUrl && privateWa && (
          <a href={privateWa} target="_blank" rel="noreferrer" className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 py-[18px] text-[15px] font-extrabold uppercase tracking-wide text-black shadow-[0_10px_30px_-10px_rgba(37,211,102,.6)]">
            <MessageCircle className="h-5 w-5" /> Confirmar no WhatsApp
          </a>
        )}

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
