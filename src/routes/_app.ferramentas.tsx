import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, ImageIcon, Film, Wand2, Package, Palette, FlaskConical, Youtube, Link2 } from "lucide-react";
import { PageHero, SectionTitle, heroGhostBtn, heroPrimaryBtn } from "@/components/mm/page-hero";
import showcase1 from "@/assets/studio-showcase-1.jpg";
import showcase2 from "@/assets/studio-showcase-2.jpg";
import showcase3 from "@/assets/studio-showcase-3.jpg";
import showcase4 from "@/assets/studio-showcase-4.jpg";
import showcase5 from "@/assets/studio-showcase-5.jpg";
import showcase6 from "@/assets/studio-showcase-6.jpg";

export const Route = createFileRoute("/_app/ferramentas")({
  head: () => ({
    meta: [
      { title: "Ferramentas — MM Club" },
      {
        name: "description",
        content:
          "MM Studio e biblioteca de ferramentas premium para empreendedores digitais: geração de imagens e vídeos com IA, prompts, templates e recursos.",
      },
    ],
  }),
  component: FerramentasLayout,
});

const showcase = [
  { src: showcase1, tag: "Beleza · Skincare", label: "Le Sérum" },
  { src: showcase4, tag: "Perfumaria · Luxo", label: "Eau de Parfum" },
  { src: showcase2, tag: "Tech · Executivo", label: "Wireless Case" },
  { src: showcase3, tag: "Fitness · Lifestyle", label: "Hydro Bottle" },
  { src: showcase5, tag: "Áudio · Urbano", label: "Studio Headphones" },
  { src: showcase6, tag: "Café · Editorial", label: "Specialty Coffee" },
];

const mmTools = [
  {
    to: "/ferramentas/studio",
    icon: Wand2,
    kicker: "MM Studio",
    title: "Criativos com IA",
    desc: "Imagens e vídeos publicitários com modelos reais — qualidade de agência, sem prompts.",
    cta: "Abrir MM Studio",
    tag: "Premium",
    cover: showcase1,
  },
  {
    to: "/ferramentas/product-lab",
    icon: FlaskConical,
    kicker: "MM Product Lab",
    title: "Mineração de produtos",
    desc: "Encontra, organiza e valida produtos com Score MM e análise IA.",
    cta: "Começar a minerar",
    tag: "Grátis",
    cover: showcase4,
  },
  {
    to: "/ferramentas/thumbnails",
    icon: Youtube,
    kicker: "Thumbnail Builder",
    title: "Thumbnails que fazem clicar",
    desc: "Cola o link do YouTube e recebe duas thumbnails 16:9 prontas.",
    cta: "Criar thumbnail",
    tag: "Créditos",
    cover: showcase2,
  },
] as const;

const studioModules = [
  {
    to: "/ferramentas/studio/imagens",
    icon: ImageIcon,
    kicker: "MM Vision",
    title: "Fotografias publicitárias",
    desc: "4 variações por geração — modelos, lifestyle, still life, flat lay.",
  },
  {
    to: "/ferramentas/studio/videos",
    icon: Film,
    kicker: "MM Motion",
    title: "Vídeos cinematográficos",
    desc: "Anúncios verticais e horizontais prontos para Reels, TikTok e Meta Ads.",
  },
  {
    to: "/ferramentas/studio/logotipos",
    icon: Palette,
    kicker: "MM Identity",
    title: "Logotipos e identidade",
    desc: "Marcas completas a partir do teu Brand DNA.",
  },
  {
    to: "/ferramentas/studio/produtos",
    icon: Package,
    kicker: "Biblioteca",
    title: "Os teus produtos",
    desc: "Guarda fotos e fichas para reutilizar em cada geração.",
  },
] as const;

function FerramentasLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isChild = pathname.replace(/\/$/, "") !== "/ferramentas";

  if (isChild) return <Outlet />;

  return (
    <div className="space-y-14">
      <PageHero
        eyebrow="Ferramentas"
        icon={Wand2}
        title={<>Cria, testa e vende<br className="hidden md:block" /> com as ferramentas do clube.</>}
        description="Criativos com IA, mineração de produtos, thumbnails e todos os links das plataformas que usamos nas aulas."
        image={showcase1}
        actions={
          <>
            <Link to="/ferramentas/studio" className={heroPrimaryBtn}>
              <Wand2 className="h-4 w-4" /> Abrir MM Studio
            </Link>
            <Link to="/ferramentas/links" className={heroGhostBtn}>
              <Link2 className="h-4 w-4" /> Links úteis
            </Link>
          </>
        }
        stats={[
          { value: mmTools.length, label: "Ferramentas" },
          { value: studioModules.length, label: "Módulos do Studio" },
          { value: "4", label: "Imagens por geração" },
        ]}
      />

      {/* 1 — FERRAMENTAS DO CLUBE */}
      <section className="space-y-6">
        <SectionTitle index={1} eyebrow="Feitas por nós" title="Ferramentas do MM Club" />
        <div className="grid gap-4 md:grid-cols-3">
          {mmTools.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className="group relative isolate flex min-h-[340px] flex-col justify-end overflow-hidden rounded-[28px] text-white ring-1 ring-border transition hover:ring-primary/50"
            >
              <img
                loading="lazy"
                decoding="async"
                src={t.cover}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-[1.2s] group-hover:scale-[1.04]"
              />
              <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/60 to-black/10" />
              <span className="absolute left-5 top-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-black/40 text-primary ring-1 ring-white/15 backdrop-blur-md">
                <t.icon className="h-5 w-5" />
              </span>
              <span className="absolute right-5 top-5 rounded-full bg-primary/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-primary-foreground">
                {t.tag}
              </span>
              <div className="space-y-2 p-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">{t.kicker}</p>
                <h3 className="font-display text-[26px] leading-[1.05] tracking-tight">{t.title}</h3>
                <p className="text-sm text-white/75">{t.desc}</p>
                <span className="inline-flex items-center gap-1.5 pt-2 text-sm font-semibold text-primary">
                  {t.cta} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 2 — LINKS */}
      <section className="space-y-6">
        <SectionTitle index={2} eyebrow="A stack oficial" title="Links úteis" />
        <Link
          to="/ferramentas/links"
          className="hero-theme group relative flex flex-col gap-6 overflow-hidden rounded-[28px] bg-surface-1 p-7 ring-1 ring-border transition hover:ring-primary/40 md:flex-row md:items-center md:justify-between md:p-9"
        >
          <div aria-hidden className="mm-stage pointer-events-none absolute inset-0 opacity-60 transition group-hover:opacity-100" />
          <div className="relative max-w-xl">
            <h3 className="font-display text-3xl tracking-tight text-foreground">Todos os links num só lugar</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Shopify, Lovable, IA, criativos, tráfego, pagamentos e automação, com link direto, logotipo e
              ofertas de parceiro.
            </p>
          </div>
          <span className="relative inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition group-hover:opacity-90">
            Ver links <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>

      {/* 3 — ATALHOS DO STUDIO */}
      <section className="space-y-6">
        <SectionTitle index={3} eyebrow="MM Studio" title="Vai direto ao que precisas" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {studioModules.map((m) => (
            <Link
              key={m.to}
              to={m.to}
              className="group flex flex-col rounded-[24px] bg-surface-1 p-5 ring-1 ring-border transition hover:-translate-y-0.5 hover:ring-primary/40"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <m.icon className="h-5 w-5" />
              </span>
              <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{m.kicker}</p>
              <p className="mt-1 font-display text-lg leading-tight text-foreground">{m.title}</p>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{m.desc}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                Abrir <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* SHOWCASE */}
      <section className="space-y-5">
        <SectionTitle
          index={4}
          eyebrow="Gerado por MM Studio"
          title="O que consegues criar hoje"
          description="Campanhas com pessoas reais a usar o teu produto. Escolhe o estilo e recebe 4 variações prontas."
        />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {showcase.map((s, i) => (
            <figure
              key={i}
              className="group relative aspect-[4/5] overflow-hidden rounded-[24px] bg-surface-1 ring-1 ring-border"
            >
              <img
                loading="lazy"
                decoding="async"
                src={s.src}
                alt={s.label}
                className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
              />
              <figcaption className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-primary">{s.tag}</p>
                  <p className="mt-0.5 text-sm font-medium text-white">{s.label}</p>
                </div>
                <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/90 backdrop-blur">
                  IA
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* COMING SOON */}
      <section>
        <SectionTitle eyebrow="Roadmap" title="Em breve" className="mb-5" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            "Biblioteca de prompts",
            "Templates de landing page",
            "Calculadora de pricing",
            "Scripts de vendas",
            "Fornecedores LATAM",
            "Swipes de copy premium",
          ].map((t) => (
            <div key={t} className="rounded-[20px] border border-dashed border-border bg-surface-1/60 p-5">
              <p className="text-sm font-medium text-foreground">{t}</p>
              <p className="mt-1 text-xs text-muted-foreground">Disponível em breve</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

