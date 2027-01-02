import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import victor from "@/assets/landing/victor-recorte.webp";
import sala from "@/assets/landing/victor-sala-luz.webp";
import auscultadores from "@/assets/home-criativo-5.webp";
import { NAVY } from "./programs-landing";
import { AdScreen, Phone, StoreScreen } from "./store-journey";

const FACTS: [string, string][] = [
  ["4", "programas"],
  ["+70", "aulas gravadas"],
  ["5", "mentores"],
  ["24 h", "IA para tirar dúvidas"],
];

const SERIF = { fontFamily: '"Instrument Serif", Georgia, serif' };

/**
 * Topo em camadas: a primeira frase fica atrás do Victor e a segunda à frente.
 * De cada lado, o que se aprende a construir: a loja e o anúncio.
 */
export function Hero() {
  return (
    <section
      style={NAVY}
      className="relative isolate overflow-hidden bg-[#051826] text-foreground lg:min-h-[max(680px,min(100svh,960px))]"
    >
      <img
        src={sala}
        alt=""
        className="absolute inset-0 -z-10 h-full w-full scale-110 object-cover opacity-50"
      />
      <div
        aria-hidden
        className="lp-glow absolute left-1/2 top-[38%] -z-10 aspect-square w-[150vw] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(214,160,92,0.55),rgba(185,145,91,0.16)_50%,transparent)] sm:w-[78vw]"
      />

      <div className="relative mx-auto flex max-w-[1560px] flex-col px-5 pt-[84px] sm:px-6 sm:pt-24 lg:min-h-[max(680px,min(100svh,960px))]">
        <h1 className="contents font-display tracking-tight">
          <span className="lp-rise relative z-0 block text-center font-display text-[14vw] leading-[0.98] tracking-[-0.035em] sm:whitespace-nowrap sm:text-[min(8.1vw,128px)] lg:text-[min(8.1vw,14svh,128px)]">
            Tira a ideia <br className="sm:hidden" />
            da cabeça.
          </span>{" "}
          <span
            style={SERIF}
            className="lp-rise relative z-20 mt-[52vw] block text-center text-[19vw] font-normal italic leading-[0.86] tracking-[-0.03em] text-[#EBC68C] lg:text-[#E0B77C] [animation-delay:420ms] [text-shadow:0_4px_40px_rgba(5,24,38,0.75)] sm:mt-[38vw] sm:whitespace-nowrap sm:text-[min(12.6vw,196px)] lg:text-[min(12.6vw,19svh,196px)] lg:mt-auto"
          >
            Põe o negócio <br className="sm:hidden" />
            no ar.
          </span>
        </h1>

        {/* Victor e os dois telemóveis */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-[calc(84px+24.5vw)] z-10 h-[118vw] sm:top-[calc(96px+6.2vw)] sm:h-[74vw] lg:bottom-0 lg:top-[calc(96px+min(6.2vw,10.7svh,98px))] lg:h-auto"
        >
          <div className="lp-phone-left absolute left-1/2 top-[20%] hidden sm:block">
            <Phone className="origin-center -translate-x-[172%] rotate-[-9deg] scale-[0.72] lg:-translate-x-[205%] lg:scale-[0.9] xl:-translate-x-[225%]">
              <StoreScreen />
            </Phone>
          </div>
          <div className="lp-phone-right absolute left-1/2 top-[20%] hidden sm:block">
            <Phone className="origin-center translate-x-[72%] rotate-[9deg] scale-[0.72] lg:translate-x-[105%] lg:scale-[0.9] xl:translate-x-[125%]">
              <AdScreen image={auscultadores} brand="Nomo" line="Silêncio, quando precisas." />
            </Phone>
          </div>
          <img
            src={victor}
            alt=""
            fetchPriority="high"
            className="lp-victor absolute left-1/2 top-0 h-full w-auto max-w-none -translate-x-[53%]"
          />
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-x-[50vw] bottom-0 z-10 h-[74%] bg-[linear-gradient(0deg,#051826_44%,rgba(5,24,38,0.86)_64%,rgba(5,24,38,0.5)_82%,transparent)] sm:h-[60%] lg:h-[62%] lg:bg-[linear-gradient(0deg,#051826_38%,rgba(5,24,38,0.82)_58%,transparent)]"
        />

        <div className="relative z-20 mx-auto w-full max-w-7xl">
          <div className="lp-rise mt-6 flex flex-col gap-6 [animation-delay:560ms] lg:mt-8 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            <p className="max-w-[560px] text-[15.5px] leading-relaxed text-foreground/85 sm:text-lg">
              Aulas passo a passo, lives com mentores, comunidade e ferramentas de IA para criares o
              teu negócio online, mesmo a começar do zero.
            </p>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
              <Link
                to="/aplicacao"
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-primary px-8 py-[18px] text-base font-semibold text-primary-foreground transition-colors hover:bg-gold-soft"
              >
                Falar com um especialista{" "}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <a
                href="#programas"
                className="inline-flex items-center justify-center rounded-full px-5 py-3 text-[15px] font-medium text-foreground/90 underline decoration-primary decoration-1 underline-offset-[6px] transition-colors hover:text-foreground"
              >
                Ver os programas
              </a>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-white/15 py-6 sm:flex sm:flex-wrap sm:gap-x-14 lg:mt-7">
            {FACTS.map(([n, l]) => (
              <div
                key={l}
                className="flex flex-col-reverse gap-0.5 sm:flex-row-reverse sm:items-baseline sm:gap-2.5"
              >
                <dt className="text-[13px] text-muted-foreground sm:text-sm">{l}</dt>
                <dd className="font-display text-[22px] sm:text-2xl">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
