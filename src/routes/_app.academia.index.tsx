import { createFileRoute, Link } from "@tanstack/react-router";
import { Play, Search, ChevronDown, Lock, Clock, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { courses as allCourses, formatCourseRelease } from "@/data/courses";
import { useCourseAccess } from "@/hooks/use-course-release";
import { useAdminOverridesVersion } from "@/hooks/use-admin-overrides";
import { expertsById } from "@/data/experts";
import { objectives } from "@/data/objectives";
import type { Course } from "@/data/types";
import { useUserProgress, type ProgressByCourse } from "@/hooks/use-user-progress";
import { useBunnyThumb } from "@/hooks/use-bunny-thumb";
import { courseCoverBackground, courseCoverImage } from "@/lib/course-cover";
import { computeCourseDuration, computeLessonsCount, findLesson, lessonThumb, parseDurationToMinutes, formatMinutes } from "@/lib/course-duration";
import { CardGridSkeleton, RailSkeleton } from "@/components/mm/skeletons";
import type { NextStep } from "@/lib/next-step";
import { Award } from "lucide-react";
import { computeNextStep } from "@/lib/next-step";
import { Skeleton } from "@/components/ui/skeleton";
import { trackUx } from "@/lib/ux-analytics";
import { isFeaturedCourse, sortCatalog } from "@/lib/course-order";
import { Crown } from "lucide-react";
import { useClubProducts } from "@/hooks/use-club-products";
import { CLUB_PRODUCTS, clubProduct, productOfCourse, type ClubProduct } from "@/lib/club/products";
import { useActiveProduct } from "@/hooks/use-active-product";
import { ClubGateLock, ProductPaywall } from "@/components/mm/product-paywall";
import { CourseModules } from "@/components/mm/product-modules";


export const Route = createFileRoute("/_app/academia/")({
  head: () => ({
    meta: [
      { title: "Academia — MM Club" },
      {
        name: "description",
        content:
          "Os teus cursos MM Club: continua onde ficaste e explora todo o catálogo do ecossistema.",
      },
    ],
  }),
  component: AcademiaPage,
});

function firstLessonOf(course: Course) {
  return course.modules?.[0]?.lessons?.[0] ?? null;
}

function resumeLessonOf(course: Course, progress: ProgressByCourse) {
  const p = progress[course.id];
  const last = p?.lastLessonId ? findLesson(course, p.lastLessonId) : null;
  return last ?? firstLessonOf(course);
}

function AcademiaPage() {
  const { progress, loaded } = useUserProgress();
  useAdminOverridesVersion();
  const { canOpen } = useCourseAccess();
  const { ready: productsReady, isUnlocked, isGated, gate } = useClubProducts();
  const [activeProduct] = useActiveProduct();
  const product = clubProduct(activeProduct);
  const liveCourses = useMemo(() => allCourses.filter((c) => canOpen(c)), [canOpen]);
  const upcomingCourses = useMemo(() => allCourses.filter((c) => !canOpen(c)), [canOpen]);

  const { continuing, enrolled } = useMemo(() => {
    const enrolled = liveCourses.map((c) => ({
      ...c,
      progress: progress[c.id]?.progress ?? 0,
    }));
    const continuing = enrolled
      .filter((c) => c.progress > 0 && c.progress < 1)
      .sort((a, b) => {
        const ta = progress[a.id]?.lastWatchedAt ?? "";
        const tb = progress[b.id]?.lastWatchedAt ?? "";
        return tb.localeCompare(ta);
      });
    return { continuing: continuing.filter((c) => productOfCourse(c) === activeProduct), enrolled };
  }, [progress, liveCourses, activeProduct]);

  // Pesquisa e filtro do catálogo (local, sem pedidos ao servidor).
  const [query, setQuery] = useState("");
  const [objective, setObjective] = useState<string>("all");

  const catalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = sortCatalog([
      ...enrolled,
      ...upcomingCourses.map((c) => ({ ...c, progress: 0 })),
    ]);
    return all.filter((c) => {
      if (objective !== "all" && c.objectiveId !== objective) return false;
      if (!q) return true;
      const expert = expertsById[c.expertId];
      return [c.title, c.tagline, c.description, expert?.name, expert?.role]
        .filter(Boolean)
        .some((field) => (field as string).toLowerCase().includes(q));
    });
  }, [enrolled, upcomingCourses, query, objective]);

  // Métrica anónima: saber se a pesquisa é usada e se devolve resultados.
  const searchTracked = useRef<number | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    if (searchTracked.current) clearTimeout(searchTracked.current);
    searchTracked.current = window.setTimeout(() => {
      trackUx("search_used", {
        surface: "academia",
        reason: catalog.length === 0 ? "no_results" : "results",
      });
    }, 900);
    return () => {
      if (searchTracked.current) clearTimeout(searchTracked.current);
    };
  }, [query, catalog.length]);

  const productCourses = catalog.filter((c) => productOfCourse(c) === activeProduct);
  const isFiltering = query.trim().length > 0 || objective !== "all";

  // A aula exata a seguir, dentro do produto escolhido.
  const step = useMemo(
    () =>
      loaded
        ? computeNextStep(
            allCourses.filter((c) => canOpen(c) && productOfCourse(c) === activeProduct),
            progress,
          )
        : null,
    [loaded, canOpen, activeProduct, progress],
  );


  // Wait for real progress before painting hero/cards, so covers and
  // "continua onde ficaste" never flash the wrong state.
  if (!loaded || !productsReady) return <AcademiaSkeleton />;
  if (!isUnlocked(activeProduct)) return <ProductPaywall productId={activeProduct} />;
  if (isGated(activeProduct)) return <ClubGateLock productId={activeProduct} lessonsDone={gate.lessonsDone} lessonsTotal={gate.lessonsTotal} />;



  return (
    <div className="section-stack max-w-full overflow-x-clip">
      <AcademiaHero step={step} productName={product.name} tagline={product.tagline} />

      <section className="space-y-4">
        <div className="grid grid-cols-1 gap-4 px-1 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div>
            <p className="type-eyebrow text-primary">
              Academia · {product.name}
            </p>
            <h2 className="type-section mt-1.5 text-foreground">
              Módulos
            </h2>
            <p className="mt-1.5 max-w-lg text-sm text-muted-foreground">
              Escolhe um módulo e começa logo a aula.
            </p>
            <Link
              to="/academia/pesquisa"
              search={{ q: "" }}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface-1 px-4 py-2 text-xs font-medium text-foreground ring-1 ring-border transition hover:ring-primary"
            >
              <Search className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Procurar dentro das aulas
            </Link>
            <Link
              to="/certificados"
              className="ml-2 mt-3 inline-flex items-center gap-2 rounded-full bg-surface-1 px-4 py-2 text-xs font-medium text-foreground ring-1 ring-border transition hover:ring-primary"
            >
              <Award className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Certificados
            </Link>
          </div>


          <div className="flex min-w-0 items-center gap-3">
            <label className="flex h-11 w-full min-w-0 items-center gap-2 rounded-full border border-border bg-surface-1 px-4 md:w-[260px]">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Procurar curso</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Procurar módulo ou aula..."
                className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpar pesquisa"
                  className="shrink-0 rounded-full p-1 text-muted-foreground transition hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
            <div className="relative hidden md:block">
              <select
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                aria-label="Filtrar por objetivo"
                className="h-11 appearance-none rounded-full border border-border bg-surface-1 pl-4 pr-10 text-sm text-foreground outline-none transition hover:border-[color:var(--hairline)]"
              >
                <option value="all">Todos</option>
                {objectives.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            </div>
          </div>
        </div>

        {catalog.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface-1 px-6 py-14 text-center">
            <Search className="mx-auto h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm text-foreground">Nenhum curso corresponde à tua procura.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Tenta outras palavras ou vê o catálogo completo.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setObjective("all");
              }}
              className="mt-5 inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:bg-gold-soft"
            >
              Ver todos os cursos
            </button>
          </div>
        ) : (
          <>
            {isFiltering && (
              <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
                Resultados em {product.name}
              </p>
            )}
            {productCourses.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border bg-surface-1 px-6 py-8 text-center text-sm text-muted-foreground">
                Conteúdos a chegar em breve.
              </p>
            ) : (
              productCourses.map((c) => (
                <CourseModules key={c.id} course={c} progress={progress} openable={canOpen(c)} query={query} variant="chapters" />
              ))
            )}
          </>
        )}

      </section>

    </div>
  );
}



/** Topo da Academia: o curso em destaque, o progresso e a aula a seguir. */
function AcademiaHero({ step, productName, tagline }: { step: NextStep | null; productName: string; tagline: string }) {
  if (!step) return null;
  const c = step.course;
  const firstTime = step.kind === "start";
  return (
    <section className="hero-theme mm-stage relative isolate overflow-hidden rounded-[32px] text-foreground ring-1 ring-border">
      {courseCoverImage(c) && (
        <img src={courseCoverImage(c)!} alt="" aria-hidden decoding="async" className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover opacity-35 [mask-image:linear-gradient(to_left,black_20%,transparent_85%)] md:w-2/3" />
      )}
      <div className="flex flex-wrap items-end gap-8 p-6 md:p-12">
        <div className="min-w-0 flex-[999_1_420px] space-y-4">
          <p className="type-eyebrow !text-primary">Academia · {productName}</p>
          <h1 className="font-display text-[40px] leading-[0.98] tracking-[-0.045em] md:text-6xl">{c.title}</h1>
          <p className="max-w-xl text-sm leading-relaxed text-white/75 md:text-[15px]">{c.tagline || tagline}</p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              to="/academia/$courseId/$lessonId"
              params={{ courseId: c.id, lessonId: step.lesson.id }}
              className="tap-target inline-flex max-w-full items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-[0_18px_50px_-18px_oklch(0.82_0.13_82_/_0.8)] transition hover:opacity-90"
            >
              <Play className="h-4 w-4 shrink-0 fill-current" />
              <span className="truncate">{firstTime ? "Começar" : "Continuar"}: {step.lesson.title}</span>
            </Link>
            <Link
              to="/academia/pesquisa"
              search={{ q: "" }}
              className="tap-target inline-flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
            >
              <Search className="h-4 w-4" /> Procurar dentro das aulas
            </Link>
          </div>
        </div>
        <div className="grid flex-[1_1_240px] grid-cols-2 gap-3">
          <div className="rounded-2xl bg-black/45 p-4 ring-1 ring-white/10 backdrop-blur-md">
            <p className="font-display text-3xl leading-none text-primary">{step.coursePercent}%</p>
            <p className="mt-2 text-xs text-white/75">do curso</p>
          </div>
          <div className="rounded-2xl bg-black/45 p-4 ring-1 ring-white/10 backdrop-blur-md">
            <p className="font-display text-3xl leading-none">
              {step.lessonsDone}<span className="text-base text-white/60">/{step.lessonsTotal}</span>
            </p>
            <p className="mt-2 text-xs text-white/75">aulas vistas</p>
          </div>
          <Link to="/certificados" className="col-span-2 flex items-center gap-3 rounded-2xl bg-black/45 p-4 text-sm text-white/80 ring-1 ring-white/10 backdrop-blur-md transition hover:ring-primary/50">
            <Award className="h-5 w-5 shrink-0 text-primary" />
            {step.certificateRemaining === 0 ? (
              <span><strong className="text-white">Certificado disponível</strong></span>
            ) : (
              <span>Faltam <strong className="text-white">{step.certificateRemaining} aulas</strong> para o certificado</span>
            )}
          </Link>
        </div>
      </div>
    </section>
  );
}

function PosterCard({
  course,
  progress,
  inGrid,
  showResumeThumb,
}: {
  course: Course;
  progress: ProgressByCourse;
  inGrid?: boolean;
  showResumeThumb?: boolean;
}) {
  const expert = expertsById[course.expertId];
  const percent = Math.round(course.progress * 100);
  const resumeLesson = resumeLessonOf(course, progress);
  const linkProps =
    resumeLesson && percent > 0
      ? {
          to: "/academia/$courseId/$lessonId" as const,
          params: { courseId: course.id, lessonId: resumeLesson.id },
        }
      : { to: "/academia/$courseId" as const, params: { courseId: course.id } };
  const totalDuration = computeCourseDuration(course);
  const lessonsCount = computeLessonsCount(course);
  // Catalog cards always show the COURSE cover. Cards in "Continua onde
  // ficaste" show the frame of the lesson the member stopped at.
  const syncThumb = showResumeThumb && percent > 0 ? lessonThumb(resumeLesson, course) : null;
  const { thumb: oembedThumb } = useBunnyThumb(
    showResumeThumb && percent > 0 && !syncThumb ? resumeLesson?.videoUrl : null,
  );
  const resumeThumb = syncThumb ?? oembedThumb;
  const posterBackground = resumeThumb
    ? `url(${resumeThumb}) center/cover no-repeat, #000`
    : courseCoverBackground(course);


  const featured = isFeaturedCourse(course);

  return (
    <Link
      {...linkProps}
      className={
        (inGrid ? "" : "w-[min(82vw,320px)] shrink-0 ") +
        "group relative flex flex-col overflow-hidden rounded-2xl bg-surface-1 ring-1 transition-all duration-500 hover:-translate-y-1 hover:ring-[color:var(--hairline)] hover:shadow-[0_28px_80px_-30px_oklch(0.82_0.13_82_/_0.35)] " +
        (featured
          ? "ring-primary/60 shadow-[0_20px_60px_-32px_oklch(0.82_0.13_82_/_0.55)]"
          : "ring-border")
      }
    >
      <div
        className="relative aspect-[16/10] overflow-hidden"
        style={{ background: posterBackground }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
        <div
          className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          style={{
            background:
              "radial-gradient(60% 60% at 50% 50%, oklch(0.82 0.13 82 / 0.22), transparent 70%)",
          }}
        />

        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {featured && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-foreground shadow-[0_10px_30px_-12px_oklch(0.82_0.13_82_/_0.8)]">
              <Crown className="h-3 w-3" />
              Legacy · Começa aqui
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-white backdrop-blur-md">
            <Clock className="h-3 w-3" />
            {totalDuration}
          </span>
        </div>

        <div className="absolute right-3 top-3 flex h-11 w-11 translate-y-1 items-center justify-center rounded-full bg-primary opacity-0 shadow-[0_10px_30px_-8px_oklch(0.82_0.13_82_/_0.7)] transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100">
          <Play className="h-4 w-4 fill-primary-foreground text-primary-foreground" />
        </div>

        {percent > 0 && (
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/40">
            <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <h3 className="type-card text-foreground line-clamp-2">
          {course.title}
        </h3>
        {percent > 0 && resumeLesson ? (
          <p className="line-clamp-1 text-xs text-muted-foreground">
            Continuar em:{" "}
            <span className="text-foreground">{resumeLesson.title}</span>
          </p>
        ) : expert ? (
          <p className="line-clamp-1 text-xs text-muted-foreground">
            <span className="text-foreground">{expert.name}</span>
            <span className="mx-1.5 text-muted-foreground/40">·</span>
            {expert.role}
          </p>
        ) : null}
        <div className="mt-auto flex items-center justify-between pt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Play className="h-3 w-3" />
            {lessonsCount} aulas
          </span>
          {percent > 0 && <span className="text-primary">{percent}%</span>}
        </div>
      </div>
    </Link>
  );
}

function ProductHeader({ product, unlocked }: { product: ClubProduct; unlocked: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 px-1">
      <div>
        <h3 className="font-display text-xl text-foreground">{product.name}</h3>
        <p className="text-sm text-muted-foreground">{product.tagline}</p>
      </div>
      {unlocked ? (
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          {product.feature ? "Desbloqueado" : "Incluído no MM Club"}
        </span>
      ) : product.checkoutCode ? (
        <a
          href={`/pagar/${product.checkoutCode}`}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-gold-soft"
        >
          <Lock className="h-3.5 w-3.5" /> Desbloquear por {product.priceEur} €
        </a>
      ) : null}
    </div>
  );
}

function ComingSoonCard({ course, lockedLabel }: { course: Course; lockedLabel?: string }) {
  const expert = expertsById[course.expertId];
  return (
    <Link
      to="/academia/$courseId"
      params={{ courseId: course.id }}
      className="group relative flex flex-col overflow-hidden rounded-2xl bg-surface-1 ring-1 ring-border transition-all duration-500 hover:-translate-y-1 hover:ring-[color:var(--hairline)]"
    >
      <div className="aspect-[16/9]" style={{ background: courseCoverBackground(course) }}>
        <div className="h-full w-full bg-linear-to-t from-black/70 to-transparent" />
      </div>
      <div className="flex flex-col gap-2 p-5">
        <div className="inline-flex w-max items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-primary">
          <Lock className="h-3 w-3" /> {lockedLabel ?? "Em breve"}
        </div>
        <h3 className="font-display text-lg leading-tight text-foreground">
          {course.title}
        </h3>
        {!lockedLabel && course.releaseAt && (
          <p className="inline-flex items-center gap-1.5 text-xs text-primary">
            <Clock className="h-3 w-3" /> Disponível a {formatCourseRelease(course)}
          </p>
        )}
        {expert && (
          <p className="text-xs text-muted-foreground">
            Especialista: <span className="text-foreground">{expert.name}</span>
          </p>
        )}
        <p className="text-xs text-muted-foreground line-clamp-2">{course.description}</p>
      </div>
    </Link>
  );
}

function AcademiaSkeleton() {
  return (
    <div className="section-stack max-w-full overflow-x-clip">
      <RailSkeleton cards={3} cardClassName="w-[300px] shrink-0" />
      <section className="space-y-5">
        <div className="space-y-2.5 px-1">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-8 w-72 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <CardGridSkeleton cards={8} />
      </section>
    </div>
  );
}

