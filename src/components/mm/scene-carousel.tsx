import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

const SLIDE_MS = 7000;

export type CarouselSlide = { key: string; label: string; node: ReactNode };

/** Banners em slides: passam sozinhos, com o dedo, setas ou pontos. */
export function SceneCarousel({
  label,
  slides,
  firstSlideMs = SLIDE_MS,
}: {
  label: string;
  slides: CarouselSlide[];
  /** Tempo do primeiro slide, quando merece ficar mais do que os outros. */
  firstSlideMs?: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);

  const count = slides.length;
  const slideMs = index === 0 ? firstSlideMs : SLIDE_MS;

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  }, []);

  // Um destaque que chega depois (a live agendada) entra em primeiro: mostra-o, a não
  // ser que a pessoa já tenha mexido nos slides.
  const firstKey = slides[0]?.key;
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) track.current?.scrollTo({ left: 0, behavior: "auto" });
  }, [firstKey]);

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
      aria-label={label}
      aria-roledescription="carrossel"
      data-paused={paused}
      className="relative overflow-hidden rounded-[28px] shadow-[0_30px_60px_-35px_rgb(7_33_53/0.6)]"
      onPointerDownCapture={() => {
        touched.current = true;
      }}
      onKeyDownCapture={() => {
        touched.current = true;
      }}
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

      {count > 1 && (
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
                        paused || hover
                          ? undefined
                          : { animation: `hs-progress ${slideMs}ms linear` }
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
      )}
    </section>
  );
}
