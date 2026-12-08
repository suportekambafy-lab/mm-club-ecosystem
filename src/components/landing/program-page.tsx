import { Link } from "@tanstack/react-router";
import { useNavyChrome } from "./mobile-tab-bar";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { MobileTabBar } from "./mobile-tab-bar";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  Bot,
  CirclePlay,
  Clapperboard,
  Layers,
  MessagesSquare,
  Minus,
  MonitorPlay,
  Plus,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Accent,
  Footer,
  LIGHT,
  MENTORS,
  NAVY,
  Nav,
  PROGRAMS,
  type ProgramId,
} from "@/components/landing/programs-landing";
import mmIcon from "@/assets/mm-icon.png.asset.json";
import depoVendas from "@/assets/depoimento-vendas.jpg.asset.json";
import depoShopify from "@/assets/depoimento-shopify.jpg.asset.json";
import nightDesk from "@/assets/dashboard-hero.jpg";

/* ------------------------------------------------------------------ */
/* Conteúdo de cada programa: módulos e aulas reais dos cursos         */
/* (catálogo do mmclub.pt, lido a 08/12/2026).                         */
/* ------------------------------------------------------------------ */

type Module = { title: string; lessons: string[] };
type Course = { title: string; mentor?: string; modules: Module[] };

type Detail = {
  headline: string;
  accent: string;
  intro: string;
  forWho: string[];
  outcomes: string[];
  courses: Course[];
  mentors: string[];
  showResults: boolean;
};

const DETAILS: Record<ProgramId, Detail> = {
  ecommerce: {
    headline: "Cria a tua marca e a tua loja online",
    accent: "e vende com tráfego pago.",
    intro:
      "Do produto à primeira campanha: aprendes a encontrar produtos vencedores, montar uma loja que converte, criar criativos e pôr os anúncios a correr.",
    forWho: [
      "Queres começar a vender online com a tua própria marca.",
      "Já tens uma loja mas ainda não vendes de forma consistente.",
      "Queres aprender a escolher produtos e a fazer anúncios que vendem.",
    ],
    outcomes: [
      "Encontrar produtos vencedores na biblioteca de anúncios, no TikTok e com ferramentas de dropshipping.",
      "Montar a loja com Shopify + Lovable, com checkout e domínio configurados.",
      "Criar criativos de alta conversão, incluindo com IA e UGC.",
      "Configurar o pixel e lançar a tua primeira campanha.",
    ],
    courses: [
      {
        title: "Marca Milionária Legacy",
        mentor: "Victor Muabi",
        modules: [
          { title: "Boas-vindas", lessons: ["Seja bem-vindo", "Mapa do Marca Milionária", "Porque criámos o Legacy"] },
          {
            title: "Mineração de elite",
            lessons: [
              "O que é mineração de produto",
              "A psicologia do consumidor",
              "Como identificar um produto vencedor",
              "Modelos de loja e como escolher o melhor",
              "Como minerar na biblioteca de anúncios",
              "Como minerar no TikTok",
              "Como minerar com ferramentas de dropshipping",
            ],
          },
          {
            title: "Configuração de loja (Shopify + Lovable)",
            lessons: [
              "Nova geração de lojas",
              "Estrutura de loja",
              "Integração do Lovable + Shopify",
              "Produtos e checkout",
              "Configuração do domínio",
              "Otimização da loja para conversão",
            ],
          },
          {
            title: "Criativos de alta conversão",
            lessons: [
              "Psicologia dos criativos",
              "Como minerar criativos vencedores",
              "Como criar criativos com IA",
              "UGC e criadores de conteúdo",
              "Editar vídeo no CapCut (bónus)",
            ],
          },
          {
            title: "Tráfego pago",
            lessons: ["Configuração da estrutura de anúncios", "Configuração de pixel", "Criar a primeira campanha"],
          },
        ],
      },
    ],
    mentors: ["Victor"],
    showResults: true,
  },
  cod: {
    headline: "Vende com pagamento na entrega",
    accent: "sem complicar.",
    intro:
      "Aprendes como funciona o Cash on Delivery, que plataformas e fornecedores usar, como montar a loja e como fazer a primeira campanha.",
    forWho: [
      "Queres vender em mercados onde o cliente prefere pagar na entrega.",
      "Queres trabalhar com fornecedores de COD e financiamento.",
      "Queres uma loja pronta a receber encomendas e a vender com anúncios.",
    ],
    outcomes: [
      "Perceber o que é o COD e como receber o financiamento.",
      "Escolher plataformas e fornecedores de COD e reconhecer um produto vencedor.",
      "Criar e editar a loja Shopify, com domínio e pagamentos configurados.",
      "Criar a página, o Business Manager e o pixel e lançar a primeira campanha.",
    ],
    courses: [
      {
        title: "Marca Milionária",
        mentor: "Victor Muabi",
        modules: [
          { title: "Boas-vindas", lessons: ["Seja bem-vindo, Milionário", "Mentalidade Day One", "A sua jornada"] },
          {
            title: "Cash on Delivery",
            lessons: [
              "Conceitos básicos de marketing digital",
              "O que é COD e como receber o financiamento",
              "Plataformas de COD",
              "Dropi + características de produto vencedor",
              "Como configurar a Dropea e resgatar os 300 €",
              "Tipos de loja",
            ],
          },
          {
            title: "Configurar a tua loja",
            lessons: [
              "Criar conta na Shopify",
              "Ligar fornecedores de COD",
              "Estudo de mercado e nichos lucrativos",
              "Organizar coleções",
              "Editar a loja (parte 1 e 2)",
              "Aplicações essenciais",
              "Comprar e ligar o domínio",
              "Configurar o Shopify Payments",
            ],
          },
          {
            title: "Tráfego pago",
            lessons: [
              "Introdução ao tráfego pago",
              "Criação de página",
              "Ligar o Instagram à página",
              "Criar um Business Manager (BM)",
              "Configurar o pixel",
              "Lançar a primeira campanha",
            ],
          },
          {
            title: "Bónus",
            lessons: ["Tráfego pago com Brenda Percontine", "Mineração global de produtos com Dieisy"],
          },
        ],
      },
    ],
    mentors: ["Victor", "Brenda"],
    showResults: true,
  },
  infoprodutos: {
    headline: "Transforma o teu conhecimento",
    accent: "num negócio digital.",
    intro:
      "Três cursos para vender no digital: começar como afiliado, fazer lançamentos e usar as redes sociais para construir audiência.",
    forWho: [
      "Queres começar no digital como afiliado, sem produto próprio.",
      "Tens conhecimento e queres lançá-lo como produto digital.",
      "Queres usar o Instagram e as redes sociais para vender.",
    ],
    outcomes: [
      "Dar os primeiros passos no mercado de afiliados.",
      "Planear e fazer um lançamento.",
      "Usar as redes sociais a favor do teu negócio.",
    ],
    courses: [
      {
        title: "Start como Afiliado",
        mentor: "Pablo Mendes",
        modules: [{ title: "Aprende a começar no mercado de afiliados", lessons: ["6 aulas"] }],
      },
      {
        title: "Lançamentos 4 em 1",
        mentor: "Leandro Santana",
        modules: [{ title: "Aprende a fazer um lançamento que gere 4 dígitos num só dia", lessons: ["7 aulas"] }],
      },
      {
        title: "Nova Era do Social Media",
        mentor: "Gaby Antony",
        modules: [{ title: "Social media para negócios", lessons: ["9 aulas"] }],
      },
    ],
    mentors: ["Pablo", "Leandro", "Gaby"],
    showResults: false,
  },
  ia: {
    headline: "Usa a inteligência artificial",
    accent: "no teu negócio.",
    intro:
      "Automatiza tarefas, cria conteúdo e tira dúvidas com IA. No MM Club tens as ferramentas de IA do clube dentro da plataforma.",
    forWho: [
      "Queres ganhar tempo com IA no dia a dia do negócio.",
      "Queres criar fotos, vídeos e anúncios com IA.",
      "Queres respostas rápidas para as tuas dúvidas de negócio.",
    ],
    outcomes: [
      "Criar fotos de produto, vídeos e criativos com o MM Studio.",
      "Tirar dúvidas a qualquer hora com o MM Inteligence.",
      "Aplicar automações e IA às tarefas do teu negócio.",
    ],
    courses: [],
    mentors: [],
    showResults: false,
  },
};

const BENEFITS = [
  { icon: MessagesSquare, title: "Comunidade", text: "Partilha resultados e tira dúvidas com outros alunos." },
  { icon: Radio, title: "Lives", text: "Lives com a equipa e convidados, com gravação na plataforma." },
  { icon: Bot, title: "MM Inteligence", text: "A IA do clube conhece as aulas e responde às tuas dúvidas." },
  { icon: Clapperboard, title: "MM Studio", text: "Fotos, vídeos e criativos para anúncios, criados com IA." },
  { icon: Award, title: "Certificado", text: "Recebes o certificado quando concluis as aulas." },
];

/* ------------------------------------------------------------------ */

export function ProgramPage({ id }: { id: ProgramId }) {
  useNavyChrome();
  const program = PROGRAMS.find((p) => p.id === id)!;
  const d = DETAILS[id];
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [id]);

  const mentors = MENTORS.filter((m) => d.mentors.includes(m.first));
  const moduleCount = d.courses.reduce((n, c) => n + c.modules.length, 0);
  // Totais reais do catálogo (08/12/2026).
  const lessonCount = { ecommerce: 24, cod: 26, infoprodutos: 22, ia: 0 }[id];

  const facts: { icon: typeof Layers; label: string; value: string }[] = [
    { icon: MonitorPlay, label: "Formato", value: "Online, ao teu ritmo" },
    ...(d.courses.length
      ? [
          {
            icon: Layers,
            label: id === "infoprodutos" ? "Cursos" : "Módulos",
            value: id === "infoprodutos" ? `${d.courses.length} cursos` : `${moduleCount} módulos`,
          },
          { icon: CirclePlay, label: "Aulas", value: `${lessonCount} aulas gravadas` },
        ]
      : []),
    { icon: Award, label: "Certificado", value: "No fim do programa" },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground" style={LIGHT}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap" />
      <Nav scrolled={scrolled} />

      {/* HERO */}
      <section style={NAVY} className="relative isolate overflow-hidden bg-background pb-10 pt-24 text-foreground sm:pt-36">
        <div className="mx-auto grid max-w-7xl items-end gap-10 px-5 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="pb-4 lg:pb-16">
            <span className="inline-flex rounded-full border border-foreground/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]">
              Programa online
            </span>
            <div className="mt-6 flex items-center gap-3">
              <img src={mmIconGold} alt="" width={44} height={44} className="h-10 w-10 shrink-0 sm:h-11 sm:w-11" />
              <h1 className="font-display text-[22px] leading-tight tracking-tight sm:text-5xl">
                <span className="whitespace-nowrap font-bold">MM Club</span>{" "}
                <span className="whitespace-nowrap font-normal uppercase">{program.short}</span>
              </h1>
            </div>
            <p className="mt-5 max-w-xl font-display text-[22px] leading-snug sm:mt-6 sm:text-[32px]">
              {d.headline} <Accent>{d.accent}</Accent>
            </p>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">{d.intro}</p>
            <Link
              to="/aplicacao"
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
            >
              Quero entrar neste programa <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="relative hidden items-end justify-center gap-0 sm:flex lg:justify-end">
            {mentors.length > 0 ? (
              mentors.map((m, i) => (
                <img
                  key={m.first}
                  src={m.photo}
                  alt={`${m.first} ${m.last}`}
                  className={cn(
                    "aspect-[600/690] object-cover object-top [mask-image:linear-gradient(to_bottom,black_70%,transparent)]",
                    mentors.length === 1 ? "w-72 rounded-t-3xl sm:w-96" : "w-[34%] max-w-56 rounded-t-2xl",
                    i > 0 && "-ml-6",
                  )}
                />
              ))
            ) : (
              <img
                src={nightDesk}
                alt=""
                className="aspect-[4/3] w-full max-w-lg rounded-3xl object-cover opacity-90 [mask-image:linear-gradient(to_bottom,black_70%,transparent)]"
              />
            )}
          </div>
        </div>

        {/* Faixa de factos */}
        <div className="mx-auto mt-2 max-w-7xl px-5 sm:px-6">
          <dl className="grid grid-cols-2 gap-6 border-t border-primary/50 pt-8 sm:grid-cols-4">
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-start gap-3">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-semibold">{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* PARA QUEM É + O QUE VAIS APRENDER */}
      <section className="py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-6">
          <h2 className="mx-auto max-w-3xl text-center font-display text-3xl leading-[1.08] tracking-tight sm:text-5xl">
            Um método passo a passo, <Accent>do zero ao resultado.</Accent>
          </h2>
          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface-1 p-6 sm:p-8">
              <p className="font-display text-2xl">Para quem é</p>
              <ul className="mt-5 space-y-4">
                {d.forWho.map((t) => (
                  <li key={t} className="flex gap-3 text-[15px] leading-relaxed text-foreground/85">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-border bg-surface-1 p-6 sm:p-8">
              <p className="font-display text-2xl">O que vais aprender</p>
              <ul className="mt-5 space-y-4">
                {d.outcomes.map((t) => (
                  <li key={t} className="flex gap-3 text-[15px] leading-relaxed text-foreground/85">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* CONTEÚDO DO PROGRAMA */}
      {d.courses.length > 0 && <Curriculum courses={d.courses} grouped={id === "infoprodutos"} />}

      {/* BENEFÍCIOS */}
      <section className="py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-6">
          <h2 className="font-display text-3xl leading-[1.08] tracking-tight sm:text-5xl">
            Além das aulas, <Accent>tens o clube todo.</Accent>
          </h2>
          <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-7 sm:mt-10 sm:gap-x-8 sm:gap-y-8 lg:grid-cols-5">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon className="h-6 w-6 text-primary" />
                <p className="mt-3 font-display text-base sm:text-lg">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MENTORES */}
      {mentors.length > 0 && (
        <section style={NAVY} className="bg-background py-16 text-foreground sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-6">
            <h2 className="text-center font-display text-3xl leading-[1.08] tracking-tight sm:text-5xl">
              Quem te vai acompanhar{" "}
              <Accent>nesta jornada.</Accent>
            </h2>
            <div className="mx-auto mt-10 flex max-w-5xl flex-wrap justify-center gap-4">
              {mentors.map((m) => (
                <article key={m.first} className="relative w-full overflow-hidden rounded-2xl bg-surface-1 sm:w-[calc((100%-2rem)/3)] sm:min-w-[260px]">
                  <img src={m.photo} alt={`${m.first} ${m.last}`} className="aspect-[600/690] w-full object-cover object-top" />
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
          </div>
        </section>
      )}

      {/* RESULTADOS */}
      {d.showResults && (
        <section className="bg-surface-1 py-14 sm:py-24">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 sm:px-6 lg:grid-cols-2 lg:gap-16">
            <div>
              <h2 className="font-display text-3xl leading-[1.08] tracking-tight sm:text-5xl">
                Resultados <Accent>de alunos.</Accent>
              </h2>
              <p className="mt-4 text-muted-foreground">
                Capturas partilhadas por alunos do MM Club na comunidade. Os resultados dependem do trabalho de cada um.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <img src={depoVendas.url} alt="Resultado de vendas de um aluno MM Club" loading="lazy" className="aspect-[4/5] w-full rounded-2xl object-cover ring-1 ring-border" />
              <img src={depoShopify.url} alt="Painel Shopify de um aluno MM Club" loading="lazy" className="aspect-[4/5] w-full translate-y-6 rounded-2xl object-cover ring-1 ring-border" />
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="px-5 py-16 sm:px-6 sm:py-24">
        <div style={NAVY} className="relative mx-auto max-w-7xl overflow-hidden rounded-[28px] bg-background px-6 py-14 text-center text-foreground sm:px-12 sm:py-20">
          <h2 className="mx-auto max-w-3xl font-display text-3xl leading-[1.06] tracking-tight sm:text-5xl">
            Pronto para entrar no <Accent>MM Club {program.short}?</Accent>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
            Envia a aplicação. Leva cerca de 2 minutos e a nossa equipa fala contigo no WhatsApp.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              to="/aplicacao"
              className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
            >
              Enviar aplicação <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/programas"
              hash="programas"
              className="inline-flex items-center rounded-full border border-border px-6 py-3.5 text-sm font-medium transition-colors hover:border-primary"
            >
              Ver outros programas
            </Link>
          </div>
        </div>
      </section>

      <Footer />
      <MobileTabBar />
    </div>
  );
}

function Curriculum({ courses, grouped }: { courses: Course[]; grouped: boolean }) {
  const [open, setOpen] = useState<string | null>(`${courses[0]?.title}-0`);
  return (
    <section className="bg-surface-1 py-14 sm:py-24">
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <h2 className="text-center font-display text-3xl leading-[1.08] tracking-tight sm:text-5xl">
          O que tens <Accent>dentro do programa.</Accent>
        </h2>
        <div className="mt-10 space-y-8">
          {courses.map((c) => (
            <div key={c.title}>
              {(grouped || courses.length > 1) && (
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-display text-xl">{c.title}</p>
                  {c.mentor && <p className="text-sm text-muted-foreground">com {c.mentor}</p>}
                </div>
              )}
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background">
                {c.modules.map((m, i) => {
                  const key = `${c.title}-${i}`;
                  const isOpen = open === key;
                  const single = m.lessons.length === 1 && /aulas$/.test(m.lessons[0]!);
                  return (
                    <div key={key}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : key)}
                        className="flex w-full items-center gap-4 px-5 py-4 text-left sm:px-6"
                      >
                        <span className="font-display text-sm text-primary">{String(i + 1).padStart(2, "0")}</span>
                        <span className="flex-1 text-base font-semibold">{m.title}</span>
                        <span className="hidden text-xs text-muted-foreground sm:inline">
                          {single ? m.lessons[0] : `${m.lessons.length} aulas`}
                        </span>
                        {!single &&
                          (isOpen ? (
                            <Minus className="h-4 w-4 shrink-0 text-primary" />
                          ) : (
                            <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                          ))}
                      </button>
                      {isOpen && !single && (
                        <ol className="space-y-2 px-5 pb-5 pl-14 sm:px-6 sm:pl-[3.75rem]">
                          {m.lessons.map((l) => (
                            <li key={l} className="flex items-center gap-2.5 text-sm text-foreground/80">
                              <CirclePlay className="h-4 w-4 shrink-0 text-primary/80" />
                              {l}
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
