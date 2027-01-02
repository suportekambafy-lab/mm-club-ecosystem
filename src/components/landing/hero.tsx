import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import victor from "@/assets/landing/victor-noite.webp";
import { NAVY } from "./programs-landing";

const FACTS: [string, string][] = [
  ["4", "programas"],
  ["+70", "aulas gravadas"],
  ["5", "mentores"],
  ["24 h", "IA para tirar dúvidas"],
];

const SERIF = { fontFamily: '"Instrument Serif", Georgia, serif' };

/** Topo: uma só fotografia real do Victor, a ocupar o ecrã, com a frase em grande. */
export function Hero() {
  return (
    <section style={NAVY} className="relative isolate overflow-hidden bg-[#02070c] text-foreground">
      {/* Telemóvel: foto em cima. Computador: foto a toda a altura, com o Victor à direita. */}
      <div className="relative h-[112vw] max-h-[520px] overflow-hidden lg:absolute lg:inset-y-0 lg:left-[24%] lg:right-[-14%] lg:-z-10 lg:h-auto lg:max-h-none">
        <img
          src={victor}
          alt="Victor Muabi, fundador do MM Club"
          fetchPriority="high"
          className="lp-hero-photo h-full w-full object-cover object-[50%_40%]"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-[linear-gradient(0deg,#02070c_4%,rgba(2,7,12,0.75)_24%,transparent_48%)] lg:bg-[linear-gradient(90deg,#02070c,transparent_34%),linear-gradient(0deg,#02070c_2%,rgba(2,7,12,0.7)_16%,transparent_36%)]"
        />
      </div>

      <div className="mx-auto flex max-w-7xl flex-col px-5 sm:px-6 lg:min-h-[max(640px,min(100svh,980px))] lg:pt-[88px]">
        <div className="relative -mt-[25vw] sm:-mt-32 lg:my-auto">
          <h1 className="tracking-tight">
            <span className="lp-rise block font-display text-[12.6vw] leading-[0.98] tracking-[-0.035em] sm:text-[76px] lg:text-[min(7.4vw,11.4svh,118px)]">
              Tira a ideia
              <br />
              da cabeça.
            </span>{" "}
            <span
              style={SERIF}
              className="lp-rise mt-1 block text-[13.4vw] font-normal italic leading-[0.95] tracking-[-0.025em] text-[#E0B77C] [animation-delay:180ms] sm:text-[88px] lg:mt-2 lg:text-[min(8.8vw,13svh,140px)] lg:leading-[0.9]"
            >
              Põe o negócio <br className="hidden lg:block" />
              no ar.
            </span>
          </h1>
          <p className="lp-rise mt-5 max-w-[520px] text-[15.5px] leading-relaxed text-foreground/80 [animation-delay:320ms] sm:text-lg lg:mt-[min(28px,2.6svh)]">
            Aulas passo a passo, lives com mentores, comunidade e ferramentas de IA para criares o
            teu negócio online, mesmo a começar do zero.
          </p>
          <div className="lp-rise mt-6 flex flex-col gap-2 [animation-delay:420ms] sm:flex-row sm:items-center lg:mt-[min(32px,3svh)]">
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

        <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-white/15 py-6 sm:flex sm:flex-wrap sm:gap-x-14 lg:mt-4 lg:py-5">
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
    </section>
  );
}
