import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Clock, Lock, Play } from "lucide-react";
import { useAdminOverridesVersion } from "@/hooks/use-admin-overrides";
import { courses as allCourses, formatCourseRelease } from "@/data/courses";
import { useUserProgress } from "@/hooks/use-user-progress";
import { useCourseAccess } from "@/hooks/use-course-release";
import { useClubProducts } from "@/hooks/use-club-products";
import { useActiveProduct } from "@/hooks/use-active-product";
import { clubProduct, GATE_PRODUCT, productOfCourse } from "@/lib/club/products";
import { sortCatalog } from "@/lib/course-order";
import type { Course } from "@/data/types";
import type { ProgressByCourse } from "@/hooks/use-user-progress";
import { courseCoverBackground } from "@/lib/course-cover";
export function CourseModules({ course, progress, openable, query, variant = "posters" }: { course: Course; progress: ProgressByCourse; openable: boolean; query: string; variant?: "posters" | "chapters" }) {
  const q = query.trim().toLowerCase();
  const done = progress[course.id]?.completedLessons;
  const modules = (course.modules ?? []).filter((m) => m.lessons.length > 0).filter((m) =>
    !q || m.title.toLowerCase().includes(q) || m.lessons.some((l) => l.title.toLowerCase().includes(q)),
  );
  const scroller = useRef<HTMLDivElement>(null);
  if (modules.length === 0) return null;
  if ((course.modules ?? []).filter((m) => m.lessons.length > 0).length === 1) {
    const lessons = modules[0]!.lessons.filter((l) => !q || l.title.toLowerCase().includes(q) || modules[0]!.title.toLowerCase().includes(q) || course.title.toLowerCase().includes(q));
    const arrows = "absolute top-[35%] z-10 hidden h-9 w-9 items-center justify-center rounded-full bg-surface-1 text-foreground ring-1 ring-border shadow-lg hover:ring-primary/60 sm:flex";
    return (
      <div className="space-y-3 pt-4">
        <div className="flex items-end justify-between gap-3 px-1">
          <h3 className="text-base font-semibold text-foreground">{course.title}</h3>
          {!openable && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5" /> {formatCourseRelease(course) ?? "Em breve"}</span>}
        </div>
        <div className="relative">
          <button type="button" aria-label="Anterior" onClick={() => scroller.current?.scrollBy({ left: -(scroller.current.clientWidth * 0.8), behavior: "smooth" })} className={arrows + " -left-3"}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" aria-label="Seguinte" onClick={() => scroller.current?.scrollBy({ left: scroller.current.clientWidth * 0.8, behavior: "smooth" })} className={arrows + " -right-3"}><ChevronRight className="h-4 w-4" /></button>
          <div ref={scroller} className={"flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden " + (openable ? "" : "opacity-60")}>
            {lessons.map((l, i) => {
              const isDone = done?.has(l.id);
              const cover = l.cover ?? modules[0]!.cover;
              const bg = cover ? (/^(https?:|\/)/.test(cover) ? `url(${cover}) center/cover no-repeat` : cover) : courseCoverBackground(course);
              const cls = "group flex w-[78%] shrink-0 snap-start flex-col sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] xl:w-[calc((100%-3.75rem)/4)] overflow-hidden rounded-2xl bg-surface-1 ring-1 ring-border transition hover:-translate-y-0.5 hover:ring-primary/60";
              const body = (
                <>
                  <div className="relative aspect-[16/9] overflow-hidden" style={{ background: bg }}>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                    <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-white backdrop-blur-md">Aula {i + 1}</span>
                    <div className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary opacity-0 transition group-hover:opacity-100">
                      {openable ? <Play className="h-4 w-4 fill-primary-foreground text-primary-foreground" /> : <Lock className="h-4 w-4 text-primary-foreground" />}
                    </div>
                    {isDone && <div className="absolute inset-x-0 bottom-0 h-[3px] bg-primary" />}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <p className="line-clamp-2 text-sm font-medium text-foreground">{l.title}</p>
                    <p className="line-clamp-1 text-xs text-muted-foreground">{l.duration}{isDone ? " · Concluída" : ""}</p>
                  </div>
                </>
              );
              return openable ? (
                <Link key={l.id} to="/academia/$courseId/$lessonId" params={{ courseId: course.id, lessonId: l.id }} className={cls}>{body}</Link>
              ) : (<div key={l.id} className={cls}>{body}</div>);
            })}
          </div>
        </div>
      </div>
    );
  }
  const cardsOf = modules.map((m) => {
    const index = (course.modules ?? []).filter((x) => x.lessons.length > 0).indexOf(m) + 1;
    const completed = m.lessons.filter((l) => done?.has(l.id)).length;
    const next = m.lessons.find((l) => !done?.has(l.id)) ?? m.lessons[0]!;
    const pct = Math.round((completed / m.lessons.length) * 100);
    const coverImg = m.cover && /^(https?:|\/)/.test(m.cover) ? m.cover : null;
    const bg = m.cover
      ? (coverImg ? `url(${m.cover}) center/cover no-repeat` : m.cover)
      : courseCoverBackground(course);
    return { m, index, completed, next, pct, bg, finished: completed === m.lessons.length };
  });

  if (variant === "chapters") {
    return (
      <div className={"space-y-3 pt-2 " + (openable ? "" : "opacity-60")}>
        {!openable && (
          <p className="inline-flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" /> {formatCourseRelease(course) ?? "Em breve"}
          </p>
        )}
        {cardsOf.map(({ m, index, completed, next, pct, bg, finished }) => {
          const nextLabel = finished
            ? "Concluído · revê quando quiseres"
            : completed > 0
              ? `A seguir: ${next.title}`
              : `Começa com: ${next.title}`;
          const body = (
            <>
              <div className="relative h-[92px] w-[140px] shrink-0 overflow-hidden rounded-2xl sm:h-[108px] sm:w-[172px]" style={{ background: bg }}>
                <div className="absolute inset-0 bg-gradient-to-tr from-black/80 via-black/30 to-transparent" />
                <span aria-hidden className="mm-numeral absolute bottom-1.5 left-3 text-[52px] sm:text-[64px]">{String(index).padStart(2, "0")}</span>
              </div>
              <div className="min-w-0 flex-[999_1_220px] space-y-1.5">
                <p className="type-eyebrow">Módulo {String(index).padStart(2, "0")} · {m.lessons.length} {m.lessons.length === 1 ? "aula" : "aulas"}</p>
                <p className="font-display text-lg leading-tight tracking-tight text-foreground sm:text-xl">{m.title}</p>
                <p className="line-clamp-1 text-xs text-muted-foreground sm:text-sm">{nextLabel}</p>
              </div>
              <div className="flex flex-[1_1_180px] items-center justify-end gap-4">
                <div className="w-full max-w-[160px]">
                  <div className="mb-1.5 flex justify-between text-[11px] text-muted-foreground">
                    <span>{completed}/{m.lessons.length}</span>
                    <span className="font-semibold text-primary">{pct}%</span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <span className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition " + (finished ? "bg-primary/15 text-primary" : "bg-surface-2 text-foreground group-hover:bg-primary group-hover:text-primary-foreground")}>
                  {!openable ? <Lock className="h-4 w-4" /> : finished ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
                </span>
              </div>
            </>
          );
          const cls = "group flex flex-wrap items-center gap-4 rounded-3xl bg-surface-1 p-3 ring-1 ring-border transition hover:ring-[color:var(--hairline)] sm:gap-6 sm:p-3.5 sm:pr-5";
          return openable ? (
            <Link key={m.id} to="/academia/$courseId/$lessonId" params={{ courseId: course.id, lessonId: next.id }} className={cls}>{body}</Link>
          ) : (
            <div key={m.id} className={cls}>{body}</div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-end justify-end gap-3 px-1 empty:hidden">
        {!openable && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" /> {formatCourseRelease(course) ?? "Em breve"}
          </span>
        )}
      </div>
      <div className="relative">
      <button type="button" aria-label="Anterior" onClick={() => scroller.current?.scrollBy({ left: -(scroller.current.clientWidth * 0.8), behavior: "smooth" })} className="absolute -left-3 top-[38%] z-10 hidden h-10 w-10 items-center justify-center rounded-full bg-surface-1 text-foreground ring-1 ring-border shadow-lg hover:ring-primary/60 sm:flex"><ChevronLeft className="h-4 w-4" /></button>
      <button type="button" aria-label="Seguinte" onClick={() => scroller.current?.scrollBy({ left: scroller.current.clientWidth * 0.8, behavior: "smooth" })} className="absolute -right-3 top-[38%] z-10 hidden h-10 w-10 items-center justify-center rounded-full bg-surface-1 text-foreground ring-1 ring-border shadow-lg hover:ring-primary/60 sm:flex"><ChevronRight className="h-4 w-4" /></button>
      <div ref={scroller} className={"flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden " + (openable ? "" : "opacity-60")}>
        {cardsOf.map(({ m, index, completed, next, pct, bg, finished }) => {
          const body = (
            <>
              <div className="relative aspect-[3/4] overflow-hidden rounded-2xl ring-1 ring-border transition duration-500 group-hover:ring-[color:var(--hairline)] group-hover:shadow-[0_28px_70px_-30px_oklch(0.82_0.13_82_/_0.45)]" style={{ background: bg }}>
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" />
                <div className="absolute inset-x-4 top-4 flex items-center justify-between">
                  <span className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/80">Módulo</span>
                  {finished ? (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-label="Módulo concluído">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition group-hover:opacity-100">
                      {openable ? <Play className="ml-0.5 h-3.5 w-3.5 fill-current" /> : <Lock className="h-3.5 w-3.5" />}
                    </span>
                  )}
                </div>
                <span aria-hidden className="mm-numeral absolute bottom-7 left-4 text-[72px] sm:text-[84px]">{String(index).padStart(2, "0")}</span>
                <div className="absolute inset-x-4 bottom-4 h-[3px] overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <div className="space-y-1 px-0.5 pt-3">
                <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground">{m.title}</p>
                <p className="line-clamp-1 text-xs text-muted-foreground">
                  {finished
                    ? `${m.lessons.length} aulas · concluído`
                    : completed > 0
                      ? `${completed} de ${m.lessons.length} aulas · a seguir: ${next.title}`
                      : `${m.lessons.length} ${m.lessons.length === 1 ? "aula" : "aulas"}`}
                </p>
              </div>
            </>
          );
          const cls = "group flex w-[46%] shrink-0 snap-start flex-col sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-4rem)/5)]";
          return openable ? (
            <Link key={m.id} to="/academia/$courseId/$lessonId" params={{ courseId: course.id, lessonId: next.id }} className={cls} aria-label={`Módulo ${index}: ${m.title}`}>{body}</Link>
          ) : (
            <div key={m.id} className={cls}>{body}</div>
          );
        })}
      </div>
      </div>
    </div>
  );
}

/** Módulos do produto ativo — usado na página inicial. */
export function ActiveProductModules() {
  // Os cursos criados no admin chegam depois: sem isto a lista ficava vazia
  // ("Conteúdos a chegar em breve") até a página ser aberta de novo.
  useAdminOverridesVersion();
  const [active, setActive] = useActiveProduct();
  const { progress, loaded } = useUserProgress();
  const { canOpen } = useCourseAccess();
  const { ready, isUnlocked, isGated, gate } = useClubProducts();
  if (!loaded || !ready) return null;
  const product = clubProduct(active);
  const list = sortCatalog(allCourses.filter((c) => productOfCourse(c) === active));
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <div>
          <p className="type-eyebrow text-primary">Academia · {product.name}</p>
          <h2 className="type-section mt-1.5 text-foreground">Os teus módulos</h2>
        </div>
        <Link to="/academia" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline">
          Ver tudo <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      {!isUnlocked(active) ? (
        <a href={`/pagar/${product.checkoutCode}`} className="surface-card flex items-center gap-3 p-5 text-sm text-foreground hover:border-primary/50">
          <Lock className="h-4 w-4 text-primary" /> {product.name} está trancado · Desbloquear por {product.priceEur} €
        </a>
      ) : isGated(active) ? (
        <Link to="/academia" onClick={() => setActive(GATE_PRODUCT)} className="surface-card flex items-center gap-3 p-5 text-sm text-foreground hover:border-primary/50">
          <Lock className="h-4 w-4 shrink-0 text-primary" />
          <span>{product.name} abre quando concluíres o {clubProduct(GATE_PRODUCT).name} ({gate.lessonsDone}/{gate.lessonsTotal} aulas).</span>
        </Link>
      ) : list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-1 px-6 py-8 text-center text-sm text-muted-foreground">Conteúdos a chegar em breve.</p>
      ) : (
        list.map((c) => <CourseModules key={c.id} course={c} progress={progress} openable={canOpen(c)} query="" />)
      )}
    </section>
  );
}
