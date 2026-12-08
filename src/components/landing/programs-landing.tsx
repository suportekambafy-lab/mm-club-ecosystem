import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  GraduationCap,
  Lock,
  Mail,
  Menu,
  MessagesSquare,
  Minus,
  Plus,
  Radio,
  Sparkles,
  X,
} from "lucide-react";
import { MMLogo } from "@/components/mm/logo";
import { cn } from "@/lib/utils";
import legacyCover from "@/assets/marca-milionaria-legacy-hero.jpg.asset.json";
import codCover from "@/assets/marca-milionaria-cover.png.asset.json";
import depoVendas from "@/assets/depoimento-vendas.jpg.asset.json";
import depoShopify from "@/assets/depoimento-shopify.jpg.asset.json";
import heroImg from "@/assets/home-mentor-aula.jpg";
import liveImg from "@/assets/home-live.jpg";
import nightDesk from "@/assets/dashboard-hero.jpg";
import communityImg from "@/assets/partners-hero.jpg";
import studioImg from "@/assets/studio-showcase-1.jpg";
import podcastImg from "@/assets/lesson-l4.jpg";
import mentorVictor from "@/assets/mentores/victor.jpg";
import mentorLeandro from "@/assets/mentores/leandro.jpg";
import mentorPablo from "@/assets/mentores/pablo.jpg";
import mentorGaby from "@/assets/mentores/gabi.jpg";

/* ------------------------------------------------------------------ */
/* Programas (os mesmos clubes de src/lib/club/products.ts)            */
/* ------------------------------------------------------------------ */

type ProgramId = "ecommerce" | "cod" | "infoprodutos" | "ia";

type Program = {
  id: ProgramId;
  name: string;
  short: string;
  description: string;
  image: string;
  badge: string;
  badgeTone: "gold" | "muted" | "soon";
  format: string;
  learn: string[];
  soon?: boolean;
};

const PROGRAMS: Program[] = [
  {
    id: "ecommerce",
    name: "MM Club E-commerce",
    short: "E-commerce",
    description:
      "O programa base. Crias a tua marca e a tua loja online e aprendes a vender com tráfego pago, do primeiro produto à primeira campanha.",
    image: legacyCover.url,
    badge: "Começa aqui",
    badgeTone: "gold",
    format: "Online · Aulas + comunidade",
    learn: ["Marca e loja Shopify", "Produto e fornecedores", "Tráfego pago e criativos"],
  },
  {
    id: "cod",
    name: "MM Club Cash on Delivery",
    short: "Cash on Delivery",
    description:
      "Vende com pagamento na entrega. Plataformas de COD, fornecedores, características de um produto vencedor e a loja pronta a receber encomendas.",
    image: codCover.url,
    badge: "Abre depois do E-commerce",
    badgeTone: "muted",
    format: "Online · Aulas + comunidade",
    learn: ["Plataformas de COD", "Fornecedores e financiamento", "Loja e coleções"],
  },
  {
    id: "infoprodutos",
    name: "MM Club Infoprodutos",
    short: "Infoprodutos",
    description:
      "Transforma conhecimento em negócio. Lançamentos, vendas como afiliado e social media para construir audiência e vender produtos digitais.",
    image: liveImg,
    badge: "Abre depois do E-commerce",
    badgeTone: "muted",
    format: "Online · Aulas + comunidade",
    learn: ["Lançamentos", "Afiliados", "Social media"],
  },
  {
    id: "ia",
    name: "MM Club IA",
    short: "IA",
    description:
      "Inteligência artificial e automações aplicadas ao teu negócio: menos tarefas manuais, mais tempo para vender.",
    image: nightDesk,
    badge: "Em breve",
    badgeTone: "soon",
    format: "Online",
    learn: ["IA no dia a dia do negócio", "Automações", "Conteúdo com IA"],
    soon: true,
  },
];

/* ------------------------------------------------------------------ */

/* Paleta pedida pelo victor (08/12): azul-marinho, fundo branco e dourado. */
const LIGHT = {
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

const NAVY = {
  "--background": "oklch(0.24 0.05 245)",
  "--foreground": "oklch(0.98 0.003 80)",
  "--surface-1": "oklch(0.29 0.055 245)",
  "--surface-2": "oklch(0.33 0.055 245)",
  "--muted-foreground": "oklch(0.86 0.015 245)",
  "--border": "oklch(1 0 0 / 14%)",
} as React.CSSProperties;

/** Palavra de destaque em itálico dourado, como nos títulos da referência. */
function Accent({ children }: { children: React.ReactNode }) {
  return <em
      style={{ fontFamily: '"Instrument Serif", Georgia, serif' }}
      className="font-normal italic tracking-normal text-primary"
    >{children}</em>;
}

export function ProgramsLanding() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground" style={LIGHT}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap" />
      <Nav scrolled={scrolled} />
      <Hero />
      <ProgramsGrid />
      <Journey />
      <Ecosystem />
      <Mentors />
      <Results />
      <Faq />
      <FinalCta />
      <Footer />
    </div>
  );
}

/* ---------- NAV ---------- */

const NAV_LINKS: [string, string][] = [
  ["Programas", "programas"],
  ["Ecossistema", "ecossistema"],
  ["Mentores", "mentores"],
  ["Resultados", "resultados"],
  ["Perguntas", "perguntas"],
];

function Nav({ scrolled }: { scrolled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <header
      style={NAVY}
      className={cn(
        "fixed inset-x-0 top-0 z-50 text-foreground transition-colors duration-300",
        scrolled || open ? "border-b border-border bg-background/95 backdrop-blur-xl" : "bg-transparent",
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
        <Link to="/" aria-label="MM Club">
          <MMLogo size={32} />
        </Link>
        <nav className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map(([label, id]) => (
            <a key={id} href={`#${id}`} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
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
              href={`#${id}`}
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

const GOALS: { label: string; program: ProgramId }[] = [
  { label: "Começar a vender online do zero", program: "ecommerce" },
  { label: "Vender com pagamento na entrega", program: "cod" },
  { label: "Vender o meu conhecimento", program: "infoprodutos" },
  { label: "Usar IA no meu negócio", program: "ia" },
];

function Hero() {
  const [goal, setGoal] = useState<ProgramId | null>(null);
  const picked = PROGRAMS.find((p) => p.id === goal) ?? null;

  return (
    <section style={NAVY} className="relative isolate overflow-hidden bg-background pb-16 pt-28 text-foreground sm:pb-24 sm:pt-36">
      <img
        src={heroImg}
        alt=""
        aria-hidden
        className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-[60%_25%] opacity-50 lg:w-[62%] lg:object-[45%_30%] lg:opacity-90"
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,var(--background)_0%,var(--background)_40%,color-mix(in_oklab,var(--background)_55%,transparent)_62%,color-mix(in_oklab,var(--background)_10%,transparent)_100%)] max-lg:bg-[linear-gradient(180deg,color-mix(in_oklab,var(--background)_55%,transparent)_0%,color-mix(in_oklab,var(--background)_95%,transparent)_55%)]"
      />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-background to-transparent" />

      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-primary">MM Club · Programas</p>
          <h1 className="mt-5 font-display text-[42px] leading-[0.98] tracking-tight sm:text-6xl lg:text-[72px]">
            Encontra o MM Club certo para <Accent>a fase do teu negócio.</Accent>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Programas online com aulas, comunidade, lives e ferramentas de IA. Diz-nos o que queres
            conseguir e mostramos-te por onde começar.
          </p>

          <div className="mt-9 rounded-3xl border border-border bg-surface-1/80 p-4 backdrop-blur-md sm:p-5">
            <p className="px-1 text-sm font-semibold">O que queres conseguir?</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {GOALS.map((g) => (
                <button
                  key={g.program}
                  type="button"
                  onClick={() => setGoal(g.program)}
                  className={cn(
                    "rounded-2xl border px-4 py-3 text-left text-sm transition-colors",
                    goal === g.program
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-background/40 text-foreground/85 hover:border-primary/50",
                  )}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {picked ? (
              <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-background/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">O teu programa</p>
                  <p className="mt-1 font-display text-xl">{picked.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {picked.id === "ecommerce"
                      ? "É o primeiro passo de todos os alunos."
                      : picked.soon
                        ? "Está a chegar. Começas pelo E-commerce e és avisado quando abrir."
                        : "Começas pelo E-commerce e este programa abre assim que o concluíres."}
                  </p>
                </div>
                <Link
                  to="/aplicacao"
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
                >
                  Enviar aplicação <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <a
                href="#programas"
                className="mt-4 inline-flex items-center gap-1.5 px-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Ou vê todos os programas <ArrowRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- PROGRAMAS ---------- */

function Badge({ tone, children }: { tone: Program["badgeTone"]; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] backdrop-blur",
        tone === "gold" && "bg-primary text-primary-foreground",
        tone === "muted" && "bg-black/55 text-white/90",
        tone === "soon" && "bg-white/15 text-white",
      )}
    >
      {tone === "muted" && <Lock className="h-3 w-3" />}
      {children}
    </span>
  );
}

function ProgramCard({ p }: { p: Program }) {
  return (
    <Link
      to="/aplicacao"
      style={LIGHT}
      className="group flex h-full flex-col overflow-hidden rounded-2xl bg-background text-foreground shadow-[0_24px_60px_-30px_rgba(0,0,0,0.6)] ring-1 ring-transparent transition hover:ring-primary"
    >
      <div className="relative aspect-[16/10] overflow-hidden">
        <img
          src={p.image}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn(
            "h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]",
            p.soon && "grayscale-[40%]",
          )}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
        <div className="absolute left-4 top-4">
          <Badge tone={p.badgeTone}>{p.badge}</Badge>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">{p.format}</p>
        <p className="mt-2 font-display text-2xl leading-tight">{p.name}</p>
        <p className="mt-3 text-sm leading-relaxed text-foreground/85">{p.description}</p>
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {p.learn.map((l) => (
            <li key={l} className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
              {l}
            </li>
          ))}
        </ul>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-sm font-semibold text-primary">
          {p.soon ? "Quero ser avisado" : "Quero este programa"}
          <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

function SectionHead({
  eyebrow,
  title,
  accent,
  text,
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  text?: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-primary">{eyebrow}</p>
      <h2 className="mt-4 font-display text-3xl leading-[1.04] tracking-tight sm:text-5xl">
        {title}
        {accent && (
          <>
            {" "}
            <Accent>{accent}</Accent>
          </>
        )}
      </h2>
      {text && <p className="mt-4 text-base leading-relaxed text-muted-foreground">{text}</p>}
    </div>
  );
}

function ProgramsGrid() {
  return (
    <section id="programas" style={NAVY} className="scroll-mt-20 bg-background py-16 text-foreground sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <SectionHead
          eyebrow="Programas"
          title="Um clube,"
          accent="quatro caminhos."
          text="Cada programa tem as suas aulas, a sua comunidade e as suas lives. Todos começam pelo E-commerce."
        />
        <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {PROGRAMS.map((p) => (
            <ProgramCard key={p.id} p={p} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- PERCURSO ---------- */

function Journey() {
  const steps = [
    {
      n: "01",
      title: "Envias a aplicação",
      text: "Respondes a umas perguntas rápidas e a nossa equipa fala contigo no WhatsApp.",
    },
    {
      n: "02",
      title: "Começas pelo E-commerce",
      text: "Marca, loja, produto e tráfego. É a base que todos os alunos fazem primeiro.",
    },
    {
      n: "03",
      title: "Escolhes a especialização",
      text: "Concluído o E-commerce, abrem o Cash on Delivery e os Infoprodutos. A IA chega em breve.",
    },
  ];
  return (
    <section className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <SectionHead eyebrow="Como funciona" title="Um percurso claro,"
          accent="passo a passo." />
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="rounded-2xl border border-border bg-surface-1 p-6">
              <span className="font-display text-4xl text-primary">{s.n}</span>
              <p className="mt-4 font-display text-xl">{s.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------- ECOSSISTEMA ---------- */

function Ecosystem() {
  const pillars = [
    {
      icon: GraduationCap,
      name: "Academia",
      text: "Aulas gravadas por módulos, com progresso guardado e certificado no fim.",
      image: podcastImg,
    },
    {
      icon: Bot,
      name: "MM Inteligence",
      text: "A IA do clube conhece as aulas e responde às tuas dúvidas a qualquer hora.",
      image: nightDesk,
    },
    {
      icon: MessagesSquare,
      name: "Comunidade",
      text: "Partilha resultados, tira dúvidas e cresce com quem está no mesmo caminho.",
      image: communityImg,
    },
    {
      icon: Radio,
      name: "Lives e MMCast",
      text: "Lives com a equipa e convidados, e o podcast do clube para ouvires onde quiseres.",
      image: liveImg,
    },
    {
      icon: Clapperboard,
      name: "MM Studio",
      text: "Cria fotos de produto, vídeos e criativos para anúncios com IA, dentro da plataforma.",
      image: studioImg,
    },
    {
      icon: Sparkles,
      name: "Serviços individuais",
      text: "Loja pronta, consultoria e mentoria individual para quem quer acelerar.",
      image: heroImg,
    },
  ];
  return (
    <section id="ecossistema" className="scroll-mt-20 bg-surface-1 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <SectionHead
          eyebrow="Ecossistema"
          title="Tudo o que precisas"
          accent="num só lugar."
          text="Em qualquer programa tens acesso às mesmas ferramentas do clube."
        />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pillars.map(({ icon: Icon, name, text, image }) => (
            <div key={name} className="group relative overflow-hidden rounded-2xl border border-border bg-background">
              <div className="relative h-40 overflow-hidden">
                <img src={image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover opacity-80" />
                <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
              </div>
              <div className="relative -mt-8 p-6 pt-0">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                  <Icon className="h-5 w-5" />
                </span>
                <p className="mt-4 font-display text-xl">{name}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- MENTORES ---------- */

const MENTORS: { first: string; last: string; photo: string; text: string }[] = [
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
];

function Mentors() {
  const scroller = useRef<HTMLDivElement>(null);
  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <section id="mentores" style={NAVY} className="scroll-mt-20 bg-background py-16 text-foreground sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-primary">Mentores</p>
          <h2 className="mt-4 font-display text-3xl leading-[1.04] tracking-tight sm:text-5xl">
            No MM Club, aprendes <Accent>com quem faz.</Accent>
          </h2>
          <p className="mt-4 text-base text-muted-foreground">
            Empreendedores que vivem o digital todos os dias e ensinam o que aplicam nos seus negócios.
          </p>
        </div>

        <div className="relative mt-10">
          <div
            ref={scroller}
            className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
          >
            {MENTORS.map((m) => (
              <article
                key={m.first}
                className="relative w-[78%] shrink-0 snap-start overflow-hidden rounded-2xl bg-surface-1 sm:w-[46%] lg:w-[calc((100%-3rem)/4)]"
              >
                <img
                  src={m.photo}
                  alt={`${m.first} ${m.last}`}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[600/690] w-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.2_0.05_245)] via-[oklch(0.2_0.05_245/0.55)] via-35% to-transparent to-60%" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="font-display text-2xl leading-none text-white">{m.first}</p>
                  <p className="mt-1 text-[28px] leading-none">
                    <Accent>{m.last}</Accent>
                  </p>
                  <div className="mt-4 h-px w-full bg-primary/80" />
                  <p className="mt-3 text-sm leading-snug text-white/85">{m.text}</p>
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
    <section id="resultados" className="scroll-mt-20 bg-surface-1 py-16 sm:py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <SectionHead
          eyebrow="Resultados"
          title="Resultados"
          accent="de alunos."
          text="Capturas partilhadas por alunos do MM Club na comunidade. Os resultados dependem do trabalho de cada um."
        />
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <img
            src={depoVendas.url}
            alt="Resultado de vendas de um aluno MM Club"
            loading="lazy"
            decoding="async"
            className="aspect-[4/5] w-full rounded-2xl object-cover ring-1 ring-border"
          />
          <img
            src={depoShopify.url}
            alt="Painel Shopify de um aluno MM Club"
            loading="lazy"
            decoding="async"
            className="aspect-[4/5] w-full translate-y-6 rounded-2xl object-cover ring-1 ring-border"
          />
        </div>
      </div>
    </section>
  );
}

/* ---------- PERGUNTAS ---------- */

const FAQ: { q: string; a: string }[] = [
  {
    q: "O que é o MM Club?",
    a: "É o clube privado da Marca Milionária: programas online com aulas, comunidade, lives, a IA MM Inteligence e as ferramentas do MM Studio, tudo na mesma plataforma.",
  },
  {
    q: "Por que programa começo?",
    a: "Todos os alunos começam pelo MM Club E-commerce. Quando o concluis, abrem o Cash on Delivery e os Infoprodutos. O MM Club IA abre em breve.",
  },
  {
    q: "Como entro?",
    a: "Envias a aplicação (são umas perguntas rápidas) e a nossa equipa entra em contacto contigo no WhatsApp para te explicar as condições.",
  },
  {
    q: "Preciso de experiência?",
    a: "Não. O E-commerce começa do zero: criar a marca, montar a loja, escolher o produto e fazer a primeira campanha.",
  },
  {
    q: "As aulas são ao vivo ou gravadas?",
    a: "As aulas dos programas são gravadas e ficam na Academia para veres ao teu ritmo. Há também lives com a equipa e convidados.",
  },
  {
    q: "Posso pedir reembolso?",
    a: "Sim, nas condições dos Termos do Contrato: tens 14 dias para pedir o reembolso se não tiveres consumido o conteúdo.",
  },
  {
    q: "Como falo com a equipa?",
    a: "Pela página de suporte ou pelo email geral@mmclub.pt.",
  },
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="perguntas" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <SectionHead eyebrow="Perguntas frequentes" title="Ainda tens" accent="dúvidas?" />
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
    <section className="px-5 pb-16 sm:px-6 sm:pb-24">
      <div style={NAVY} className="relative mx-auto max-w-7xl overflow-hidden rounded-[28px] bg-background px-6 py-14 text-center text-foreground sm:px-12 sm:py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,color-mix(in_oklab,var(--primary)_22%,transparent),transparent_70%)]"
        />
        <h2 className="relative mx-auto max-w-3xl font-display text-3xl leading-[1.04] tracking-tight sm:text-5xl">
          O teu próximo passo <Accent>começa com uma aplicação.</Accent>
        </h2>
        <p className="relative mx-auto mt-4 max-w-xl text-muted-foreground">
          Leva cerca de 2 minutos. A nossa equipa fala contigo no WhatsApp.
        </p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/aplicacao"
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
          >
            Enviar aplicação <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/auth"
            className="inline-flex items-center rounded-full border border-border px-6 py-3.5 text-sm font-medium transition-colors hover:border-primary"
          >
            Já sou aluno
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer style={NAVY} className="bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr_1fr]">
        <div>
          <MMLogo size={30} />
          <p className="mt-4 max-w-xs text-sm text-muted-foreground">O clube privado da Marca Milionária.</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Programas</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {PROGRAMS.map((p) => (
              <li key={p.id}>
                <a href="#programas" className="text-foreground/85 hover:text-foreground">
                  {p.name}
                </a>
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
