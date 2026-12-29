import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Calendar, ChevronLeft, ChevronRight, MessageCircle, Pause, Play } from "lucide-react";
import mentorPhoto from "@/assets/mentores/victor.jpg";
import { WhatsappIcon } from "@/components/mm/home-banners";
import { greetingFor, isNewReplay } from "@/lib/club/home-banners";
import { resolveLiveCoverUrl } from "@/lib/live-cover-url";
import { hasSupportWhatsapp, whatsappLink } from "@/lib/support-config";
import { cn } from "@/lib/utils";

type LiveLike = { id: string; title: string; starts_at: string; cover_url?: string | null };

const SLIDE_MS = 7000;
const cta =
  "tap-target inline-flex w-fit items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90";

const lisbon = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-PT", { ...opts, timeZone: "Europe/Lisbon" }).format(new Date(iso));

/** Banners em slides no topo do Início: passam sozinhos, com o dedo, setas ou pontos. */
export function HomeSlides({
  name,
  isNew,
  nextLive,
  lastReplay,
}: {
  name: string | null;
  isNew: boolean;
  nextLive: LiveLike | null;
  lastReplay: LiveLike | null;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const first = name?.trim().split(/\s+/)[0];

  const slides: { key: string; label: string; node: ReactNode }[] = [
    {
      key: "boas-vindas",
      label: "Boas-vindas",
      node: (
        <Slide
          eyebrow={isNew ? "Boas-vindas ao MM Club" : "Que bom ver-te de volta"}
          title={
            <>
              {greetingFor(new Date())}
              {first ? (
                <>
                  , <em>{first}</em>
                </>
              ) : (
                ""
              )}
              .
            </>
          }
          heading="h1"
          text={
            isNew
              ? "Começa pela primeira aula e segue passo a passo. Estamos aqui para te ajudar."
              : "Continua de onde ficaste e dá hoje mais um passo no teu negócio."
          }
          action={
            <Link to="/academia" className={cta}>
              <Play className="h-4 w-4 fill-current" /> Ir para as aulas
            </Link>
          }
          media={
            <img
              src={mentorPhoto}
              alt=""
              className="h-full w-full object-cover object-[50%_12%] [mask-image:linear-gradient(to_top,transparent,black_30%)] sm:[mask-image:linear-gradient(to_right,transparent,black_40%)]"
            />
          }
          bleed
        />
      ),
    },
    ...(nextLive
      ? [
          {
            key: "proxima",
            label: "Próxima live",
            node: (
              <Slide
                eyebrow="Próxima live"
                title={nextLive.title}
                text={lisbon(nextLive.starts_at, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                action={
                  <Link to="/lives/$liveId" params={{ liveId: nextLive.id }} className={cta}>
                    <Calendar className="h-4 w-4" /> Ver detalhes
                  </Link>
                }
                media={<Cover live={nextLive} />}
              />
            ),
          },
        ]
      : []),
    ...(lastReplay
      ? [
          {
            key: "gravada",
            label: "Última live gravada",
            node: (
              <Slide
                eyebrow={
                  isNewReplay(lastReplay.starts_at) ? "Nova live gravada" : "Última live gravada"
                }
                title={lastReplay.title}
                text={`Gravada a ${lisbon(lastReplay.starts_at, { day: "numeric", month: "long" })}. Vê quando te der jeito.`}
                action={
                  <Link to="/lives/$liveId" params={{ liveId: lastReplay.id }} className={cta}>
                    <Play className="h-4 w-4 fill-current" /> Ver gravação
                  </Link>
                }
                media={<Cover live={lastReplay} />}
              />
            ),
          },
        ]
      : []),
    {
      key: "suporte",
      label: "Suporte",
      node: (
        <Slide
          eyebrow="Suporte"
          title="Ficaste com uma dúvida?"
          text={
            hasSupportWhatsapp
              ? "Fala com a nossa equipa no WhatsApp."
              : "Fala com a nossa equipa no chat."
          }
          action={
            hasSupportWhatsapp ? (
              <a
                href={whatsappLink("Olá! Estou no MM Club e preciso de ajuda.")}
                target="_blank"
                rel="noreferrer"
                className={cn(cta, "bg-[#25D366] text-[#072135]")}
              >
                <WhatsappIcon className="h-5 w-5" /> Falar no WhatsApp
              </a>
            ) : (
              <button
                type="button"
                className={cta}
                onClick={() => window.dispatchEvent(new CustomEvent("mm-support:open"))}
              >
                <MessageCircle className="h-4 w-4" /> Falar com a equipa
              </button>
            )
          }
          media={<ChatArt />}
        />
      ),
    },
  ];
  const count = slides.length;

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    if (paused || hover || count < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => goTo((index + 1) % count), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [index, paused, hover, count, goTo]);

  const round =
    "tap-target flex h-10 w-10 items-center justify-center rounded-full bg-hero-shade/70 text-white ring-1 ring-white/20 transition hover:bg-hero-shade";

  return (
    <section
      aria-label="Destaques do MM Club"
      aria-roledescription="carrossel"
      className="hero-theme mm-stage relative overflow-hidden rounded-[28px] text-foreground"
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
            className="w-full shrink-0 snap-start snap-always"
          >
            {s.node}
          </div>
        ))}
      </div>

      <div className="absolute inset-x-6 bottom-5 flex items-center justify-between gap-3 md:inset-x-10 md:bottom-8">
        <div className="flex items-center">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Ver ${s.label}`}
              aria-current={i === index}
              className="flex h-10 items-center px-1"
            >
              <span
                className={cn(
                  "block h-1.5 rounded-full transition-all motion-reduce:transition-none",
                  i === index ? "w-8 bg-primary" : "w-3 bg-white/35",
                )}
              />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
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

function Slide({
  eyebrow,
  title,
  text,
  action,
  media,
  heading: Heading = "h2",
  bleed = false,
}: {
  eyebrow: string;
  title: ReactNode;
  text: string;
  action: ReactNode;
  media: ReactNode;
  heading?: "h1" | "h2";
  /** A imagem encosta às margens (foto) em vez de ficar numa moldura (capa). */
  bleed?: boolean;
}) {
  return (
    <div className="flex h-full min-h-[520px] flex-col sm:grid sm:min-h-[400px] sm:grid-cols-2 lg:min-h-[430px]">
      <div
        className={cn(
          "relative h-[210px] shrink-0 sm:order-2 sm:h-full",
          bleed ? "" : "flex items-center px-3 pt-3 sm:p-8 sm:pb-24 md:pr-10",
        )}
      >
        {bleed ? <div className="absolute inset-0">{media}</div> : media}
      </div>
      <div className="flex flex-1 flex-col justify-center px-6 pb-20 pt-5 sm:order-1 sm:pb-24 sm:pt-8 md:px-10">
        <p className="text-sm font-semibold text-primary">{eyebrow}</p>
        <Heading className="mt-2 line-clamp-3 font-display text-[30px] leading-[1.06] tracking-[-0.035em] md:text-[44px]">
          {title}
        </Heading>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-white/85 first-letter:uppercase md:text-base">
          {text}
        </p>
        <div className="mt-6">{action}</div>
      </div>
    </div>
  );
}

function Cover({ live }: { live: LiveLike }) {
  const src = resolveLiveCoverUrl(live.cover_url);
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      className="h-full w-full rounded-[20px] object-cover ring-1 ring-white/10 sm:aspect-video sm:h-auto"
    />
  );
}

/** Ilustração de uma conversa de suporte (decorativa). */
function ChatArt() {
  return (
    <div
      aria-hidden
      className="mx-auto flex w-full max-w-sm flex-col gap-3 px-3 text-sm sm:text-base"
    >
      <p className="max-w-[80%] self-end rounded-3xl rounded-br-md bg-[#25D366] px-5 py-3 font-medium text-[#072135]">
        Olá! Preciso de ajuda com uma aula.
      </p>
      <p className="max-w-[80%] rounded-3xl rounded-bl-md bg-white px-5 py-3 font-medium text-[#072135]">
        Olá! Claro, vamos ver isso juntos.
      </p>
      <p className="hidden max-w-[80%] self-end rounded-3xl rounded-br-md bg-[#25D366] px-5 py-3 font-medium text-[#072135] sm:block">
        Obrigado!
      </p>
    </div>
  );
}
