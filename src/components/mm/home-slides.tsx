import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import {
  LiveScene,
  StudioScene,
  SupportScene,
  WelcomeScene,
  type SceneLive,
} from "@/components/mm/home-scenes";
import type { NextStep } from "@/lib/next-step";
import { cn } from "@/lib/utils";

const SLIDE_MS = 7000;
/** O primeiro fica mais tempo: é lá que está o botão para continuar a aula. */
const FIRST_SLIDE_MS = 12000;

/** Banners em slides no topo do Início: passam sozinhos, com o dedo, setas ou pontos. */
export function HomeSlides({
  name,
  isNew,
  step,
  resumeSeconds,
  nextLive,
  lastReplay,
}: {
  name: string | null;
  isNew: boolean;
  step: NextStep | null;
  resumeSeconds: number | null;
  nextLive: SceneLive | null;
  lastReplay: SceneLive | null;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);

  const cls = "h-full pb-16 sm:min-h-[460px]";
  const slides: { key: string; label: string; node: ReactNode }[] = [
    {
      key: "boas-vindas",
      label: "Boas-vindas",
      node: (
        <WelcomeScene
          name={name}
          isNew={isNew}
          step={step}
          resumeSeconds={resumeSeconds}
          nextLive={nextLive}
          className={cls}
        />
      ),
    },
    ...(nextLive
      ? [
          {
            key: "proxima",
            label: "Próxima live",
            node: <LiveScene kind="proxima" live={nextLive} className={cls} />,
          },
        ]
      : []),
    ...(lastReplay
      ? [
          {
            key: "gravada",
            label: "Última live gravada",
            node: <LiveScene kind="gravada" live={lastReplay} className={cls} />,
          },
        ]
      : []),
    { key: "studio", label: "MM Studio", node: <StudioScene className={cls} /> },
    { key: "suporte", label: "Suporte", node: <SupportScene className={cls} /> },
  ];
  const count = slides.length;
  const slideMs = index === 0 ? FIRST_SLIDE_MS : SLIDE_MS;

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    if (paused || hover || count < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => goTo((index + 1) % count), slideMs);
    return () => window.clearTimeout(t);
  }, [index, paused, hover, count, goTo, slideMs]);

  const round =
    "tap-target flex h-11 w-11 items-center justify-center rounded-full bg-[#072135] text-white ring-1 ring-white/25 transition hover:bg-[#0d3150]";

  return (
    <section
      aria-label="Destaques do MM Club"
      aria-roledescription="carrossel"
      data-paused={paused}
      className="relative overflow-hidden rounded-[28px] shadow-[0_30px_60px_-35px_rgb(7_33_53/0.6)]"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocusCapture={() => setHover(true)}
      onBlurCapture={() => setHover(false)}
    >
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(
            Math.min(
              count - 1,
              Math.max(0, Math.round(el.scrollLeft / Math.max(1, el.clientWidth))),
            ),
          );
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div
            key={s.key}
            role="group"
            aria-label={`${i + 1} de ${count}: ${s.label}`}
            inert={i !== index}
            data-slide={i === index ? "on" : "off"}
            className="w-full shrink-0 snap-start snap-always"
          >
            {s.node}
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-5 bottom-4 flex items-center justify-between gap-3 md:inset-x-8 md:bottom-6">
        <div className="pointer-events-auto flex items-center rounded-full bg-[#072135] px-3 ring-1 ring-white/25">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Ver ${s.label}`}
              aria-current={i === index}
              className="flex h-11 items-center px-1"
            >
              <span
                className={cn(
                  "block h-1.5 overflow-hidden rounded-full bg-white/40 transition-all motion-reduce:transition-none",
                  i === index ? "w-9" : "w-2.5",
                )}
              >
                {i === index && (
                  <span
                    className="block h-full origin-left rounded-full bg-[#dcb577] motion-reduce:!animate-none"
                    style={
                      paused || hover ? undefined : { animation: `hs-progress ${slideMs}ms linear` }
                    }
                  />
                )}
              </span>
            </button>
          ))}
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            className={round}
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? "Retomar" : "Pausar"}
          >
            {paused ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4" />}
          </button>
          <button
            type="button"
            className={cn(round, "hidden sm:flex")}
            onClick={() => goTo((index - 1 + count) % count)}
            aria-label="Anterior"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            className={cn(round, "hidden sm:flex")}
            onClick={() => goTo((index + 1) % count)}
            aria-label="Seguinte"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </section>
  );
}
