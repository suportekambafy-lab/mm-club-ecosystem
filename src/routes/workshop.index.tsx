import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bell, CalendarCheck, CreditCard, Globe2, MonitorPlay, PackageOpen, Play, Search, ShoppingBag, Store, Users } from "lucide-react";
import { LiveBadge, WorkshopRibbons, WorkshopStyles, WsLogo, useDarkChrome } from "@/components/workshop/workshop-ui";
import { WorkshopReserveModal, captureWorkshopAttribution } from "@/components/workshop/reserve-modal";
import { getWorkshopSeats } from "@/lib/workshop/workshop.functions";
import { loadTikTokPixel } from "@/lib/workshop/tracking";
import { sessionLabel, workshopSessionFor } from "@/lib/workshop/session";
import victorPhoto from "@/assets/mentores/victor.jpg";
import lojaGymshark from "@/assets/workshop-loja-gymshark.jpg";
import lojaSkims from "@/assets/workshop-loja-skims.jpg";
import lojaKylie from "@/assets/workshop-loja-kylie.jpg";
import lojaAllbirds from "@/assets/workshop-loja-allbirds.jpg";
import lojaMvmt from "@/assets/workshop-loja-mvmt.jpg";

export const Route = createFileRoute("/workshop/")({
  head: () => ({
    meta: [
      { title: "Workshop Marca Milionária — 3 segredos para criar uma loja online sem stock" },
      { name: "description", content: "Workshop online e gratuito com Victor Muabi: aprende a criar a tua loja online sem stock, armazém ou logística própria." },
      { property: "og:title", content: "Workshop Marca Milionária — ao vivo e gratuito" },
      { property: "og:description", content: "3 segredos para criar uma loja online lucrativa sem investir 1€ em stock." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WorkshopPage,
});

const STEPS = [
  { icon: CalendarCheck, title: "Reserva a vaga", text: "Preenche o formulário em 30 segundos. É gratuito." },
  { icon: Bell, title: "Recebe os lembretes", text: "Enviamos o link e os lembretes para o teu WhatsApp." },
  { icon: MonitorPlay, title: "Assiste ao workshop", text: "Entra pelo link, ao vivo, a partir do telemóvel ou do computador." },
];

const LEARN = [
  { icon: PackageOpen, title: "Criar loja sem stock", text: "Como montar a tua loja sem comprar produtos antes, sem armazém e sem tratar de envios." },
  { icon: Search, title: "Encontrar produtos vencedores", text: "Onde procurar e como escolher produtos com procura real." },
  { icon: Globe2, title: "Vender pela internet", text: "Como levar as primeiras pessoas certas até à tua loja." },
  { icon: CreditCard, title: "Receber pagamentos", text: "Como aceitar pagamentos online de forma simples e segura." },
];

/* Capturas (telemóvel) dos sites oficiais de lojas online conhecidas, tiradas a 12/12/2026, só como
   exemplo do tipo de loja (pedido do victor). Não são alunos nem parceiros do MM Club. */
const STORES = [
  { img: lojaGymshark, name: "Gymshark", tag: "Roupa de ginásio", domain: "gymshark.com" },
  { img: lojaSkims, name: "SKIMS", tag: "Moda", domain: "skims.com" },
  { img: lojaKylie, name: "Kylie Cosmetics", tag: "Maquilhagem", domain: "kyliecosmetics.com" },
  { img: lojaAllbirds, name: "Allbirds", tag: "Calçado", domain: "allbirds.com" },
  { img: lojaMvmt, name: "MVMT", tag: "Relógios", domain: "mvmt.com" },
];

const TESTIMONIALS = [
  { name: "Carla M.", id: "-bQOzQ-RZ1o" },
  { name: "Ricardo S.", id: "M3LaE_ata1E" },
  { name: "Ana P.", id: "mQR4PPzSH_s" },
  { name: "João L.", id: "_NMZ5Q_xL7M" },
];

function CTA({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <div className={`flex flex-col items-center ${className}`}>
      <button type="button" onClick={onClick} className="ws-btn flex w-full max-w-md items-center justify-center gap-2 rounded-2xl px-6 py-[18px] text-[15px] font-extrabold uppercase tracking-wide sm:text-base">
        Reservar a minha vaga gratuita <ArrowRight className="h-5 w-5" />
      </button>
      <p className="mt-3 text-center text-[12px] font-medium text-white/55 sm:text-[13px]">100% Online • Gratuito • Link enviado no WhatsApp</p>
    </div>
  );
}

function SectionTitle({ kicker, children }: { kicker: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#C5A059]">{kicker}</p>
      <h2 className="mt-2 text-[26px] font-extrabold leading-tight text-white sm:text-4xl">{children}</h2>
    </div>
  );
}

/** Só a sessão em que a pessoa entraria agora (sem dizer que há sessões todos os dias, pedido do victor). */
function NextSessionLabel() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <>Ao vivo às 20:30 (Lisboa)</>;
  const s = workshopSessionFor(now);
  return <>{sessionLabel(s.date, s.time, now)} (Lisboa)</>;
}

function SeatsBar() {
  const { data } = useQuery({ queryKey: ["workshop-seats"], queryFn: () => getWorkshopSeats(), staleTime: 60_000, refetchInterval: 120_000 });
  const pct = data ? Math.round((data.taken / Math.max(1, data.total)) * 100) : 0;
  return (
    <div className="mx-auto mt-7 w-full max-w-md">
      <div className="flex items-center justify-between text-[12px] font-semibold">
        <span className="flex items-center gap-1.5 text-white/80"><Users className="h-3.5 w-3.5 text-[#C5A059]" /> Vagas do workshop</span>
        <span className="tabular-nums text-[#C5A059]">{data ? `${pct}% preenchidas` : "…"}</span>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-[width] duration-1000" style={{ width: `${Math.max(pct, data ? 3 : 0)}%`, background: "linear-gradient(90deg,#a9843f,#C5A059,#f0d9a3)" }} />
      </div>
    </div>
  );
}

function StoreShowcase() {
  const [active, setActive] = useState(0);
  return (
    <>
      <div className="mx-auto mt-9 flex h-[420px] max-w-[760px] gap-2 sm:h-[640px] sm:gap-3">
        {STORES.map((s, i) => {
          const on = i === active;
          return (
            <button
              key={s.name}
              type="button"
              onClick={() => setActive(i)}
              onMouseEnter={() => setActive(i)}
              aria-label={`Ver exemplo: ${s.name}`}
              aria-pressed={on}
              className={`group relative overflow-hidden rounded-2xl border transition-[flex-grow,border-color] duration-500 ease-out ${on ? "border-[#C5A059]/70" : "border-white/10"}`}
              style={{ flexGrow: on ? 6 : 1, flexBasis: 0 }}
            >
              <img src={s.img} alt={`Página inicial da loja online ${s.name}`} loading={i < 2 ? "eager" : "lazy"} decoding="async" className={`absolute inset-0 h-full w-full object-cover object-top transition duration-700 ${on ? "scale-100" : "grayscale-[70%]"}`} />
              <span className={`absolute inset-0 bg-gradient-to-t from-black/95 via-black/10 to-transparent transition-opacity ${on ? "opacity-100" : "opacity-60"}`} />
              <span className={`absolute inset-x-0 bottom-0 p-4 text-left transition-opacity duration-300 ${on ? "opacity-100" : "opacity-0"}`}>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C5A059] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-black"><ShoppingBag className="h-3 w-3" /> {s.tag}</span>
                <span className="mt-2 block text-lg font-bold text-white sm:text-xl">{s.name}</span>
                <span className="block text-[12px] text-white/55">{s.domain}</span>
              </span>
              {!on && <span className="absolute bottom-16 left-1/2 hidden -translate-x-1/2 -rotate-90 whitespace-nowrap text-[11px] font-bold uppercase tracking-widest text-white sm:block">{s.name}</span>}
            </button>
          );
        })}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-[11px] leading-relaxed text-white/35">Capturas dos sites oficiais destas marcas, só como exemplo de lojas online de sucesso. As marcas pertencem aos respetivos donos e não têm ligação ao MM Club.</p>
    </>
  );
}

function TestimonialCard({ t }: { t: (typeof TESTIMONIALS)[number] }) {
  const [playing, setPlaying] = useState(false);
  const [thumb, setThumb] = useState(0);
  const THUMBS = ["oardefault", "hqdefault"];
  return (
    <div className="ws-card relative aspect-[9/16] w-[58%] shrink-0 snap-start overflow-hidden rounded-2xl sm:w-auto">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${t.id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`}
          title={`Testemunho de ${t.name}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Ver testemunho de ${t.name}`} className="group absolute inset-0 h-full w-full">
          <img src={`https://i.ytimg.com/vi/${t.id}/${THUMBS[thumb]}.jpg`} alt="" loading="lazy" decoding="async" onError={() => setThumb(1)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
          <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
          <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#C5A059] text-black shadow-[0_0_0_8px_rgba(197,160,89,.2)] transition-transform group-hover:scale-110">
            <Play className="ml-0.5 h-6 w-6 fill-current" />
          </span>
          <span className="absolute inset-x-0 bottom-0 p-3.5 text-left text-sm font-bold text-white">{t.name}</span>
        </button>
      )}
    </div>
  );
}

function WorkshopPage() {
  useDarkChrome();
  const [open, setOpen] = useState(false);
  const openModal = useCallback(() => setOpen(true), []);
  const closeModal = useCallback(() => setOpen(false), []);

  const [showSticky, setShowSticky] = useState(false);
  const heroCta = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureWorkshopAttribution();
    loadTikTokPixel();
    const el = heroCta.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // O botão fixo só aparece quando o botão principal sai do ecrã.
    const io = new IntersectionObserver(([e]) => setShowSticky(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="ws-root relative min-h-screen overflow-x-hidden">
      <WorkshopStyles />
      <WorkshopRibbons />

      {/* HERO */}
      <section className="relative px-5 pb-14 pt-6 sm:pb-20 sm:pt-10">
        <div className="ws-glow left-1/2 top-0 h-[420px] w-[420px] -translate-x-1/2" />
        <div className="relative mx-auto flex max-w-3xl flex-col items-center text-center">
          <WsLogo />
          <div className="mt-6"><LiveBadge /></div>
          <h1 className="mt-5 text-[32px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-[54px]">
            3 Segredos para criar uma <span className="ws-gold-text">loja online lucrativa</span> sem investir <span className="ws-gold-text">1€ em stock</span>
          </h1>
          <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-white/70 sm:text-lg">
            Aprenda a criar a sua loja online sem stock, armazém ou logística própria.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-white/70">
            <span className="flex items-center gap-1.5"><CalendarCheck className="h-4 w-4 text-[#C5A059]" /> <NextSessionLabel /></span>
            <span className="flex items-center gap-1.5"><MonitorPlay className="h-4 w-4 text-[#C5A059]" /> Ao vivo com Victor Muabi</span>
          </div>
          <div ref={heroCta} className="w-full"><CTA onClick={openModal} className="mt-8 w-full" /></div>
          <SeatsBar />
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section className="relative border-t border-white/5 px-5 py-14 sm:py-20">
        <SectionTitle kicker="Simples e rápido">Como funciona?</SectionTitle>
        <div className="mx-auto mt-9 grid max-w-5xl gap-3.5 sm:grid-cols-3 sm:gap-5">
          {STEPS.map((s, i) => (
            <div key={s.title} className="ws-card flex items-start gap-4 rounded-2xl p-5 sm:flex-col sm:p-6">
              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#C5A059]/12 text-[#C5A059] ring-1 ring-[#C5A059]/30">
                <s.icon className="h-6 w-6" />
                <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#C5A059] text-xs font-extrabold text-black">{i + 1}</span>
              </span>
              <div>
                <h3 className="text-[17px] font-bold text-white">{s.title}</h3>
                <p className="mt-1 text-[14px] leading-relaxed text-white/60">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* O QUE VAIS APRENDER */}
      <section className="relative px-5 py-14 sm:py-20">
        <div className="ws-glow -left-40 top-20 h-[360px] w-[360px]" />
        <SectionTitle kicker="Conteúdo do workshop">O que vais aprender</SectionTitle>
        <div className="relative mx-auto mt-9 grid max-w-5xl gap-3.5 sm:grid-cols-2 sm:gap-5">
          {LEARN.map((l) => (
            <div key={l.title} className="ws-card ws-border-anim flex items-start gap-4 rounded-2xl p-5 sm:p-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-[#e2c27f] to-[#a9843f] text-black"><l.icon className="h-5 w-5" /></span>
              <div>
                <h3 className="text-[17px] font-bold text-white">{l.title}</h3>
                <p className="mt-1 text-[14px] leading-relaxed text-white/60">{l.text}</p>
              </div>
            </div>
          ))}
        </div>
        <CTA onClick={openModal} className="mt-10" />
      </section>

      {/* EXEMPLOS DE LOJAS */}
      <section className="relative border-t border-white/5 px-5 py-14 sm:py-20">
        <SectionTitle kicker="Inspiração">Lojas online que são referência</SectionTitle>
        <p className="mx-auto mt-3 max-w-xl text-center text-[14px] text-white/55">Grandes marcas que vendem pela internet. Toca em cada uma para a veres em destaque.</p>
        <div className="mx-auto max-w-5xl"><StoreShowcase /></div>
      </section>

      {/* TESTEMUNHOS */}
      <section className="relative px-5 py-14 sm:py-20">
        <SectionTitle kicker="Quem já aprendeu">Testemunhos de alunos</SectionTitle>
        <div className="mx-auto mt-9 max-w-5xl">
          <div className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            {TESTIMONIALS.map((t) => <TestimonialCard key={t.id} t={t} />)}
          </div>
        </div>
      </section>

      {/* QUEM É VICTOR MUABI */}
      <section className="relative border-t border-white/5 px-5 py-14 sm:py-20">
        <div className="ws-glow -right-40 top-10 h-[380px] w-[380px]" />
        <div className="relative mx-auto grid max-w-5xl items-center gap-8 sm:grid-cols-[0.9fr_1.1fr] sm:gap-12">
          <div className="ws-border-anim relative mx-auto aspect-[4/5] w-full max-w-[340px] overflow-hidden rounded-3xl">
            <img src={victorPhoto} alt="Victor Muabi" loading="lazy" className="h-full w-full object-cover object-top" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <span className="absolute bottom-4 left-4 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-[#C5A059] backdrop-blur">Fundador do MM Club</span>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#C5A059]">O teu mentor</p>
            <h2 className="mt-2 text-[28px] font-extrabold leading-tight text-white sm:text-4xl">Quem é <span className="ws-gold-text">Victor Muabi</span>?</h2>
            <div className="mt-5 space-y-4 text-[15px] leading-relaxed text-white/70">
              <p>Victor Muabi é o fundador do MM Club e da Marca Milionária, uma escola dedicada a quem quer começar e crescer no comércio eletrónico.</p>
              <p>Ensina, de forma prática e direta, como criar uma loja online sem stock: escolher produtos, montar a loja, vender pela internet e receber pagamentos.</p>
              <p>Neste workshop ao vivo partilha os 3 segredos que considera essenciais para quem está a começar do zero.</p>
            </div>
          </div>
        </div>
        <CTA onClick={openModal} className="mt-12" />
      </section>

      {/* RODAPÉ */}
      <footer className="border-t border-white/5 px-5 pb-28 pt-10 text-center sm:pb-12">
        <WsLogo className="opacity-70" size={24} />
        <nav className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] text-white/55">
          <Link to="/privacidade" className="hover:text-[#C5A059]">Política de Privacidade</Link>
          <Link to="/termos" className="hover:text-[#C5A059]">Termos</Link>
          <a href="#aviso-legal" className="hover:text-[#C5A059]">Aviso Legal</a>
        </nav>
        <p id="aviso-legal" className="mx-auto mt-6 max-w-2xl text-[11px] leading-relaxed text-white/35">
          Aviso legal: este workshop tem fins educativos. Não prometemos nem garantimos qualquer resultado financeiro; os resultados dependem do trabalho, da dedicação e das circunstâncias de cada pessoa. Os testemunhos refletem experiências individuais. Este site não faz parte da Meta (Facebook, Instagram) nem do TikTok, nem é apoiado por estas empresas.
        </p>
        <p className="mt-4 text-[11px] text-white/30">© {new Date().getFullYear()} MM Club · Marca Milionária</p>
      </footer>

      {/* Botão fixo no telemóvel */}
      <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black/85 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur transition-transform duration-300 sm:hidden ${showSticky && !open ? "translate-y-0" : "translate-y-full"}`} aria-hidden={!showSticky}>
        <button type="button" onClick={openModal} className="ws-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-[14px] font-extrabold uppercase tracking-wide">
          <Store className="h-4 w-4" /> Reservar vaga gratuita
        </button>
      </div>

      <WorkshopReserveModal open={open} onClose={closeModal} />
    </div>
  );
}
