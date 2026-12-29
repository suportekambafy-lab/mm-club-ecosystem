import { Link } from "@tanstack/react-router";
import { Award, LayoutGrid, Play } from "lucide-react";
import { lessonThumb } from "@/lib/course-duration";
import { courseCoverImage } from "@/lib/course-cover";
import { formatSeconds } from "@/components/mm/lesson-notes";
import type { NextStep } from "@/lib/next-step";
import { cn } from "@/lib/utils";

/**
 * Destaque principal do Início: a aula exata a ver a seguir, em grande,
 * com o progresso do curso e o minuto de retoma.
 */
export function ContinueHero({
  step,
  resumeSeconds = null,
  className,
}: {
  step: NextStep | null;
  resumeSeconds?: number | null;
  className?: string;
}) {
  if (!step) {
    return (
      <section className={cn("hero-theme mm-stage relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-[28px] p-6 text-foreground ring-1 ring-border md:p-10", className)}>
        <p className="type-eyebrow text-primary">Academia</p>
        <h2 className="mt-3 max-w-xl font-display text-3xl leading-[1.02] tracking-tight md:text-5xl">Começa o teu percurso no MM Club</h2>
        <Link to="/academia" className="tap-target mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
          <Play className="h-4 w-4 fill-current" /> Ir para a Academia
        </Link>
      </section>
    );
  }

  const resumeAt =
    typeof resumeSeconds === "number" && resumeSeconds > 0 ? Math.floor(resumeSeconds) : null;
  const search = resumeAt != null ? { t: resumeAt } : undefined;
  const thumb = lessonThumb(step.lesson, step.course) || courseCoverImage(step.course);
  const firstTime = step.kind === "start" && resumeAt == null;
  const label =
    resumeAt != null
      ? "Continua de onde paraste"
      : firstTime
        ? "Começa aqui"
        : step.kind === "finish"
          ? "Reta final"
          : "O teu próximo passo";

  return (
    <section
      className={cn(
        "hero-theme group relative isolate flex min-h-[340px] bg-background flex-col justify-end overflow-hidden rounded-[28px] text-foreground ring-1 ring-border md:min-h-[380px]",
        className,
      )}
    >
      {thumb ? (
        <img
          src={thumb}
          alt=""
          aria-hidden
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-[1.6s] group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      ) : (
        <div aria-hidden className="mm-stage absolute inset-0 -z-20" />
      )}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-hero-shade via-hero-shade/60 to-transparent md:from-hero-shade/80 md:via-hero-shade/20" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-hero-shade/60 to-transparent md:from-hero-shade md:via-hero-shade/85 md:via-45% md:to-hero-shade/5" />

      <Link
        to="/academia/$courseId/$lessonId"
        params={{ courseId: step.course.id, lessonId: step.lesson.id }}
        search={search}
        aria-label={`Ver aula ${step.lesson.title}`}
        className="absolute right-6 top-6 hidden h-20 w-20 items-center justify-center rounded-full bg-white/5 ring-1 ring-primary/50 backdrop-blur-md transition hover:bg-primary hover:text-primary-foreground sm:flex md:right-9 md:top-9 md:h-24 md:w-24"
      >
        <Play className="ml-1 h-7 w-7 fill-current text-primary transition group-hover:text-current" />
      </Link>

      <div className="space-y-4 p-6 md:p-10">
        <p className="type-eyebrow !text-primary">{label}</p>
        <h2 className="max-w-xl font-display text-[34px] leading-[1.02] tracking-[-0.04em] md:text-[44px]">
          {step.lesson.title}
        </h2>
        <p className="text-sm text-white/80">
          {step.module.title} · Aula {step.lessonIndex} de {step.lessonsTotal} · {step.minutes} min
        </p>
        {!firstTime && (
          <div className="flex max-w-xl items-center gap-3">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${step.coursePercent}%` }} />
            </div>
            <span className="shrink-0 text-xs text-white/80">{step.coursePercent}% do curso</span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link
            to="/academia/$courseId/$lessonId"
            params={{ courseId: step.course.id, lessonId: step.lesson.id }}
            search={search}
            className="tap-target inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-[0_18px_50px_-18px_oklch(0.82_0.13_82_/_0.8)] transition hover:opacity-90"
          >
            <Play className="h-4 w-4 fill-current" />
            {resumeAt != null
              ? `Retomar em ${formatSeconds(resumeAt)}`
              : firstTime
                ? "Começar agora"
                : "Continuar aula"}
          </Link>
          <Link
            to="/academia"
            className="tap-target inline-flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
          >
            <LayoutGrid className="h-4 w-4" /> Ver módulos
          </Link>
          <Link
            to="/certificados"
            className="hidden items-center gap-2 px-2 text-xs text-white/75 transition hover:text-white md:inline-flex"
          >
            <Award className="h-3.5 w-3.5 text-primary" />
            {step.certificateRemaining === 0
              ? "Certificado disponível"
              : `Faltam ${step.certificateRemaining} aulas para o certificado`}
          </Link>
        </div>
      </div>
    </section>
  );
}
