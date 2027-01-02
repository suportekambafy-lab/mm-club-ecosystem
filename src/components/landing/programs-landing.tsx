import { Link } from "@tanstack/react-router";
import { useNavyChrome } from "./mobile-tab-bar";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Mail,
  Menu,
  Minus,
  Plus,
  X,
} from "lucide-react";
import { MMLogo } from "@/components/mm/logo";
import { cn } from "@/lib/utils";
import { VideoTestimonialsGrid } from "./video-testimonials";
import heroImg from "@/assets/home-mentor-aula.jpg";
import { StoreJourney } from "./store-journey";
import { ClubPanels } from "./club-panels";
import { Reveal } from "./reveal";
import victorSecretaria from "@/assets/landing/victor-secretaria.webp";
import victorCozinha from "@/assets/landing/victor-cozinha.webp";
import victorNoite from "@/assets/landing/victor-noite.webp";
import criativoIa from "@/assets/home-criativo-5.webp";
import { MobileTabBar } from "./mobile-tab-bar";
import mentorVictor from "@/assets/mentores/victor.jpg";
import mentorLeandro from "@/assets/mentores/leandro.jpg";
import mentorPablo from "@/assets/mentores/pablo.jpg";
import mentorGaby from "@/assets/mentores/gabi.jpg";
import mentorBrenda from "@/assets/mentores/brenda.jpg";

/* ------------------------------------------------------------------ */
/* Programas (os mesmos clubes de src/lib/club/products.ts)            */
/* ------------------------------------------------------------------ */

export type ProgramId = "ecommerce" | "cod" | "infoprodutos" | "ia";

export type Program = {
  id: ProgramId;
  name: string;
  short: string;
  slug: string;
  description: string;
};

export const PROGRAMS: Program[] = [
  {
    id: "ecommerce",
    slug: "e-commerce",
    name: "MM Club E-commerce",
    short: "E-commerce",
    description:
      "O programa base. Crias a tua marca e a tua loja online e aprendes a vender com tráfego pago, do primeiro produto à primeira campanha.",
  },
  {
    id: "cod",
    slug: "cash-on-delivery",
    name: "MM Club Cash on Delivery",
    short: "Cash on Delivery",
    description:
      "Vende com pagamento na entrega. Plataformas de COD, fornecedores, características de um produto vencedor e a loja pronta a receber encomendas.",
  },
  {
    id: "infoprodutos",
    slug: "infoprodutos",
    name: "MM Club Infoprodutos",
    short: "Infoprodutos",
    description:
      "Transforma conhecimento em negócio. Lançamentos, vendas como afiliado e social media para construir audiência e vender produtos digitais.",
  },
  {
    id: "ia",
    slug: "ia",
    name: "MM Club IA",
    short: "IA",
    description:
      "Inteligência artificial e automações aplicadas ao teu negócio: menos tarefas manuais, mais tempo para vender.",
  },
];

/* ------------------------------------------------------------------ */

/* Paleta pedida pelo victor (08/12): azul-marinho, fundo branco e dourado. */
export const LIGHT = {
  "--background": "oklch(1 0 0)",
  "--foreground": "oklch(0.24 0.05 245)",
  "--surface-1": "oklch(0.97 0.006 80)",
  "--surface-2": "oklch(0.94 0.008 80)",
  "--card": "oklch(1 0 0)",
  "--muted-foreground": "oklch(0.47 0.03 245)",
  "--primary": "oklch(0.68 0.08 72)",
  "--primary-foreground": "oklch(0.24 0.05 245)",
  "--gold-soft": "oklch(0.74 0.08 74)",
  "--border": "oklch(0.24 0.05 245 / 12%)",
  "--hairline": "oklch(0.68 0.08 72 / 40%)",
  "--ring": "oklch(0.68 0.08 72 / 60%)",
} as React.CSSProperties;

export const NAVY = {
  "--background": "oklch(0.24 0.05 245)",
  "--foreground": "oklch(0.98 0.003 80)",
  "--surface-1": "oklch(0.29 0.055 245)",
  "--surface-2": "oklch(0.33 0.055 245)",
  "--muted-foreground": "oklch(0.86 0.015 245)",
  "--border": "oklch(1 0 0 / 14%)",
} as React.CSSProperties;

/** Palavra de destaque em itálico dourado, como nos títulos da referência. */
export function Accent({ children }: { children: React.ReactNode }) {
  return <em
      style={{ fontFamily: '"Instrument Serif", Georgia, serif' }}
      className="font-normal italic tracking-normal text-primary"
    >{children}</em>;
}

export function ProgramsLanding() {
  useNavyChrome();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground" style={LIGHT}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap" />
      <Nav scrolled={scrolled} />
      <Hero />
      <StoreJourney />
      <ClubPanels />
      <ProgramsList />
      <Mentors />
      <Results />
      <HowToJoin />
      <Faq />
      <FinalCta />
      <Footer />
      <MobileTabBar />
    </div>
  );
}

/* ---------- NAV ---------- */

const NAV_LINKS: [string, string][] = [
  ["Programas", "programas"],
  ["O clube", "ecossistema"],
  ["Mentores", "mentores"],
  ["Depoimentos", "resultados"],
  ["Perguntas", "perguntas"],
];

export function Nav({ scrolled }: { scrolled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <header
      style={NAVY}
      className={cn(
        "fixed inset-x-0 top-0 z-50 text-foreground transition-colors duration-300",
        scrolled || open ? "border-b border-border bg-background" : "bg-transparent",
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
        <Link to="/" aria-label="MM Club">
          <MMLogo size={32} gold />
        </Link>
        <nav className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map(([label, id]) => (
            <a key={id} href={`/#${id}`} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link
            to="/auth"
            className="hidden rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
          >
            Área do aluno
          </Link>
          <Link
            to="/aplicacao"
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
          >
            Aplicar <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border lg:hidden"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-border px-5 pb-5 pt-2 lg:hidden">
          {NAV_LINKS.map(([label, id]) => (
            <a
              key={id}
              href={`/#${id}`}
              onClick={() => setOpen(false)}
              className="block border-b border-border py-3.5 text-base text-foreground/90"
            >
              {label}
            </a>
          ))}
          <Link to="/auth" className="block py-3.5 text-base text-muted-foreground">
            Área do aluno
          </Link>
        </nav>
      )}
    </header>
  );
}

/* ---------- HERO: escolhe o objetivo, vê o programa ---------- */


function Hero() {
  const facts: [string, string][] = [
    ["4", "programas"],
    ["+70", "aulas gravadas"],
    ["5", "mentores"],
    ["24 h", "IA para tirar dúvidas"],
  ];
  return (
    <section style={NAVY} className="relative isolate overflow-hidden bg-background pt-16 text-foreground sm:pt-0">
      {/* Telemóvel: foto em cima. A partir do tablet, a foto ocupa o lado direito. */}
      <div className="relative h-[270px] overflow-hidden sm:absolute sm:inset-y-0 sm:right-0 sm:-z-10 sm:h-full sm:w-[72%]">
        <img src={heroImg} alt="Victor Muabi, fundador do MM Club" fetchPriority="high" className="lp-hero-photo h-full w-full object-cover object-[62%_25%] sm:object-[56%_30%] lg:object-[48%_30%] sm:[mask-image:linear-gradient(90deg,transparent_1%,#000_14%)]" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,var(--background)_100%)] sm:bg-[linear-gradient(90deg,var(--background)_0%,color-mix(in_oklab,var(--background)_45%,transparent)_34%,transparent_60%)]" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 hidden h-64 bg-gradient-to-t from-background via-background/70 to-transparent sm:block" />
      </div>

      <div className="mx-auto flex max-w-7xl flex-col px-5 sm:min-h-[min(100svh,860px)] sm:px-6 sm:pt-32">
        <div className="-mt-10 max-w-[720px] sm:my-auto">
          <h1 className="lp-rise font-display text-[38px] leading-[1.02] tracking-tight sm:max-w-[420px] sm:text-[52px] lg:max-w-none lg:text-[80px]">
            Tira a ideia da cabeça. <span className="block"><Accent>Põe o negócio no ar.</Accent></span>
          </h1>
          <p className="lp-rise mt-4 max-w-[520px] text-[15.5px] sm:max-w-[380px] lg:max-w-[520px] leading-relaxed text-muted-foreground [animation-delay:120ms] sm:mt-6 sm:text-lg">
            Aulas passo a passo, lives com mentores, comunidade e ferramentas de IA para criares o teu negócio online, mesmo a começar do zero.
          </p>
          <div className="lp-rise mt-7 flex flex-col gap-3 [animation-delay:220ms] sm:mt-9 sm:flex-row sm:items-center">
            <Link
              to="/aplicacao"
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-4 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-gold-soft sm:text-base"
            >
              Falar com um especialista <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a href="#programas" className="inline-flex items-center justify-center rounded-full px-5 py-3 text-[15px] font-medium text-foreground/90 underline decoration-primary decoration-1 underline-offset-[6px] transition-colors hover:text-foreground">
              Ver os programas
            </a>
          </div>
        </div>

        <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border py-7 sm:mt-14 sm:flex sm:justify-between sm:py-8">
          {facts.map(([n, l]) => (
            <div key={l} className="flex flex-col-reverse gap-0.5 sm:flex-row-reverse sm:items-baseline sm:gap-2.5">
              <dt className="text-[13px] text-muted-foreground sm:text-sm">{l}</dt>
              <dd className="font-display text-[22px] sm:text-[26px]">{n}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ---------- PROGRAMAS ---------- */

export function SectionHead({ title, accent, text }: { title: string; accent?: string; text?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 className="text-balance font-display text-[30px] leading-[1.06] tracking-tight sm:text-5xl">
        {title}
        {accent && (
          <>
            {" "}
            <Accent>{accent}</Accent>
          </>
        )}
      </h2>
      {text && <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground sm:mt-4 sm:text-lg">{text}</p>}
    </div>
  );
}

const PROGRAM_EXTRA: Record<ProgramId, { img: string; pos: string; facts: string }> = {
  ecommerce: { img: victorSecretaria, pos: "50% 25%", facts: "5 módulos · 24 aulas gravadas" },
  cod: { img: victorCozinha, pos: "55% 30%", facts: "5 módulos · 26 aulas gravadas" },
  infoprodutos: { img: "", pos: "", facts: "3 cursos · 22 aulas gravadas" },
  ia: { img: criativoIa, pos: "50% 30%", facts: "MM Studio e MM Inteligence" },
};

function ProgramsList() {
  return (
    <section id="programas" className="scroll-mt-16 py-16 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <Reveal className="max-w-3xl">
          <h2 className="text-balance font-display text-[30px] leading-[1.06] tracking-tight sm:text-5xl lg:text-[56px]">
            Um clube, <Accent>quatro caminhos.</Accent>
          </h2>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-lg">
            Escolhe pelo negócio que queres ter. Se não tens a certeza, a equipa ajuda-te a decidir.
          </p>
        </Reveal>
        <div className="mt-8 border-b border-border sm:mt-14">
          {PROGRAMS.map((p) => (
            <ProgramRow key={p.id} p={p} />
          ))}
        </div>
      </div>
    </section>
  );
}

function ProgramRow({ p }: { p: Program }) {
  const x = PROGRAM_EXTRA[p.id];
  return (
    <Link
      to="/programas/$programa"
      params={{ programa: p.slug }}
      className="group grid gap-5 border-t border-border py-7 sm:grid-cols-[1fr_240px] sm:items-center sm:gap-8 sm:py-9 lg:grid-cols-[1fr_1.05fr_300px_48px] lg:gap-10"
    >
      <h3 className="font-display text-[26px] leading-[1.05] tracking-tight transition-transform duration-500 sm:text-[34px] lg:text-[40px] lg:group-hover:translate-x-2">
        {p.short}
      </h3>
      <div className="sm:col-start-1 lg:col-start-auto">
        <p className="max-w-lg text-[15px] leading-relaxed text-foreground/80">{p.description}</p>
        <p className="mt-3 text-sm font-semibold">{x.facts}</p>
      </div>
      <div className="relative aspect-[2/1] overflow-hidden sm:aspect-[16/10] rounded-2xl bg-[#072135] max-sm:-order-1 sm:col-start-2 sm:row-span-2 sm:row-start-1 lg:col-start-auto lg:row-span-1 lg:row-start-auto">
        {x.img ? (
          <img
            src={x.img}
            alt=""
            loading="lazy"
            style={{ objectPosition: x.pos }}
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full transition-transform duration-700 group-hover:scale-105">
            {[mentorPablo, mentorGaby, mentorLeandro].map((src) => (
              <img key={src} src={src} alt="" loading="lazy" className="h-full w-1/3 object-cover object-top" />
            ))}
          </div>
        )}
      </div>
      <span
        aria-hidden
        className="hidden h-12 w-12 items-center justify-center rounded-full border border-foreground/20 transition-colors group-hover:border-primary group-hover:bg-primary lg:flex"
      >
        <ArrowUpRight className="h-5 w-5" />
      </span>
    </Link>
  );
}

/* ---------- COMO ENTRAR ---------- */

function HowToJoin() {
  const steps = [
    { title: "Envias a aplicação", text: "São 13 perguntas rápidas. Leva cerca de 2 minutos." },
    { title: "Falamos no WhatsApp", text: "Percebemos o teu objetivo e dizemos-te que programa faz sentido, ou se não faz." },
    { title: "Começas a aplicar", text: "O acesso fica ativo assim que o pagamento é confirmado." },
  ];
  return (
    <section className="pt-16 sm:pt-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <h2 className="text-balance font-display text-[30px] leading-[1.06] tracking-tight sm:text-5xl">
          Entrar começa <Accent>com uma conversa.</Accent>
        </h2>
        <ol className="mt-8 grid md:mt-14 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="relative border-l border-primary/60 pb-8 pl-6 last:pb-0 md:border-l-0 md:border-t md:pb-0 md:pl-0 md:pr-10 md:pt-8">
              <span aria-hidden className="absolute -left-[7px] top-1 h-[13px] w-[13px] rounded-full bg-primary ring-4 ring-background md:-top-[7px] md:left-0" />
              <p className="font-display text-lg leading-tight sm:text-xl">{i + 1}. {s.title}</p>
              <p className="mt-2 max-w-xs text-[15px] leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------- MENTORES ---------- */

export const MENTORS: { first: string; last: string; photo: string; text: string }[] = [
  { first: "Victor", last: "Muabi", photo: mentorVictor, text: "Fundador do MM Club e da Marca Milionária." },
  {
    first: "Leandro",
    last: "Santana",
    photo: mentorLeandro,
    text: "Fundador da EDA Educação. Professor do curso Lançamentos 4 em 1.",
  },
  {
    first: "Pablo",
    last: "Mendes",
    photo: mentorPablo,
    text: "Fundador da EDA Educação. Professor do curso Start como Afiliado.",
  },
  {
    first: "Gaby",
    last: "Antony",
    photo: mentorGaby,
    text: "Especialista em social media para negócios. Professora do curso Nova Era do Social Media.",
  },
  { first: "Brenda", last: "Percontini", photo: mentorBrenda, text: "Gestora de tráfego pago. No MM Club ensina a criar, testar e otimizar anúncios que trazem vendas." },
];

function Mentors() {
  const scroller = useRef<HTMLDivElement>(null);
  const pausedUntil = useRef(0);
  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  // Passagem automática (pára alguns segundos quando a pessoa toca ou arrasta).
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      const el = scroller.current;
      if (!el || Date.now() < pausedUntil.current) return;
      const card = el.firstElementChild as HTMLElement | null;
      if (!card) return;
      const step = card.offsetWidth + 12;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step, behavior: "smooth" });
    }, 3500);
    return () => window.clearInterval(id);
  }, []);
  const pause = () => {
    pausedUntil.current = Date.now() + 8000;
  };
  return (
    <section id="mentores" style={NAVY} className="scroll-mt-20 bg-background py-16 text-foreground sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-balance font-display text-3xl leading-[1.04] tracking-tight sm:text-5xl">
            No MM Club, aprendes <span className="whitespace-nowrap"><Accent>com quem faz.</Accent></span>
          </h2>
          <p className="mt-4 text-base text-muted-foreground">
            Empreendedores que vivem o digital todos os dias e ensinam o que aplicam nos seus negócios.
          </p>
        </div>

        <div className="relative mt-10">
          <div
            ref={scroller}
            onPointerDown={pause}
            onTouchStart={pause}
            onWheel={pause}
            className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0 [&::-webkit-scrollbar]:hidden"
          >
            {MENTORS.map((m) => (
              <article
                key={m.first}
                className="relative w-[calc((100%-12px)/2.15)] shrink-0 snap-start overflow-hidden rounded-xl bg-surface-1 sm:w-[46%] sm:rounded-2xl lg:w-[calc((100%-3rem)/4)]"
              >
                <img
                  src={m.photo}
                  alt={`${m.first} ${m.last}`}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[600/900] w-full object-cover object-top sm:aspect-[600/690]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.2_0.05_245)] via-[oklch(0.2_0.05_245/0.55)] via-35% to-transparent to-60%" />
                <div className="absolute inset-x-0 bottom-0 p-3 sm:p-5">
                  <p className="font-display text-base leading-none text-white sm:text-2xl">{m.first}</p>
                  <p className="mt-1 text-[18px] leading-none sm:text-[28px]">
                    <Accent>{m.last}</Accent>
                  </p>
                  <div className="mt-2.5 h-px w-full bg-primary/80 sm:mt-4" />
                  <p className="mt-2 line-clamp-3 text-[10.5px] leading-snug text-white/85 sm:mt-3 sm:line-clamp-none sm:text-sm">{m.text}</p>
                </div>
              </article>
            ))}
          </div>
          <button
            type="button"
            aria-label="Anterior"
            onClick={() => scrollBy(-1)}
            className="absolute -left-4 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg sm:flex lg:hidden"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Seguinte"
            onClick={() => scrollBy(1)}
            className="absolute -right-4 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg sm:flex lg:hidden"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-10 text-center">
          <Link
            to="/aplicacao"
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
          >
            Quero aprender com eles <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- RESULTADOS ---------- */

function Results() {
  return (
    <section id="resultados" className="scroll-mt-20 bg-surface-1 py-14 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <SectionHead
          title="Ouve quem"
          accent="já está dentro."
          text="Alunos do MM Club contam a sua experiência. Os resultados dependem do trabalho de cada um."
        />
        <div className="mt-8 sm:mt-12">
          <VideoTestimonialsGrid />
        </div>
      </div>
    </section>
  );
}

/* ---------- PERGUNTAS ---------- */

const FAQ: { q: string; a: string }[] = [
  {
    q: "O que é o MM Club?",
    a: "É o clube privado da Marca Milionária para quem quer construir um negócio online. Cada programa junta aulas gravadas passo a passo, lives com mentores, uma comunidade de membros e ferramentas de IA, tudo numa só plataforma que usas no computador ou como app no telemóvel. A ideia não é só ver aulas: é aplicar, tirar dúvidas e avançar com acompanhamento.",
  },
  {
    q: "Que programa é o certo para mim?",
    a: "Depende do que queres construir. O E-commerce é para criar a tua loja online e marca própria; o Cash on Delivery é para vender com pagamento na entrega; o Infoprodutos é para transformar o que sabes em cursos e produtos digitais; e o IA é para usar inteligência artificial no teu negócio. Se tiveres dúvidas, envia a aplicação: na conversa com a equipa vemos o teu momento e dizemos-te qual faz mais sentido.",
  },
  {
    q: "Como funciona a entrada?",
    a: "Primeiro envias a aplicação, que são 13 perguntas rápidas (cerca de 2 minutos). Depois alguém da nossa equipa fala contigo no WhatsApp para perceber o teu objetivo e a tua situação, e explica-te as condições do programa. Se fizer sentido para os dois lados, recebes o link de pagamento e o acesso fica ativo assim que o pagamento é confirmado.",
  },
  {
    q: "O que recebo ao entrar?",
    a: "Acesso às aulas e módulos do teu programa na Academia, às lives e às respetivas gravações, à comunidade de membros e às ferramentas do MM Studio para criar imagens e vídeos com IA. Tens também a MM Inteligence, uma IA que conhece as aulas e te ajuda a tirar dúvidas a qualquer hora. Ao concluir um curso, recebes o certificado.",
  },
  {
    q: "Preciso de experiência ou de já ter um negócio?",
    a: "Não. Os programas começam pelo básico e avançam passo a passo, por isso servem para quem está a começar do zero. Quem já vende também aproveita, porque encontra estratégias e ferramentas para crescer. O mais importante é teres tempo para aplicar o que aprendes.",
  },
  {
    q: "Quanto tempo preciso por semana?",
    a: "Vais ao teu ritmo, porque as aulas ficam gravadas e disponíveis a qualquer hora. Recomendamos pelo menos uma aula por semana, aplicada ao teu negócio: quem mantém esse ritmo é quem avança mais. As lives ficam gravadas se não puderes assistir em direto.",
  },
  {
    q: "Os resultados são garantidos?",
    a: "Não. O MM Club dá-te o método, o acompanhamento e as ferramentas, mas os resultados dependem do trabalho, do tempo e do investimento de cada pessoa. Os depoimentos que vês nesta página são de alunos reais e mostram o que é possível, não uma promessa.",
  },
  {
    q: "Durante quanto tempo tenho acesso?",
    a: "O acesso dura 6 meses a contar da confirmação do pagamento, salvo se a oferta que escolheres indicar outro prazo. Nesse período podes ver e rever as aulas as vezes que quiseres.",
  },
  {
    q: "Posso pagar em prestações?",
    a: "Sim, em algumas ofertas. As opções de pagamento são explicadas na conversa com a equipa e aparecem no link de pagamento. Pagar em prestações não muda o valor total.",
  },
  {
    q: "Posso pedir reembolso?",
    a: "Sim. Tens 14 dias a contar da compra para pedir o reembolso, desde que não tenhas consumido nenhum conteúdo (abrir uma aula, uma live ou usar uma ferramenta conta como consumo). As regras completas estão nos Termos do Contrato.",
  },
  {
    q: "Como falo com a equipa?",
    a: "Antes de entrar, o caminho mais rápido é enviar a aplicação: a equipa fala contigo no WhatsApp. Para outras questões, usa a página de suporte ou escreve para geral@mmclub.pt.",
  },
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="perguntas" className="scroll-mt-20 py-14 sm:py-24">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <SectionHead title="Ainda tens" accent="dúvidas?" />
        <div className="divide-y divide-border border-y border-border">
          {FAQ.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left"
                >
                  <span className="text-base font-medium sm:text-lg">{f.q}</span>
                  {isOpen ? (
                    <Minus className="h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                </button>
                {isOpen && <p className="-mt-1 pb-5 pr-8 text-sm leading-relaxed text-muted-foreground">{f.a}</p>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------- CTA FINAL + RODAPÉ ---------- */

function FinalCta() {
  return (
    <section style={NAVY} className="relative isolate overflow-hidden bg-[#03111c] text-foreground">
      <div className="relative h-[280px] overflow-hidden sm:absolute sm:inset-y-0 sm:right-0 sm:-z-10 sm:h-full sm:w-[68%]">
        <img src={victorNoite} alt="" loading="lazy" className="h-full w-full object-cover object-[50%_35%]" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,transparent_40%,#03111c_100%)] sm:bg-[linear-gradient(90deg,#03111c_0%,transparent_55%)]" />
      </div>
      <div className="mx-auto max-w-7xl px-5 pb-16 sm:px-6 sm:py-40">
        <div className="max-w-xl">
          <h2 className="text-balance font-display text-[34px] leading-[1.04] tracking-tight sm:text-6xl">
            Conta-nos a tua ideia. <Accent><span className="whitespace-nowrap">Dizemos-te</span> por onde começar.</Accent>
          </h2>
          <p className="mt-4 text-[15.5px] text-muted-foreground sm:text-lg">Leva cerca de 2 minutos. A nossa equipa fala contigo no WhatsApp.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/aplicacao"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-4 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
            >
              Falar com um especialista <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/auth"
              className="inline-flex items-center justify-center rounded-full border border-white/30 px-7 py-4 text-[15px] font-medium transition-colors hover:border-primary"
            >
              Já sou aluno
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer style={NAVY} className="bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr_1fr]">
        <div>
          <MMLogo size={30} gold />
          <p className="mt-4 max-w-xs text-sm text-muted-foreground">O clube privado da Marca Milionária.</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Programas</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {PROGRAMS.map((p) => (
              <li key={p.id}>
                <Link to="/programas/$programa" params={{ programa: p.slug }} className="text-foreground/85 hover:text-foreground">
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Clube</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link to="/aplicacao" className="text-foreground/85 hover:text-foreground">Enviar aplicação</Link></li>
            <li><Link to="/auth" className="text-foreground/85 hover:text-foreground">Área do aluno</Link></li>
            <li><Link to="/candidatura-closer" className="text-foreground/85 hover:text-foreground">Trabalha connosco</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Ajuda</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link to="/suporte" className="text-foreground/85 hover:text-foreground">Suporte</Link></li>
            <li><Link to="/termos" className="text-foreground/85 hover:text-foreground">Termos do Contrato</Link></li>
            <li><Link to="/privacidade" className="text-foreground/85 hover:text-foreground">Privacidade</Link></li>
            <li>
              <a href="mailto:geral@mmclub.pt" className="inline-flex items-center gap-1.5 text-foreground/85 hover:text-foreground">
                <Mail className="h-3.5 w-3.5" /> geral@mmclub.pt
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-7xl px-5 py-6 text-xs text-muted-foreground sm:px-6">
          © {new Date().getFullYear()} MM Club. Todos os direitos reservados.
        </p>
      </div>
    </footer>
  );
}
