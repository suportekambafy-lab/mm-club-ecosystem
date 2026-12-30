import { useEffect, useState } from "react";
import { useNavyChrome } from "@/components/landing/mobile-tab-bar";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Loader2, X } from "lucide-react";
import { VideoTestimonialsGrid } from "@/components/landing/video-testimonials";
import { MMIcon, MMLogo } from "@/components/mm/logo";
import { Accent, NAVY } from "@/components/landing/programs-landing";
import { cn } from "@/lib/utils";
import mmWatermark from "@/assets/mm-watermark.png";
import {
  APLICACAO_LINKS, OPCOES, PAISES_TEL_TODOS, classificar, validarTelefone, workshopUrlFor,
} from "@/lib/aplicacao/config";
import { META_ALL_PIXEL_IDS, trackMeta } from "@/lib/meta/pixel";
import { saveLead } from "@/lib/aplicacao/aplicacao.functions";
import { firstMissingApplicationField } from "@/lib/aplicacao/validation";

export const Route = createFileRoute("/aplicacao")({
  head: () => ({
    meta: [
      { title: "Aplicação MM Club — mentoria de lojas online" },
      { name: "description", content: "Responde a 13 perguntas rápidas. A nossa equipa entra em contacto contigo no WhatsApp." },
      { property: "og:title", content: "Aplicação MM Club" },
      { property: "og:description", content: "13 perguntas, 2 minutos. A nossa equipa entra em contacto contigo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AplicacaoPage,
});

type Ans = Record<string, string>;
type Q =
  | { key: string; title: string; kind: "text" | "email" | "insta" | "phone" | "long"; placeholder?: string }
  | { key: keyof typeof OPCOES; title: string; kind: "choice" };

const QUESTIONS: Q[] = [
  { key: "nome", title: "Qual é o teu nome completo?", kind: "text" },
  { key: "whatsapp", title: "Qual é o teu WhatsApp?", kind: "phone" },
  { key: "email", title: "Qual é o teu melhor email?", kind: "email" },
  { key: "instagram", title: "Qual é o teu Instagram?", kind: "insta" },
  { key: "pais", title: "Onde moras hoje?", kind: "choice" },
  { key: "idade", title: "Qual é a tua idade?", kind: "choice" },
  { key: "ocupacao", title: "O que fazes hoje?", kind: "choice" },
  { key: "experiencia", title: "Qual é a tua experiência com loja online?", kind: "choice" },
  { key: "o_que_travou", title: "O que te travou até agora?", kind: "long", placeholder: "Se nunca tentaste, conta o que te impediu de começar." },
  { key: "tempo_dia", title: "Quanto tempo por dia consegues dedicar à tua loja?", kind: "choice" },
  { key: "verba_anuncios", title: "Quanto tens disponível para investir neste momento?", kind: "choice" },
  { key: "investimento", title: "Se fizer sentido para ti, consegues investir num acompanhamento agora?", kind: "choice" },
  { key: "decisao", title: "Se a conversa fizer sentido, decides sozinho?", kind: "choice" },
];
const REQUIRED = QUESTIONS;
const STORE = "mm.aplicacao.v1";

function track(ev: "Lead" | "ViewContent", a: Record<string, any> = {}) {
  const full = String(a.nome ?? "").trim().split(/\s+/);
  void trackMeta(ev, { content_name: "Aplicação MM Club" }, { email: a.email ?? null, phone: a.whatsapp ?? null, firstName: full[0] || null, lastName: full.length > 1 ? full[full.length - 1] : null });
}

function AplicacaoPage() {
  useNavyChrome();
  const save = useServerFn(saveLead);
  const [hydrated, setHydrated] = useState(false);
  const [step, setStep] = useState(-1); // -1 início, 0..12 perguntas, 13 final
  const [ans, setAns] = useState<Ans>({});
  const [leadId, setLeadId] = useState<string | null>(null);
  const [cls, setCls] = useState<"A" | "B" | "C" | null>(null);
  const [utm, setUtm] = useState<Ans>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState("PT");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw);
        const restored = s.ans ?? {};
        const missing = firstMissingApplicationField(restored);
        const missingStep = QUESTIONS.findIndex((question) => question.key === missing);
        setStep(!s.cls && missingStep >= 0 && s.step > missingStep ? missingStep : s.step ?? -1);
        setAns(restored); setLeadId(s.leadId ?? null);
        setCls(s.cls ?? null); setUtm(s.utm ?? {}); setPhoneCountry(s.pc ?? "PT");
      }
    } catch { /* noop */ }
    const p = new URLSearchParams(window.location.search);
    const u: Ans = {};
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
      const v = p.get(k); if (v) u[k] = v.slice(0, 200);
    }
    if (Object.keys(u).length) setUtm(u);
    // Pixel da Meta
    const id = APLICACAO_LINKS.metaPixelId;
    if (id && id !== "PIXEL_ID" && !window.fbq) {
      const f = function (...a: unknown[]) { (f as any).queue.push(a); } as any;
      f.queue = []; f.loaded = true; f.version = "2.0"; f.callMethod = undefined;
      (window as any).fbq = f;
      const sc = document.createElement("script");
      sc.async = true; sc.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(sc);
      for (const pid of META_ALL_PIXEL_IDS) f("init", pid);
      f("track", "PageView");
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORE, JSON.stringify({ step, ans, leadId, cls, utm, pc: phoneCountry }));
  }, [hydrated, step, ans, leadId, cls, utm, phoneCountry]);

  const q = step >= 0 && step < QUESTIONS.length ? QUESTIONS[step] : null;
  const progressIndex = q ? REQUIRED.indexOf(q) : -1;
  const answeredRequired = REQUIRED.filter((r) => QUESTIONS.indexOf(r) < step).length;

  async function persist(next: Ans, final = false) {
    if (!next.whatsapp) return null;
    const { id, classificacao } = await save({
      data: { id: leadId, final, ...next, email: next.email || null, ...utm },
    });
    setLeadId(id);
    return classificacao as "A" | "B" | "C" | null;
  }

  async function advance(next: Ans) {
    setErr(null);
    if (q && !next[q.key]?.trim()) return setErr("Responde a esta pergunta para continuar.");
    setAns(next);
    if (step === QUESTIONS.length - 1) {
      const missing = firstMissingApplicationField(next);
      if (missing) {
        setStep(QUESTIONS.findIndex((question) => question.key === missing));
        return setErr("Responde a esta pergunta para continuar.");
      }
      setBusy(true);
      try {
        const c = (await persist(next, true)) ?? classificar(next);
        setCls(c); track("Lead", next as Record<string, any>); setStep(QUESTIONS.length);
        // Perfil C: segue logo para o workshop. A pausa curta deixa sair o evento da Meta.
        if (c === "C") setTimeout(() => window.location.assign(workshopUrlFor(utm)), 1200);
      } catch { setErr("Não foi possível enviar. Tenta novamente."); }
      finally { setBusy(false); }
      return;
    }
    if (step >= 1) persist(next).catch(() => {});
    setStep(step + 1);
  }

  function submitText(value: string) {
    if (!q) return;
    const v = value.trim();
    if (!v) return setErr("Responde a esta pergunta para continuar.");
    if (q.kind === "text" && v.length < 3) return setErr("Escreve o teu nome completo.");
    if (q.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return setErr("Esse email não parece válido.");
    if (q.kind === "insta" && !/^[A-Za-z0-9._]{1,30}$/.test(v.replace(/^@/, ""))) return setErr("Escreve só o teu utilizador do Instagram.");
    if (q.kind === "phone") {
      const e = validarTelefone(phoneCountry, v);
      if (e) return setErr(e);
      const p = PAISES_TEL_TODOS.find((x) => x.code === phoneCountry);
      if (!p) return setErr("Escolhe o país.");
      const digits = phoneCountry === "IT" ? v.replace(/\D/g, "") : v.replace(/\D/g, "").replace(/^0+/, "");
      return advance({ ...ans, whatsapp: `+${p.dial}${digits}`, whatsapp_local: v });
    }
    advance({ ...ans, [q.key]: q.kind === "insta" ? v.replace(/^@/, "") : v });
  }

  function restart() { localStorage.removeItem(STORE); setAns({}); setLeadId(null); setCls(null); setStep(-1); }

  const shellStyle = {
    ...NAVY,
    "--primary": "oklch(0.68 0.08 72)",
    "--primary-foreground": "oklch(0.24 0.05 245)",
    "--gold-soft": "oklch(0.74 0.08 74)",
  } as React.CSSProperties;
  const pct = q ? (answeredRequired / REQUIRED.length) * 100 : step >= QUESTIONS.length ? 100 : 0;

  if (!hydrated) return <div className="min-h-screen" style={{ background: "oklch(0.24 0.05 245)" }} />;

  return (
    <div
      style={shellStyle}
      className="relative min-h-screen bg-background text-foreground [background-image:radial-gradient(90%_60%_at_85%_10%,oklch(0.32_0.06_245/0.9),transparent_60%),radial-gradient(70%_50%_at_0%_100%,oklch(0.3_0.06_245/0.7),transparent_60%)]"
    >
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap" />
      {/* Barra dourada de progresso no topo */}
      <div className="fixed inset-x-0 top-0 z-10 h-1 bg-white/10">
        <div className="h-full bg-primary transition-all duration-500" style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
      {/* Símbolo do MM Club em grande, como marca de água */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -bottom-[22vh] -right-[55vw] h-[140vw] w-[140vw] sm:-right-[560px] sm:-top-[180px] sm:bottom-auto sm:h-[1500px] sm:w-[1500px]">
          <img src={mmWatermark} alt="" className="absolute inset-0 h-full w-full opacity-[0.16]" />
        </div>
      </div>
      <div className="relative mx-auto flex min-h-screen max-w-2xl flex-col px-5 pb-10 pt-8 sm:px-8">
        <header className="flex items-center justify-between gap-4 border-b border-border pb-5">
          <MMLogo size={30} gold />
          <span className="text-right text-sm font-semibold sm:text-base">Aplicação MM Club</span>
        </header>
        {q && (
          <div className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
            <button type="button" onClick={() => { setErr(null); setStep(step - 1); }} className="inline-flex min-h-11 items-center gap-1 transition hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Voltar
            </button>
            <span>{`${progressIndex + 1} de ${REQUIRED.length}`}</span>
          </div>
        )}
        <div className={q ? "mt-6" : "mt-12"} />

        <div key={step} className="flex flex-1 flex-col animate-[aplFade_.35s_ease-out] motion-reduce:animate-none">
          {step === -1 && <Intro onStart={() => { track("ViewContent"); setStep(0); }} />}
          {q && q.kind === "choice" && (
            <Choice title={q.title} options={OPCOES[q.key] as readonly string[]} value={ans[q.key]} disabled={busy}
              onPick={(v) => { const next = { ...ans, [q.key]: v }; setAns(next); setTimeout(() => advance(next), 300); }} />
          )}
          {q && q.kind !== "choice" && (
            <TextQ q={q} initial={q.kind === "phone" ? ans.whatsapp_local ?? "" : ans[q.key] ?? ""} busy={busy}
              country={phoneCountry} setCountry={setPhoneCountry}
              onSubmit={submitText} />
          )}
          {err && <p role="alert" className="mt-4 text-sm text-destructive">{err}</p>}
          {step === QUESTIONS.length && cls === "A" && (
            <FinalA nome={ans.nome} whatsapp={ans.whatsapp} socio={ans.decisao?.startsWith("Preciso")} />
          )}
          {step === QUESTIONS.length && cls === "B" && (
            <Final title="Recebemos a tua aplicação." text="Alguém da nossa equipa vai falar contigo no WhatsApp nas próximas horas para perceber melhor o teu momento." cta="Seguir o MM Club no Instagram" />
          )}
          {step === QUESTIONS.length && cls === "C" && (
            <FinalC href={workshopUrlFor(utm)} />
          )}
        </div>
        {step === QUESTIONS.length && (
          <button type="button" onClick={restart} className="mt-10 self-center text-xs text-muted-foreground underline-offset-4 hover:underline">Começar uma nova aplicação</button>
        )}
      </div>
      <style>{`@keyframes aplFade{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

function Intro({ onStart }: { onStart: () => void }) {
  const cta = (
    <button
      type="button"
      onClick={onStart}
      className="inline-flex w-full items-center justify-center gap-2 rounded-[6px] bg-primary px-6 py-4 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_30px_-12px] shadow-primary/60 transition hover:bg-gold-soft sm:w-fit"
    >
      Começar a minha aplicação <ArrowRight className="h-4 w-4" />
    </button>
  );
  return (
    <div className="flex flex-1 flex-col">
      <p className="border-l-2 border-primary pl-3 font-display text-2xl">Olá,</p>
      <h1 className="mt-6 font-display text-[32px] leading-[1.08] tracking-tight sm:text-[44px]">
        O MM Club não é para toda a gente. <Accent>Vê se é para ti.</Accent>
      </h1>
      <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
        Responde a 13 perguntas rápidas (cerca de 2 minutos). Analisamos cada aplicação e, se fizer sentido, a nossa
        equipa fala contigo no WhatsApp para te indicar o programa certo.
      </p>
      <div className="mt-7">{cta}</div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5 text-primary" /> Candidatar-te é grátis e não te compromete a nada.
      </p>

      {/* Depoimentos */}
      <section className="mt-12">
        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-primary">Depoimentos</p>
        <h2 className="mt-2 font-display text-2xl leading-tight sm:text-3xl">
          Ouve quem <Accent>já está dentro.</Accent>
        </h2>
        <div className="mt-5">
          <VideoTestimonialsGrid />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Os resultados dependem do trabalho de cada um.</p>
      </section>

      {/* Para quem é */}
      <section className="mt-12 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-primary/30 bg-primary/[0.06] p-5">
          <p className="font-display text-lg">É para ti se…</p>
          <ul className="mt-3 space-y-2.5 text-sm leading-snug text-foreground/90">
            {[
              "Queres construir um negócio online a sério, com a tua marca.",
              "Consegues dedicar pelo menos 1 hora por dia a aplicar o que aprendes.",
              "Estás disposto a investir no teu negócio: formação e anúncios.",
              "Queres acompanhamento e uma comunidade, não fazer tudo sozinho.",
            ].map((t) => (
              <li key={t} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border bg-background/40 p-5">
          <p className="font-display text-lg">Não é para ti se…</p>
          <ul className="mt-3 space-y-2.5 text-sm leading-snug text-muted-foreground">
            {[
              "Procuras dinheiro rápido sem trabalho.",
              "Não tens tempo nem vontade de pôr em prática.",
              "Não podes investir nada no teu negócio neste momento.",
              "Tens menos de 18 anos.",
            ].map((t) => (
              <li key={t} className="flex gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/70" />{t}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Como funciona */}
      <section className="mt-12">
        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-primary">Como funciona</p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ["Respondes", "13 perguntas sobre o teu momento e os teus objetivos."],
            ["Analisamos", "A equipa lê a tua aplicação e vê qual programa faz sentido."],
            ["Falamos contigo", "No WhatsApp, para tirar dúvidas e explicar as condições."],
          ].map(([t, d], i) => (
            <li key={t} className="rounded-2xl border border-border bg-background/40 p-4">
              <span className="font-display text-2xl text-primary">0{i + 1}</span>
              <p className="mt-2 font-semibold">{t}</p>
              <p className="mt-1 text-sm leading-snug text-muted-foreground">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-10">{cta}</div>
      <p className="mt-6 text-xs text-muted-foreground">
        Ao continuar aceitas os nossos{" "}
        <a href="/termos" className="underline underline-offset-2 hover:text-foreground">Termos do Contrato</a> e a{" "}
        <a href="/privacidade" className="underline underline-offset-2 hover:text-foreground">Política de Privacidade</a>.
      </p>
    </div>
  );
}

function Choice({ title, options, value, onPick, disabled }: { title: string; options: readonly string[]; value?: string; onPick: (v: string) => void; disabled?: boolean }) {
  return (
    <div>
      <h2 className="border-l-2 border-primary pl-4 font-display text-2xl leading-snug md:text-3xl">{title}</h2>
      <div className="mt-8 space-y-2.5">
        {options.map((o) => {
          const sel = value === o;
          return (
            <button key={o} type="button" disabled={disabled} onClick={() => onPick(o)}
              className={cn("flex min-h-14 w-full items-center justify-between gap-3 rounded-[6px] border px-5 py-4 text-left text-sm transition md:text-base",
                sel ? "border-primary bg-primary/15" : "border-white/30 bg-white/[0.03] hover:border-primary hover:bg-white/[0.06]")}>
              <span>{o}</span>
              {sel && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TextQ({ q, initial, onSubmit, busy, country, setCountry }: {
  q: Extract<Q, { kind: "text" | "email" | "insta" | "phone" | "long" }>; initial: string; onSubmit: (v: string) => void;
  busy: boolean; country: string; setCountry: (c: string) => void;
}) {
  const [v, setV] = useState(initial);
  const field = "w-full rounded-[6px] border border-white/40 bg-white/[0.03] px-4 py-3.5 text-base text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary";
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(v); }}>
      <h2 className="border-l-2 border-primary pl-4 font-display text-2xl leading-snug md:text-3xl">{q.title}</h2>
      <div className="mt-8">
        {q.kind === "long" ? (
          <textarea autoFocus rows={5} maxLength={2000} value={v} onChange={(e) => setV(e.target.value)} placeholder={q.placeholder} className={field} />
        ) : q.kind === "phone" ? (
          <div className="flex gap-2">
            <label className="relative flex shrink-0 items-center gap-1.5 rounded-[6px] border border-white/40 bg-white/[0.03] px-3 text-base text-foreground focus-within:border-primary">
              <span aria-hidden>{PAISES_TEL_TODOS.find((p) => p.code === country)?.flag}</span>
              <span aria-hidden className="tabular-nums">+{PAISES_TEL_TODOS.find((p) => p.code === country)?.dial}</span>
              <ChevronDown aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
              <select aria-label="País do teu WhatsApp" value={country} onChange={(e) => setCountry(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&>option]:text-black">
                {PAISES_TEL_TODOS.map((p) => (
                  <option key={p.code} value={p.code}>{p.flag} {p.name} (+{p.dial})</option>
                ))}
              </select>
            </label>
            <input autoFocus inputMode="tel" autoComplete="tel-national" value={v} onChange={(e) => setV(e.target.value)} placeholder="912 345 678" className={field} />
          </div>
        ) : q.kind === "insta" ? (
          <div className="relative">
            <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
            <input autoFocus value={v} maxLength={31} onChange={(e) => setV(e.target.value)} placeholder="utilizador" className={cn(field, "pl-10")} />
          </div>
        ) : (
          <input autoFocus type={q.kind === "email" ? "email" : "text"} autoComplete={q.kind === "email" ? "email" : "name"} maxLength={120} value={v} onChange={(e) => setV(e.target.value)} className={field} />
        )}
      </div>
      <button type="submit" disabled={busy || !v.trim()} className="mt-8 inline-flex items-center justify-center gap-2 rounded-[6px] bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition hover:bg-gold-soft disabled:opacity-40">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}

function Final({ title, text, cta }: { title: string; text?: string; cta: string }) {
  return (
    <div className="flex flex-1 flex-col justify-center text-center">
      <MMIcon size={48} gold className="mx-auto" />
      <h1 className="mt-6 font-display text-3xl leading-tight md:text-4xl">{title}</h1>
      {text && <p className="mt-4 text-base leading-relaxed text-muted-foreground">{text}</p>}
      <a href={APLICACAO_LINKS.instagram} target="_blank" rel="noreferrer" className="mx-auto mt-8 inline-flex min-h-12 items-center rounded-full px-6 text-sm font-medium ring-1 ring-border transition hover:ring-primary">
        {cta}
      </a>
    </div>
  );
}

function FinalC({ href }: { href: string }) {
  return (
    <div className="flex flex-1 flex-col justify-center text-center">
      <MMIcon size={48} gold className="mx-auto" />
      <h1 className="mt-6 font-display text-3xl leading-tight md:text-4xl">
        O teu próximo passo é o <Accent>workshop gratuito.</Accent>
      </h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Recebemos as tuas respostas. Para começares, reserva a tua vaga no workshop online do Victor Muabi. Estamos a levar-te para lá.
      </p>
      <a href={href} className="mx-auto mt-8 inline-flex min-h-12 items-center gap-2 rounded-[6px] bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-gold-soft">
        Ir para o workshop <ArrowRight className="h-4 w-4" />
      </a>
    </div>
  );
}

function FinalA({ nome, whatsapp, socio }: { nome?: string; whatsapp?: string; socio?: boolean }) {
  return (
    <div className="flex flex-1 flex-col justify-center text-center">
      <Check className="mx-auto h-10 w-10 text-primary" />
      <h1 className="mt-6 font-display text-3xl leading-tight md:text-4xl">
        Tens perfil para o <Accent>MM Club.</Accent>
      </h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Recebemos a tua aplicação{nome ? `, ${nome.split(" ")[0]}` : ""}. A nossa equipa entra em contacto contigo no WhatsApp nas próximas horas para agendar a tua conversa.
      </p>
      {whatsapp && (
        <div className="mt-6 rounded-[6px] border border-white/30 bg-white/[0.03] p-5 text-left text-sm">
          <p><span className="text-muted-foreground">WhatsApp:</span> {whatsapp}</p>
        </div>
      )}
      {socio && <p className="mt-4 rounded-[14px] p-4 text-sm ring-1 ring-primary/50">Traz a pessoa com quem decides para a conversa. Assim tiram as dúvidas juntos.</p>}
    </div>
  );
}
