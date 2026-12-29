import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import homeMentor from "@/assets/home-mentor-aula.jpg";
import { SupportBanner } from "@/components/mm/home-banners";
import { WeeklyGoalCard } from "@/components/mm/weekly-goal-card";
import { formatSeconds } from "@/components/mm/lesson-notes";
import { greetingFor, isNewReplay } from "@/lib/club/home-banners";
import { courseCoverImage } from "@/lib/course-cover";
import { lessonThumb } from "@/lib/course-duration";
import { resolveLiveCoverUrl } from "@/lib/live-cover-url";
import type { NextStep } from "@/lib/next-step";
import { cn } from "@/lib/utils";

/**
 * Versão "foco": saudação e aula seguinte no mesmo banner, com a imagem da
 * aula inteira ao lado; meta, última live e suporte em três cartões iguais.
 */
export function HomeFocus({
  name,
  isNew,
  step,
  resumeSeconds,
  lastReplay,
}: {
  name: string | null;
  isNew: boolean;
  step: NextStep | null;
  resumeSeconds: number | null;
  lastReplay: { id: string; title: string; starts_at: string; cover_url?: string | null } | null;
}) {
  const first = name?.trim().split(/\s+/)[0];
  const thumb = step
    ? lessonThumb(step.lesson, step.course) || courseCoverImage(step.course)
    : null;
  const resumeAt = resumeSeconds && resumeSeconds > 0 ? Math.floor(resumeSeconds) : null;
  const started = !!step && (step.kind !== "start" || resumeAt != null);
  const inner = (
    <>
      <img
        src={thumb || homeMentor}
        alt=""
        decoding="async"
        fetchPriority="high"
        className="aspect-video w-full rounded-[22px] object-cover ring-1 ring-white/10 transition duration-700 group-hover:scale-[1.01] motion-reduce:transition-none"
      />
      <span className="absolute bottom-4 right-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl transition group-hover:scale-105 md:bottom-5 md:right-5 md:h-20 md:w-20">
        <Play className="ml-1 h-6 w-6 fill-current md:h-7 md:w-7" />
      </span>
    </>
  );
  const btn =
    "tap-target inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90";

  return (
    <div className="space-y-5">
      <section className="hero-theme mm-stage grid items-center gap-6 rounded-[28px] p-4 text-foreground sm:p-6 lg:grid-cols-[1fr_1.15fr] lg:gap-10 lg:p-8">
        <div className="order-2 px-2 pb-3 lg:order-1 lg:py-4 lg:pl-3">
          <h1 className="font-display text-2xl leading-tight tracking-tight md:text-[28px]">
            {greetingFor(new Date())}
            {first ? (
              <>
                , <em>{first}</em>
              </>
            ) : (
              ""
            )}
            .
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {isNew && !started
              ? "Boas-vindas ao MM Club. Começa por aqui:"
              : "A tua próxima aula está à espera:"}
          </p>
          <h2 className="mt-6 line-clamp-3 font-display text-[32px] leading-[1.04] tracking-[-0.04em] md:text-[44px]">
            {step ? step.lesson.title : "Começa o teu percurso"}
          </h2>
          {step && (
            <p className="mt-3 text-sm text-white/80">
              {step.module.title} · Aula {step.lessonIndex} de {step.lessonsTotal} · {step.minutes}{" "}
              min
            </p>
          )}
          {started && step && (
            <div className="mt-5 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${step.coursePercent}%` }}
                />
              </div>
              <span className="text-xs text-white/80">{step.coursePercent}%</span>
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {step ? (
              <Link
                to="/academia/$courseId/$lessonId"
                params={{ courseId: step.course.id, lessonId: step.lesson.id }}
                search={resumeAt != null ? { t: resumeAt } : undefined}
                className={btn}
              >
                <Play className="h-4 w-4 fill-current" />
                {resumeAt != null
                  ? `Retomar em ${formatSeconds(resumeAt)}`
                  : started
                    ? "Continuar aula"
                    : "Começar agora"}
              </Link>
            ) : (
              <Link to="/academia" className={btn}>
                <Play className="h-4 w-4 fill-current" /> Ir para a Academia
              </Link>
            )}
            {step && (
              <Link
                to="/academia"
                className="tap-target inline-flex items-center rounded-full bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Ver módulos
              </Link>
            )}
          </div>
        </div>
        {step ? (
          <Link
            to="/academia/$courseId/$lessonId"
            params={{ courseId: step.course.id, lessonId: step.lesson.id }}
            search={resumeAt != null ? { t: resumeAt } : undefined}
            aria-label={`Ver aula ${step.lesson.title}`}
            className="group relative order-1 block lg:order-2"
          >
            {inner}
          </Link>
        ) : (
          <Link
            to="/academia"
            aria-label="Ir para a Academia"
            className="group relative order-1 block lg:order-2"
          >
            {inner}
          </Link>
        )}
      </section>

      <section className={cn("grid gap-5", lastReplay ? "md:grid-cols-3" : "md:grid-cols-2")}>
        {lastReplay && <ReplayTile live={lastReplay} />}
        <WeeklyGoalCard />
        <SupportBanner />
      </section>
    </div>
  );
}

const tile =
  "group flex min-h-[230px] flex-col overflow-hidden rounded-[28px] bg-surface-1 ring-1 ring-border transition hover:ring-primary/50";
const tileTitle = "font-display text-xl leading-snug tracking-tight text-foreground";
const tileAction = "mt-auto inline-flex items-center gap-2 pt-4 text-sm font-semibold text-primary";

function ReplayTile({
  live,
}: {
  live: { id: string; title: string; starts_at: string; cover_url?: string | null };
}) {
  const cover = resolveLiveCoverUrl(live.cover_url);
  return (
    <Link to="/lives/$liveId" params={{ liveId: live.id }} className={tile}>
      {cover && (
        <img src={cover} alt="" loading="lazy" className="aspect-video w-full object-cover" />
      )}
      <div className="flex flex-1 flex-col p-6">
        <p className="text-sm text-muted-foreground">
          {isNewReplay(live.starts_at) ? "Nova live gravada" : "Última live gravada"}
        </p>
        <h2 className={cn(tileTitle, "mt-1 line-clamp-2")}>{live.title}</h2>
        <span className={tileAction}>
          <Play className="h-4 w-4 fill-current" /> Ver gravação
        </span>
      </div>
    </Link>
  );
}
