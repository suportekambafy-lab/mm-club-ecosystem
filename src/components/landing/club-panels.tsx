import { useState } from "react";
import {
  ArrowUp,
  Bot,
  Clapperboard,
  GraduationCap,
  Heart,
  type LucideIcon,
  MessageCircle,
  MessagesSquare,
  Play,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { Accent, NAVY } from "./programs-landing";
import { Reveal } from "./reveal";
import aulaImg from "@/assets/landing/victor-secretaria.webp";
import liveImg from "@/assets/home-live.jpg";
import postVendas from "@/assets/landing/comunidade-post-vendas.webp";
import serum from "@/assets/home-criativo-1.webp";
import cafe from "@/assets/home-criativo-6.webp";
import auscultadores from "@/assets/home-criativo-5.webp";

/* Os cinco espaços do clube. No computador abrem-se como portas; no telemóvel deslizam. */

type Panel = {
  id: string;
  icon: LucideIcon;
  name: string;
  text: string;
  Scene: () => React.ReactNode;
};

const PANELS: Panel[] = [
  {
    id: "aulas",
    icon: GraduationCap,
    name: "Academia",
    text: "Aulas gravadas por módulos. O progresso fica guardado e recebes o certificado no fim.",
    Scene: LessonScene,
  },
  {
    id: "ia",
    icon: Bot,
    name: "MM Inteligence",
    text: "A IA do clube conhece as aulas e responde às tuas dúvidas a qualquer hora.",
    Scene: ChatScene,
  },
  {
    id: "studio",
    icon: Clapperboard,
    name: "MM Studio",
    text: "Fotos de produto, vídeos e anúncios criados com IA, sem saíres da plataforma.",
    Scene: StudioScene,
  },
  {
    id: "lives",
    icon: Radio,
    name: "Lives e MMCast",
    text: "Lives com a equipa e convidados, com gravação, e o podcast do clube.",
    Scene: LiveScene,
  },
  {
    id: "comunidade",
    icon: MessagesSquare,
    name: "Comunidade",
    text: "Mostras o que fizeste, pedes opinião e cresces com quem está no mesmo caminho.",
    Scene: CommunityScene,
  },
];

export function ClubPanels() {
  const [active, setActive] = useState(0);
  return (
    <section id="ecossistema" className="scroll-mt-16 bg-surface-1 py-16 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <Reveal className="grid gap-4 lg:grid-cols-[1.3fr_1fr] lg:items-end lg:gap-16">
          <h2 className="text-balance font-display text-[30px] leading-[1.06] tracking-tight sm:text-5xl lg:text-[56px]">
            As aulas são só <Accent>a primeira porta.</Accent>
          </h2>
          <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground sm:text-lg">
            Quando ficas preso, tens a quem perguntar. Em qualquer programa entras no clube inteiro.
          </p>
        </Reveal>

        {/* Computador: portas */}
        <div style={NAVY} className="mt-12 hidden h-[540px] gap-3 text-foreground lg:flex">
          {PANELS.map((p, i) => {
            const open = i === active;
            return (
              <article
                key={p.id}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "relative min-w-0 basis-0 overflow-hidden rounded-[28px] bg-[#072135] transition-[flex-grow] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none",
                  open ? "grow-[7]" : "grow",
                )}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={p.name}
                  onClick={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  className={cn(
                    "absolute inset-0 z-10 flex flex-col items-center gap-6 rounded-[28px] py-7 outline-none transition-opacity duration-300 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
                    open && "pointer-events-none opacity-0",
                  )}
                >
                  <p.icon className="h-6 w-6 text-primary" strokeWidth={1.5} />
                  <span className="font-display text-xl [writing-mode:vertical-rl] [transform:rotate(180deg)]">
                    {p.name}
                  </span>
                </button>
                <div
                  aria-hidden={!open}
                  className={cn(
                    "absolute inset-y-0 left-0 w-[590px] transition-opacity xl:w-[752px]",
                    open ? "opacity-100 delay-200 duration-500" : "opacity-0 duration-150",
                  )}
                >
                  <PanelBody p={p} />
                </div>
              </article>
            );
          })}
        </div>

        {/* Telemóvel e tablet: deslizar */}
        <div
          style={NAVY}
          className="-mx-5 mt-8 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 text-foreground [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:hidden [&::-webkit-scrollbar]:hidden"
        >
          {PANELS.map((p) => (
            <article
              key={p.id}
              className="relative h-[540px] w-[86%] shrink-0 snap-start overflow-hidden rounded-3xl bg-[#072135] sm:w-[62%]"
            >
              <PanelBody p={p} />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function PanelBody({ p }: { p: Panel }) {
  return (
    <div className="relative flex h-full flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <p.Scene />
      </div>
      <div className="relative flex flex-col gap-1.5 px-5 pb-6 pt-5 lg:flex-row lg:items-baseline lg:gap-8 lg:px-8 lg:pb-8">
        <h3 className="shrink-0 whitespace-nowrap font-display text-[22px] lg:text-[28px]">
          {p.name}
        </h3>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground lg:text-[15px]">
          {p.text}
        </p>
      </div>
    </div>
  );
}

/* ---------- Cenas ---------- */

function LessonScene() {
  const lessons = [
    "O que é mineração de produto",
    "A psicologia do consumidor",
    "Como identificar um produto vencedor",
    "Como minerar no TikTok",
  ];
  return (
    <div className="absolute inset-0">
      <img
        src={aulaImg}
        alt="Aula gravada com Victor Muabi"
        loading="lazy"
        className="h-full w-full object-cover object-[50%_0%] max-lg:h-[62%] lg:w-[68%] lg:object-[50%_20%]"
      />
      <div className="absolute inset-0 max-lg:bg-[linear-gradient(0deg,#072135_44%,transparent_68%)] lg:bg-[linear-gradient(90deg,transparent_30%,#072135_56%)]" />
      <span
        aria-hidden
        className="absolute left-5 top-5 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground lg:bottom-5 lg:left-8 lg:top-auto lg:h-14 lg:w-14"
      >
        <Play className="ml-0.5 h-5 w-5 fill-current" />
      </span>
      <div className="absolute inset-x-5 bottom-0 lg:left-auto lg:right-6 lg:top-1/2 lg:w-[250px] xl:right-8 xl:w-[290px] lg:-translate-y-1/2 lg:bottom-auto">
        <p className="text-sm font-semibold">Mineração de elite</p>
        <ol className="mt-2 divide-y divide-white/10 text-[13.5px]">
          {lessons.map((l, i) => (
            <li
              key={l}
              className={cn(
                "flex gap-3 py-2.5",
                i === 2 ? "font-semibold text-foreground" : "text-muted-foreground",
                i === 3 && "max-lg:hidden",
              )}
            >
              <span className="tabular-nums text-primary">{i + 1}</span> {l}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ChatScene() {
  return (
    <div className="absolute inset-0 bg-[radial-gradient(70%_80%_at_80%_0%,color-mix(in_oklab,#B9915B_30%,transparent),transparent_70%)] px-5 pt-7 lg:px-8 lg:pt-10">
      <div className="mx-auto flex h-full max-w-[600px] flex-col gap-3.5 text-[13px] leading-relaxed lg:gap-5 lg:text-[15px]">
        <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-primary px-4 py-3 text-primary-foreground">
          Como sei se o meu produto dá para vender com anúncios?
        </p>
        <div className="flex gap-3">
          <img src={mmIconGold} alt="" className="mt-1 h-7 w-7 shrink-0 lg:h-8 lg:w-8" />
          <div className="rounded-2xl rounded-tl-md bg-white/[0.07] px-4 py-3">
            <p>Vê três coisas antes de avançar:</p>
            <ol className="mt-2 space-y-1.5 text-foreground/90">
              <li>1. Resolve um problema que se percebe em segundos.</li>
              <li>2. Consegues mostrá-lo bem em vídeo.</li>
              <li>3. A margem chega para pagar o anúncio.</li>
            </ol>
            <p className="mt-3 hidden items-center gap-2 rounded-full bg-white/10 sm:inline-flex px-3 py-1.5 text-[12px] lg:text-[13px]">
              <Play className="h-3 w-3 fill-current text-primary" /> Como identificar um produto
              vencedor
            </p>
          </div>
        </div>
        <div className="mt-auto flex items-center justify-between rounded-full bg-white/[0.07] py-2 pl-5 pr-2 text-muted-foreground max-lg:hidden">
          Escreve a tua dúvida
          <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground">
            <ArrowUp className="h-4 w-4" />
          </span>
        </div>
      </div>
    </div>
  );
}

function StudioScene() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(70%_80%_at_50%_0%,color-mix(in_oklab,#B9915B_32%,transparent),transparent_75%)]" />
      <div className="absolute inset-x-5 top-6 grid grid-cols-[1.3fr_1fr] gap-3 lg:inset-x-8 lg:top-8 lg:grid-cols-3 lg:gap-4">
        <img
          src={serum}
          alt="Anúncio de sérum criado com IA"
          loading="lazy"
          className="h-[270px] w-full rounded-2xl object-cover lg:aspect-[3/4] lg:h-auto"
        />
        <img
          src={cafe}
          alt="Foto de produto de café criada com IA"
          loading="lazy"
          className="mt-8 h-[270px] w-full rounded-2xl object-cover lg:mt-10 lg:aspect-[3/4] lg:h-auto"
        />
        <img
          src={auscultadores}
          alt="Anúncio de auscultadores criado com IA"
          loading="lazy"
          className="hidden aspect-[3/4] w-full rounded-2xl object-cover lg:block"
        />
      </div>
      <p className="absolute bottom-3 left-5 rounded-full bg-[#03111c]/90 px-4 py-2 text-[12.5px] lg:bottom-4 lg:left-8 lg:text-sm">
        Imagens de exemplo, feitas com IA
      </p>
    </div>
  );
}

function LiveScene() {
  return (
    <div className="absolute inset-0">
      <img
        src={liveImg}
        alt="Victor Muabi numa live do clube"
        loading="lazy"
        className="h-full w-full object-cover object-[72%_20%] lg:object-[50%_15%]"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#072135] via-transparent to-transparent" />
      <span className="absolute left-5 top-5 inline-flex items-center gap-2 rounded-full bg-[#b3261e] px-3 py-1.5 text-xs font-semibold text-white lg:left-8 lg:top-8">
        <span className="h-1.5 w-1.5 rounded-full bg-white motion-safe:animate-pulse" /> Ao vivo
      </span>
      <div className="absolute bottom-3 left-5 max-w-[260px] lg:bottom-6 lg:left-8 lg:max-w-sm">
        <p className="font-display text-xl leading-tight lg:text-4xl">Caso de estudo</p>
        <p className="mt-1.5 text-[13.5px] text-foreground/85 lg:text-base">
          Abrimos uma loja e analisamos em direto.
        </p>
      </div>
    </div>
  );
}

/** Publicação real da comunidade (17/11/2026), com o texto tal como foi escrito. */
function CommunityScene() {
  return (
    <div className="absolute inset-0 bg-[radial-gradient(70%_80%_at_10%_0%,color-mix(in_oklab,#B9915B_28%,transparent),transparent_70%)] px-5 pt-6 lg:px-8 lg:pt-10">
      <article className="mx-auto max-w-[620px] rounded-2xl bg-white p-4 text-[#0c2438] lg:grid lg:grid-cols-[1fr_1.1fr] lg:gap-6 lg:p-6">
        <div>
          <header className="flex items-center gap-3">
            <span
              aria-hidden
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#072135] text-sm font-semibold text-white"
            >
              M
            </span>
            <div>
              <p className="text-[15px] font-bold leading-tight">Mads</p>
              <p className="mt-0.5 text-xs text-[#5b6b78]">17 de novembro de 2026</p>
            </div>
          </header>
          <p className="mt-3 whitespace-pre-line text-[13.5px] leading-snug max-lg:line-clamp-6 lg:text-[14.5px] lg:leading-relaxed">
            {POST}
          </p>
        </div>
        <div className="max-lg:mt-3">
          <img
            src={postVendas}
            alt="Painel da loja do Mads: 358,78 € em vendas, 11 encomendas e 5,6% de taxa de conversão entre 10 e 16 de novembro"
            loading="lazy"
            className="w-full rounded-xl object-cover object-top max-lg:h-[120px]"
          />
          <div className="mt-3 flex items-center gap-5 text-sm font-semibold text-[#5b6b78]">
            <span className="flex items-center gap-1.5">
              <Heart aria-hidden className="h-[18px] w-[18px] fill-[#B9915B] text-[#B9915B]" />9
              <span className="sr-only">reações</span>
            </span>
            <span className="flex items-center gap-1.5">
              <MessageCircle aria-hidden className="h-[18px] w-[18px]" />2
              <span className="sr-only">comentários</span>
            </span>
          </div>
        </div>
        <p className="mt-5 hidden rounded-xl bg-[#f6f3ee] px-4 py-3 text-[13.5px] leading-relaxed xl:col-span-2 xl:block">
          <span className="font-bold">MM Suporte</span> Parabéns pelos resultados, Mads! Uma loja
          bem estruturada e profissional faz toda a diferença na conversão. Continua com esse ritmo!
          🔥
        </p>
      </article>
    </div>
  );
}

const POST = `11 vendas nos últimos 6 dias⬆️⬆️⬆️
Taxa de conversão de 5,6% 💪👌
O primeiro passo é mesmo ter a loja bem feita , quando temos a loja bem feita fica tudo muito mas fácil … Mas a loja precisa estar bem feita mesmo 👨🏽‍💻🔥🔥🔥`;
