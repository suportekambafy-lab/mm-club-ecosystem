import { useEffect, useRef, useState } from "react";
import { Check, Menu, Play, Search, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { Accent, NAVY } from "./programs-landing";
import { Reveal } from "./reveal";
import serum from "@/assets/studio-showcase-1.jpg";
import cafe from "@/assets/home-criativo-6.webp";
import auscultadores from "@/assets/home-criativo-5.webp";
import relogio from "@/assets/home-criativo-2.webp";

/* ------------------------------------------------------------------ */
/* Uma loja a ser construída à medida que se desce a página.           */
/* Os quatro passos são módulos reais do MM Club E-commerce.           */
/* A marca e os valores do telemóvel são de exemplo.                   */
/* ------------------------------------------------------------------ */

const STEPS = [
  {
    title: "Encontras o produto",
    text: "Aprendes a procurar na biblioteca de anúncios, no TikTok e com ferramentas de dropshipping, e a perceber o que tem procura antes de gastares dinheiro.",
    module: "Mineração de elite",
    lessons: 7,
    Screen: ProductScreen,
  },
  {
    title: "Montas a loja",
    text: "Shopify e Lovable a trabalhar em conjunto: estrutura, produtos, checkout e domínio. Ficas com uma loja tua, pronta a receber encomendas.",
    module: "Configuração de loja",
    lessons: 6,
    Screen: StoreScreen,
  },
  {
    title: "Crias os anúncios",
    text: "Da ideia ao vídeo: psicologia dos criativos, UGC e imagens feitas com IA no MM Studio, dentro da própria plataforma.",
    module: "Criativos de alta conversão",
    lessons: 5,
    Screen: AdScreen,
  },
  {
    title: "Pões a campanha no ar",
    text: "Configuras a estrutura de anúncios e o pixel e crias a tua primeira campanha, com o ecrã aberto e um passo de cada vez.",
    module: "Tráfego pago",
    lessons: 3,
    Screen: CampaignScreen,
  },
];

export function StoreJourney() {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <section id="percurso" className="scroll-mt-16 pb-4 pt-16 sm:pt-28 lg:pb-10">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <Reveal className="max-w-3xl">
          <h2 className="text-balance font-display text-[30px] leading-[1.06] tracking-tight sm:text-5xl lg:text-[56px]">
            Da folha em branco <Accent>à loja no ar.</Accent>
          </h2>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-lg">
            É assim que se avança no MM Club E-commerce. Cada passo é um módulo com aulas gravadas,
            pela ordem certa.
          </p>
        </Reveal>

        <div className="mt-10 lg:mt-4 lg:grid lg:grid-cols-[1fr_1.05fr] lg:gap-20">
          <ol>
            {STEPS.map((s, i) => (
              <li
                key={s.title}
                data-i={i}
                ref={(el) => {
                  items.current[i] = el;
                }}
                className="border-t border-border py-8 first:border-t-0 lg:flex lg:min-h-[72vh] lg:flex-col lg:justify-center lg:border-t-0 lg:py-0"
              >
                <div
                  className={cn("transition-opacity duration-500", active !== i && "lg:opacity-30")}
                >
                  <div className="flex items-baseline gap-4">
                    <Accent>
                      <span className="text-[40px] leading-none sm:text-6xl">{i + 1}</span>
                    </Accent>
                    <h3 className="font-display text-2xl leading-tight tracking-tight sm:text-4xl">
                      {s.title}
                    </h3>
                  </div>
                  <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted-foreground sm:text-[17px]">
                    {s.text}
                  </p>
                  <p className="mt-4 text-sm font-semibold">
                    {s.module}
                    <span className="font-normal text-muted-foreground"> · {s.lessons} aulas</span>
                  </p>
                </div>
                {/* Telemóvel e tablet: cada passo mostra o seu ecrã */}
                <div
                  style={NAVY}
                  className="relative mt-6 h-[500px] overflow-hidden rounded-3xl bg-[#072135] pt-5 lg:hidden"
                >
                  <Glow />
                  <Phone className="mx-auto origin-top scale-[0.82]">
                    <s.Screen />
                  </Phone>
                </div>
              </li>
            ))}
          </ol>

          {/* Computador: um só telemóvel que vai mudando */}
          <div className="hidden lg:block">
            <div className="sticky top-24 flex h-[calc(100vh-8rem)] max-h-[760px] min-h-[560px] items-center">
              <div
                style={NAVY}
                aria-hidden
                className="relative h-full w-full overflow-hidden rounded-[32px] bg-[#072135]"
              >
                <Glow />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Phone>
                    {STEPS.map((s, i) => (
                      <div
                        key={s.title}
                        className={cn(
                          "absolute inset-0 transition-[opacity,transform] duration-700 ease-out motion-reduce:transition-none",
                          active === i
                            ? "opacity-100"
                            : i < active
                              ? "-translate-y-8 opacity-0"
                              : "translate-y-8 opacity-0",
                        )}
                      >
                        <s.Screen />
                      </div>
                    ))}
                  </Phone>
                </div>
                <div className="absolute left-7 top-1/2 flex -translate-y-1/2 flex-col gap-2">
                  {STEPS.map((s, i) => (
                    <span
                      key={s.title}
                      className={cn(
                        "w-1 rounded-full transition-all duration-500",
                        active === i ? "h-12 bg-primary" : "h-5 bg-white/20",
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        <p className="mt-4 text-xs text-muted-foreground lg:text-right">
          Marca, preços e valores de exemplo.
        </p>
      </div>
    </section>
  );
}

function Glow() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_58%,color-mix(in_oklab,#B9915B_38%,transparent),transparent_75%)]"
    />
  );
}

export function Phone({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative h-[560px] w-[274px] rounded-[44px] bg-[#03111c] p-2.5 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)] ring-1 ring-white/15",
        className,
      )}
    >
      <div className="relative h-full w-full overflow-hidden rounded-[35px] bg-white text-[#0c2438]">
        {children}
      </div>
      <span
        aria-hidden
        className="absolute left-1/2 top-[18px] h-[18px] w-20 -translate-x-1/2 rounded-full bg-[#03111c]"
      />
    </div>
  );
}

/* ---------- Ecrãs ---------- */

function ProductScreen() {
  return (
    <div className="h-full bg-[#f6f3ee] px-4 pt-11">
      <p className="font-display text-[17px]">Procurar produto</p>
      <div className="mt-3 flex items-center gap-2 rounded-full bg-white px-3 py-2 text-[11.5px] text-[#5b6b78]">
        <Search className="h-3.5 w-3.5" /> sérum para o rosto
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {[serum, cafe, auscultadores, relogio].map((src, i) => (
          <div
            key={src}
            className={cn(
              "relative overflow-hidden rounded-xl",
              i === 0 ? "ring-[3px] ring-[#B9915B]" : "opacity-45",
            )}
          >
            <img
              src={src}
              alt=""
              loading="lazy"
              className="h-[106px] w-full object-cover object-[50%_35%]"
            />
            {i === 0 && (
              <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-[#B9915B] text-[#0c2438]">
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              </span>
            )}
          </div>
        ))}
      </div>
      <ul className="mt-4 space-y-2.5 rounded-2xl bg-white p-3.5 text-[12px] font-medium">
        {["Resolve um problema claro", "Mostra-se bem em vídeo", "Tem margem para anunciar"].map(
          (t) => (
            <li key={t} className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 shrink-0 text-[#8b6633]" strokeWidth={3} /> {t}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

export function StoreScreen() {
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between px-4 pb-3 pt-11">
        <Menu className="h-4 w-4" strokeWidth={1.6} />
        <span className="text-[15px] tracking-[0.22em]" style={{ fontFamily: "Georgia, serif" }}>
          LUXÉCLAT
        </span>
        <ShoppingBag className="h-4 w-4" strokeWidth={1.6} />
      </div>
      <img
        src={serum}
        alt=""
        loading="lazy"
        className="h-[268px] w-full object-cover object-[50%_40%]"
      />
      <div className="px-4 pt-4">
        <div className="flex items-baseline justify-between">
          <p className="text-[19px]" style={{ fontFamily: "Georgia, serif" }}>
            Le Sérum
          </p>
          <p className="text-[15px] font-semibold">39,90 €</p>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-snug text-[#5b6b78]">
          Sérum iluminador de uso diário. Entrega em Portugal.
        </p>
        <div className="mt-4 rounded-full bg-[#0c2438] py-3 text-center text-[13px] font-semibold text-white">
          Comprar agora
        </div>
        <p className="mt-2.5 text-center text-[10.5px] text-[#5b6b78]">
          Cartão · MB Way · Multibanco
        </p>
      </div>
    </div>
  );
}

export function AdScreen({
  image = serum,
  brand = "luxeclat",
  line = "A tua pele, antes da maquilhagem.",
}: {
  image?: string;
  brand?: string;
  line?: string;
}) {
  return (
    <div className="relative h-full">
      <img
        src={image}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover object-[42%_50%]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent via-45% to-black/80" />
      <div className="absolute left-4 top-11 flex items-center gap-2 text-white">
        <span
          className="grid h-7 w-7 place-items-center rounded-full bg-white text-[11px] text-[#0c2438]"
          style={{ fontFamily: "Georgia, serif" }}
        >
          {brand[0].toUpperCase()}
        </span>
        <div className="text-[11.5px] leading-tight">
          <p className="font-semibold">{brand}</p>
          <p className="text-white/80">Patrocinado</p>
        </div>
      </div>
      <span className="absolute left-1/2 top-[150px] grid h-14 w-14 -translate-x-1/2 place-items-center rounded-full bg-white/25 text-white backdrop-blur-md">
        <Play className="ml-0.5 h-5 w-5 fill-current" />
      </span>
      <div className="absolute inset-x-4 bottom-5 text-white">
        <p className="text-[22px] font-bold leading-[1.1]">{line}</p>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-[12.5px] font-semibold text-[#0c2438]">
          Comprar agora <span aria-hidden>›</span>
        </div>
      </div>
    </div>
  );
}

function CampaignScreen() {
  const rows = [
    ["Objetivo", "Vendas"],
    ["Público", "Portugal, 25 a 54"],
    ["Orçamento diário", "10 €"],
    ["Pixel", "Ligado"],
  ];
  return (
    <div className="h-full bg-[#f6f3ee] px-4 pt-11">
      <p className="font-display text-[17px]">Primeira campanha</p>
      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white p-2.5">
        <img
          src={serum}
          alt=""
          loading="lazy"
          className="h-16 w-14 rounded-lg object-cover object-[60%_45%]"
        />
        <div className="text-[12px] leading-snug">
          <p className="font-semibold">Le Sérum · vídeo 1</p>
          <p className="text-[#5b6b78]">Anúncio pronto</p>
        </div>
      </div>
      <dl className="mt-3 divide-y divide-[#0c2438]/10 rounded-2xl bg-white px-3.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-3 text-[12px]">
            <dt className="text-[#5b6b78]">{k}</dt>
            <dd className="font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 rounded-full bg-[#B9915B] py-3 text-center text-[13px] font-semibold text-[#0c2438]">
        Publicar campanha
      </div>
      <p className="mt-3 text-center text-[11px] leading-snug text-[#5b6b78]">
        Depois lês os números e decides o que ajustar.
      </p>
    </div>
  );
}
