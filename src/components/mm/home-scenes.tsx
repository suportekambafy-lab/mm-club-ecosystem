import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Calendar, MessageCircle, Play, Sparkles } from "lucide-react";
import mentorPhoto from "@/assets/home-mentor.webp";
import creative1 from "@/assets/home-criativo-1.webp";
import creative2 from "@/assets/home-criativo-2.webp";
import creative5 from "@/assets/home-criativo-5.webp";
import creative6 from "@/assets/home-criativo-6.webp";
import { formatSeconds } from "@/components/mm/lesson-notes";
import { useLiveCountdown } from "@/hooks/use-live-countdown";
import { greetingFor, isNewReplay } from "@/lib/club/home-banners";
import { resolveLiveCoverUrl } from "@/lib/live-cover-url";
import type { MmcastEpisode } from "@/lib/mmcast.functions";
import type { NextStep } from "@/lib/next-step";
import { hasSupportWhatsapp, whatsappLink } from "@/lib/support-config";
import { cn } from "@/lib/utils";

/**
 * Banners com vida do Início: cada um tem cor, imagem e movimento próprios.
 * As animações estão em styles.css (.hs-*), param com data-paused e com
 * "reduzir movimento" ligado no aparelho.
 */
export type SceneLive = {
  id: string;
  title: string;
  starts_at: string;
  cover_url?: string | null;
};
type SceneBase = {
  className?: string;
  /** Imagem em cima e texto em baixo em qualquer ecrã (cartão estreito). */
  stacked?: boolean;
};

const button =
  "tap-target inline-flex w-fit items-center gap-2 rounded-full px-6 py-3.5 text-sm font-bold transition hover:scale-[1.03] motion-reduce:transition-none";
const lisbon = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-PT", { ...opts, timeZone: "Europe/Lisbon" }).format(new Date(iso));

function Scene({
  className,
  stacked,
  background,
  art,
  artClass,
  children,
}: SceneBase & { background?: ReactNode; art: ReactNode; artClass?: string; children: ReactNode }) {
  return (
    <section
      className={cn(
        "relative isolate flex flex-col overflow-hidden",
        !stacked && "sm:grid sm:grid-cols-2",
        className,
      )}
    >
      {background}
      <div
        className={cn(
          "relative h-[250px] shrink-0",
          stacked ? "h-[200px]" : "sm:order-2 sm:h-auto",
          artClass,
        )}
      >
        {art}
      </div>
      <div
        className={cn(
          "hs-text relative flex flex-1 flex-col justify-center p-6",
          !stacked && "sm:order-1 sm:py-12 md:pl-10",
        )}
      >
        {children}
      </div>
    </section>
  );
}

function Title({
  as: Tag = "h2",
  stacked,
  long,
  children,
}: {
  as?: "h1" | "h2";
  stacked?: boolean;
  /** Título comprido (vem da live): letra menor para caber inteiro. */
  long?: boolean;
  children: ReactNode;
}) {
  return (
    <Tag
      className={cn(
        "line-clamp-4 font-display tracking-[-0.04em]",
        stacked
          ? "text-2xl leading-[1.1]"
          : long
            ? "text-[28px] leading-[1.08] md:text-[32px] xl:text-[38px]"
            : "text-[34px] leading-[1.02] md:text-[44px] xl:text-[54px]",
      )}
    >
      {children}
    </Tag>
  );
}

/** Dourado a fundir-se na foto do mentor, com o progresso real por cima. */
export function WelcomeScene({
  name,
  isNew,
  step,
  resumeSeconds = null,
  className,
}: SceneBase & {
  name: string | null;
  isNew: boolean;
  step: NextStep | null;
  /** Minuto exato em que a aula ficou, quando já foi aberta. */
  resumeSeconds?: number | null;
}) {
  const resumeAt = resumeSeconds && resumeSeconds > 0 ? Math.floor(resumeSeconds) : null;
  const first = name?.trim().split(/\s+/)[0];
  const chip =
    "absolute rounded-2xl bg-white px-4 py-3 text-[#072135] shadow-[0_18px_40px_-14px_rgb(7_33_53/0.55)]";
  return (
    <Scene
      className={cn(
        "bg-[linear-gradient(115deg,#f0d9ae_0%,#dcb577_45%,#b98444_100%)] text-[#072135]",
        className,
      )}
      background={
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
          <div className="hs-rays absolute -left-[52%] top-[22%] aspect-square w-[170%] -translate-y-1/2 sm:-right-[12%] sm:left-auto sm:top-1/2 sm:w-[75%]" />
          <div className="hs-photo absolute inset-x-0 top-0 h-[290px] overflow-hidden sm:inset-y-0 sm:left-[34%] sm:h-auto">
            <img
              src={mentorPhoto}
              alt=""
              className="hs-zoom h-full w-full object-cover object-[88%_20%] sm:object-[50%_25%]"
            />
          </div>
        </div>
      }
      art={
        <div aria-hidden className="absolute inset-0">
          {step && (
            <div
              className={cn(
                chip,
                "hs-float bottom-8 right-3 w-[145px] sm:bottom-[24%] sm:right-[6%] sm:w-[190px]",
              )}
            >
              <p className="text-xs font-semibold opacity-75">
                Aula {step.lessonIndex} de {step.lessonsTotal}
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#072135]/12">
                <div
                  className="h-full rounded-full bg-[#b98444]"
                  style={{ width: `${Math.max(4, step.coursePercent)}%` }}
                />
              </div>
              <p className="mt-1.5 text-sm font-bold">{step.coursePercent}% do curso</p>
            </div>
          )}
        </div>
      }
    >
      <Title as="h1">
        {greetingFor(new Date())}
        {first ? (
          <>
            ,{" "}
            <span className="font-serif font-normal italic [font-family:'Instrument_Serif',Georgia,serif]">
              {first}
            </span>
          </>
        ) : (
          ""
        )}
        .
      </Title>
      <p className="mt-4 max-w-sm text-base font-medium leading-relaxed md:text-lg">
        {isNew
          ? "Boas-vindas ao MM Club! A tua primeira aula já está pronta."
          : step
            ? "Bora continuar? A tua próxima aula:"
            : "Que bom ver-te de volta. Bora dar mais um passo no teu negócio?"}
      </p>
      {step && (
        <div className="mt-3 max-w-md">
          <p className="line-clamp-2 text-lg font-bold leading-snug md:text-xl">
            {step.lesson.title}
          </p>
          <p className="mt-1 text-sm font-medium">
            {step.module.title} · {step.minutes} min
          </p>
        </div>
      )}
      {step ? (
        <Link
          to="/academia/$courseId/$lessonId"
          params={{ courseId: step.course.id, lessonId: step.lesson.id }}
          search={resumeAt != null ? { t: resumeAt } : undefined}
          className={cn(button, "mt-6 bg-[#072135] text-white")}
        >
          <Play className="h-4 w-4 fill-current" />{" "}
          {resumeAt != null
            ? `Retomar em ${formatSeconds(resumeAt)}`
            : step.kind === "start"
              ? "Começar agora"
              : "Continuar aula"}
        </Link>
      ) : (
        <Link to="/academia" className={cn(button, "mt-6 bg-[#072135] text-white")}>
          <Play className="h-4 w-4 fill-current" /> Ir para as aulas
        </Link>
      )}
    </Scene>
  );
}

/**
 * Banner inteiro da próxima live: a capa enche o lado direito e funde-se no preto,
 * como nas capas do MM Club (fundo preto, pessoa à direita).
 */
export function NextLiveScene({ live, className }: SceneBase & { live: SceneLive }) {
  const cover = resolveLiveCoverUrl(live.cover_url);
  const countdown = useLiveCountdown(live.starts_at, true);
  const started = new Date(live.starts_at).getTime() <= Date.now();
  // A capa de reserva (SVG) já traz o título escrito: por baixo do texto ficava repetido.
  const photo = cover && !cover.includes("/cover/svg") ? cover : mentorPhoto;
  return (
    <Scene
      className={cn("bg-[#080605] text-white", className)}
      background={
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[290px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_60%,transparent)] sm:inset-y-0 sm:left-[28%] sm:h-auto sm:[mask-image:linear-gradient(to_right,transparent,black_38%)]">
            <img
              src={photo}
              alt=""
              className="hs-zoom h-full w-full object-cover object-[70%_20%] sm:object-[60%_20%]"
            />
          </div>
        </div>
      }
      art={null}
      artClass="h-[220px]"
    >
      <p className="flex w-fit items-center gap-2.5 rounded-full bg-[#d62f3a] px-4 py-2 text-sm font-bold">
        <span aria-hidden className="relative flex h-2.5 w-2.5">
          <span className="hs-ping absolute inset-0 rounded-full bg-white" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-white" />
        </span>
        Próxima live
      </p>
      <div className="mt-4">
        <Title long={live.title.length > 32}>{live.title}</Title>
      </div>
      <p className="mt-3 text-base font-semibold text-[#f0d9ae] first-letter:uppercase md:text-lg">
        {lisbon(live.starts_at, { weekday: "long", day: "numeric", month: "long" })}, às{" "}
        {lisbon(live.starts_at, { hour: "2-digit", minute: "2-digit" })}
      </p>
      {started ? (
        <p className="mt-4 text-sm font-medium">Está quase a começar.</p>
      ) : (
        countdown && (
          <div className="mt-5 flex gap-2.5">
            {[
              { value: countdown.d, label: countdown.d === 1 ? "dia" : "dias" },
              { value: countdown.h, label: countdown.h === 1 ? "hora" : "horas" },
              { value: countdown.m, label: "min" },
            ].map((u) => (
              <div
                key={u.label}
                className="w-[74px] rounded-2xl bg-black/55 py-2.5 text-center ring-1 ring-white/20"
              >
                <div className="font-display text-2xl leading-none tabular-nums">{u.value}</div>
                <div className="mt-1.5 text-xs text-white/85">{u.label}</div>
              </div>
            ))}
          </div>
        )
      )}
      <Link
        to="/lives/$liveId"
        params={{ liveId: live.id }}
        className={cn(button, "mt-6 bg-[#dcb577] text-[#072135]")}
      >
        <Calendar className="h-4 w-4" /> Ver a live
      </Link>
    </Scene>
  );
}

/** Última live gravada: a própria capa enche o fundo e aparece inclinada à frente. */
export function LiveScene({ live, className, stacked }: SceneBase & { live: SceneLive }) {
  const cover = resolveLiveCoverUrl(live.cover_url);
  return (
    <Scene
      stacked={stacked}
      className={cn("bg-[#1a0d06] text-white", className)}
      background={
        <div aria-hidden className="absolute inset-0 -z-10">
          {cover && (
            <img
              src={cover}
              alt=""
              className="hs-drift absolute inset-0 h-full w-full scale-125 object-cover opacity-90 blur-2xl saturate-150"
            />
          )}
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(7_12_20/0.88)_0%,rgb(7_12_20/0.62)_50%,rgb(7_12_20/0.15)_100%)]" />
        </div>
      }
      art={
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 flex items-center justify-center p-5",
            !stacked && "sm:p-8 md:pr-12",
          )}
        >
          <div
            className={cn("hs-tilt relative w-full", stacked ? "max-w-[270px]" : "max-w-[540px]")}
          >
            {cover ? (
              <img
                src={cover}
                alt=""
                className={cn(
                  "aspect-video w-full rounded-[20px] object-cover shadow-[0_30px_70px_-20px_black] ring-4 ring-white/90",
                )}
              />
            ) : (
              <div className="mm-stage aspect-video w-full rounded-[20px]" />
            )}
            <span className="absolute bottom-4 left-4 flex h-16 w-16 items-center justify-center">
              <span className="hs-ping absolute inset-0 rounded-full bg-[#dcb577]" />
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#dcb577] text-[#072135]">
                <Play className="ml-1 h-7 w-7 fill-current" />
              </span>
            </span>
          </div>
        </div>
      }
    >
      <p className="flex items-center gap-3 text-sm font-bold text-[#f0d9ae]">
        <span aria-hidden className="flex h-5 items-end gap-[3px]">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="hs-eq h-full w-1 origin-bottom rounded-full bg-[#dcb577]"
              style={{ animationDelay: `${i * -0.37}s` }}
            />
          ))}
        </span>
        {isNewReplay(live.starts_at) ? "Nova live gravada" : "Última live gravada"}
      </p>
      <div className="mt-3">
        <Title stacked={stacked} long={live.title.length > 32}>
          {live.title}
        </Title>
      </div>
      <p className="mt-3 text-sm font-medium text-white/85 first-letter:uppercase md:text-base">
        {lisbon(live.starts_at, { day: "numeric", month: "long" })}
      </p>
      <Link
        to="/lives/$liveId"
        params={{ liveId: live.id }}
        className={cn(button, "mt-6 bg-white text-[#072135]")}
      >
        <Play className="h-4 w-4 fill-current" /> Ver gravação
      </Link>
    </Scene>
  );
}

/** Verde, com a conversa a aparecer mensagem a mensagem. */
export function SupportScene({ className, stacked }: SceneBase) {
  const bubble =
    "hs-bubble max-w-[82%] rounded-3xl px-5 py-3 text-sm font-semibold shadow-[0_12px_30px_-12px_rgb(0_40_25/0.6)]";
  const label = hasSupportWhatsapp ? "Falar no WhatsApp" : "Falar com a equipa";
  const cta = cn(button, "mt-6 bg-white text-[#075e42]");
  return (
    <Scene
      stacked={stacked}
      className={cn(
        "bg-[linear-gradient(120deg,#064a36_0%,#0a7a55_55%,#22b866_100%)] text-white",
        className,
      )}
      background={
        <WhatsappIcon className="hs-float-slow absolute -bottom-[12%] -right-[4%] -z-10 h-[90%] w-auto text-white/10" />
      }
      art={
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 mx-auto flex w-full max-w-md flex-col justify-center gap-3 px-6",
            stacked && "gap-2 pt-4",
          )}
        >
          <p className={cn(bubble, "self-end rounded-br-md bg-[#d9fdd3] text-[#072135]")}>
            Olá! Estou com uma dúvida numa aula
          </p>
          <p
            className={cn(bubble, "rounded-bl-md bg-white text-[#072135]")}
            style={{ animationDelay: "1.1s" }}
          >
            Olá! Diz-nos qual é, vamos ajudar-te
          </p>
          <p
            className={cn(
              bubble,
              "flex w-fit gap-1.5 self-end rounded-br-md bg-[#d9fdd3] !py-4",
              stacked && "hidden",
            )}
            style={{ animationDelay: "2.2s" }}
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="hs-dot h-2 w-2 rounded-full bg-[#0a7a55]"
                style={{ animationDelay: `${i * 0.18}s` }}
              />
            ))}
          </p>
        </div>
      }
    >
      <Title stacked={stacked}>Ficaste com uma dúvida?</Title>
      <p className="mt-3 max-w-sm text-sm font-medium leading-relaxed text-white/95 md:text-base">
        {hasSupportWhatsapp
          ? "A nossa equipa responde-te no WhatsApp."
          : "A nossa equipa responde-te no chat."}
      </p>
      {hasSupportWhatsapp ? (
        <a
          href={whatsappLink("Olá! Estou no MM Club e preciso de ajuda.")}
          target="_blank"
          rel="noreferrer"
          className={cta}
        >
          <WhatsappIcon className="h-5 w-5" /> {label}
        </a>
      ) : (
        <button
          type="button"
          className={cta}
          onClick={() => window.dispatchEvent(new CustomEvent("mm-support:open"))}
        >
          <MessageCircle className="h-4 w-4" /> {label}
        </button>
      )}
    </Scene>
  );
}

/** Último episódio do MMCast: a capa aparece inteira, sem cortes, sobre ela própria desfocada. */
export function MmcastScene({
  episode,
  className,
  premiere = false,
  slide = false,
}: {
  episode: MmcastEpisode;
  className?: string;
  /** Episódio acabado de estrear: leva a etiqueta "Estreia". */
  premiere?: boolean;
  /** Nos slides da página MMCast: com a descrição e sem o "Ver todos". */
  slide?: boolean;
}) {
  const cover = episode.thumbnail_url;
  return (
    <section
      className={cn(
        "relative isolate flex flex-col gap-6 overflow-hidden bg-[#0b1218] p-5 text-white sm:grid sm:grid-cols-[1.45fr_1fr] sm:items-center sm:p-6",
        className,
      )}
    >
      <div aria-hidden className="absolute inset-0 -z-10">
        {cover && (
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="hs-drift absolute inset-0 h-full w-full scale-125 object-cover opacity-80 blur-2xl saturate-150"
          />
        )}
        <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(7_12_20/0.45)_0%,rgb(7_12_20/0.86)_60%)]" />
      </div>
      <Link
        to="/mmcast/$episodeId"
        params={{ episodeId: episode.id }}
        aria-label={`Ver episódio: ${episode.title}`}
        className="group relative block overflow-hidden rounded-[20px] shadow-[0_24px_60px_-20px_black]"
      >
        {cover ? (
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="aspect-video w-full object-cover transition duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
          />
        ) : (
          <div className="mm-stage aspect-video w-full" />
        )}
        {premiere && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-[#dcb577] px-3.5 py-1.5 text-xs font-bold text-[#072135] shadow-lg">
            <span aria-hidden className="relative flex h-2 w-2">
              <span className="hs-ping absolute inset-0 rounded-full bg-[#072135]" />
              <span className="relative h-2 w-2 rounded-full bg-[#072135]" />
            </span>
            Estreia
          </span>
        )}
      </Link>
      <div className={cn("flex min-w-0 flex-col", slide && "hs-text")}>
        <p className="text-sm font-bold text-[#f0d9ae]">
          {premiere
            ? `Novo no MMCast, episódio ${episode.episode_number}`
            : `MMCast, episódio ${episode.episode_number}`}
        </p>
        <h2 className="mt-3 line-clamp-5 font-display text-2xl leading-[1.12] tracking-[-0.03em]">
          {episode.title}
        </h2>
        {episode.guest_name && (
          <p className="mt-3 text-sm font-medium text-white/85">Com {episode.guest_name}</p>
        )}
        {slide && episode.short_description && (
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-white/85">
            {episode.short_description}
          </p>
        )}
        <Link
          to="/mmcast/$episodeId"
          params={{ episodeId: episode.id }}
          className={cn(button, "mt-5 bg-white text-[#072135]")}
        >
          <Play className="h-4 w-4 fill-current" /> Ver episódio
        </Link>
        {!slide && (
          <Link
            to="/mmcast"
            className="tap-target mt-2 inline-flex w-fit items-center gap-1.5 py-2 text-sm font-semibold text-white/90 hover:underline"
          >
            Ver todos <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </section>
  );
}

const COLUMNS = [
  [creative1, creative6, creative5],
  [creative5, creative2, creative1],
  [creative1, creative6, creative2],
];

/** Claro, com exemplos do MM Studio a deslizar em colunas inclinadas. */
export function StudioScene({ className, stacked }: SceneBase) {
  return (
    <Scene
      stacked={stacked}
      className={cn("bg-[#f3e6d2] text-[#072135]", className)}
      artClass={cn(
        "overflow-hidden",
        // No carrossel a imagem desce por trás dos controlos, até ao fundo do banner.
        !stacked && "sm:overflow-visible sm:[clip-path:inset(0_0_-80px_0)]",
      )}
      art={
        <div
          aria-hidden
          className="absolute -inset-x-2 -inset-y-[30%] flex rotate-[8deg] justify-center gap-3 sm:gap-4"
        >
          {COLUMNS.map((col, c) => (
            <div
              key={c}
              className={cn("w-[31%] max-w-[190px] shrink-0", c % 2 ? "hs-up" : "hs-down")}
              style={{ animationDelay: `${c * -8}s` }}
            >
              {[...col, ...col].map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt=""
                  className="mb-3 aspect-[4/5] w-full rounded-2xl object-cover shadow-lg sm:mb-4"
                />
              ))}
            </div>
          ))}
        </div>
      }
    >
      <Title stacked={stacked}>Cria os teus anúncios com IA</Title>
      <p className="mt-3 max-w-sm text-sm font-medium leading-relaxed md:text-base">
        Fotos e vídeos para o teu produto, feitos no MM Studio.
      </p>
      <Link to="/ferramentas/studio" className={cn(button, "mt-6 bg-[#072135] text-white")}>
        <Sparkles className="h-4 w-4 text-[#dcb577]" /> Abrir o MM Studio
      </Link>
    </Scene>
  );
}

export function WhatsappIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.91-2.21-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.34M12.05 21.8h-.01a9.8 9.8 0 0 1-5-1.37l-.36-.21-3.72.98 1-3.63-.24-.37a9.79 9.79 0 0 1-1.5-5.24c0-5.42 4.42-9.83 9.84-9.83 2.63 0 5.1 1.03 6.95 2.89a9.77 9.77 0 0 1 2.88 6.95c0 5.42-4.42 9.83-9.84 9.83M20.4 3.6A11.75 11.75 0 0 0 12.05.13C5.54.13.24 5.43.24 11.94c0 2.08.54 4.11 1.58 5.9L.14 24l6.3-1.65a11.8 11.8 0 0 0 5.6 1.43h.01c6.5 0 11.8-5.3 11.81-11.82 0-3.15-1.23-6.12-3.46-8.35" />
    </svg>
  );
}
