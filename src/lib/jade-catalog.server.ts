import { courses as staticCourses } from "@/data/courses";
import type { Course, Module } from "@/data/types";

/**
 * Catálogo efetivo: cursos estáticos + cursos/edições feitos no admin
 * (guardados na linha `admin_overrides` com id "courses").
 */
export async function loadEffectiveCourses(): Promise<Course[]> {
  const base: Course[] = staticCourses.map((c) => ({ ...c }));
  const byId = new Map<string, Course>(base.map((c) => [c.id, c]));

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("admin_overrides")
      .select("data")
      .eq("id", "courses")
      .maybeSingle();
    const ov = (data?.data ?? {}) as {
      courses?: Record<string, Partial<Course>>;
      modulesByCourse?: Record<string, Module[]>;
      newCourses?: Course[];
    };

    for (const custom of ov.newCourses ?? []) {
      if (!custom?.id || byId.has(custom.id)) continue;
      const copy = { ...custom } as Course;
      byId.set(copy.id, copy);
      base.push(copy);
    }

    for (const [id, patch] of Object.entries(ov.courses ?? {})) {
      const c = byId.get(id);
      if (c && patch) Object.assign(c, patch);
    }

    for (const [id, mods] of Object.entries(ov.modulesByCourse ?? {})) {
      const c = byId.get(id);
      if (c && Array.isArray(mods)) {
        c.modules = mods;
        c.lessonsCount = mods.reduce((s, m) => s + (m.lessons?.length ?? 0), 0);
      }
    }
  } catch {
    // sem acesso às overrides: usa o catálogo estático
  }

  return base;
}

export function buildCatalogOutline(courses: Course[]): string {
  const lines: string[] = [];
  lines.push(`\n\nCURSOS DISPONÍVEIS (${courses.length}): ${courses.map((c) => c.title).join(", ")}\n`);
  for (const course of courses) {
    lines.push(
      `### ${course.title} (id: ${course.id}) — ${course.lessonsCount ?? 0} aulas · ${course.duration ?? "—"}`,
    );
    if (course.tagline) lines.push(course.tagline);
    let n = 0;
    for (const mod of course.modules ?? []) {
      lines.push(`- Módulo: ${mod.title}`);
      for (const lesson of mod.lessons ?? []) {
        n += 1;
        lines.push(
          `  - Aula ${n}: ${lesson.title} (${lesson.duration ?? "—"}) → /academia/${course.id}/${lesson.id}`,
        );
      }
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function courseTitles(courses: Course[]): string {
  return courses.map((c) => c.title).join(", ");
}

/**
 * Detecta referências ambíguas a aulas/módulos sem curso identificado no
 * histórico da conversa (ex.: "o que fala a aula 5?").
 */
export function detectAmbiguousLessonReference(
  lastUserText: string,
  conversationText: string,
  courses: Course[],
): string | null {
  const ref = /\b(aula|aulas|m[oó]dulo|m[oó]dulos|v[ií]deo)\s*(n[.º°]?\s*)?\d+/i.test(lastUserText);
  if (!ref) return null;
  const haystack = conversationText.toLowerCase();
  const mentioned = courses.filter((c) => {
    const title = c.title.toLowerCase();
    return haystack.includes(title) || haystack.includes(c.id.toLowerCase());
  });
  // "Marca Milionária" está contido em "Marca Milionária Legacy": quando o
  // título maior aparece, o menor não conta como outro curso referido.
  const distinct = mentioned.filter(
    (c) =>
      !mentioned.some(
        (o) => o !== c && o.title.length > c.title.length && o.title.toLowerCase().includes(c.title.toLowerCase()),
      ),
  );
  if (distinct.length === 1) return null;
  return courses.map((c) => `[[${c.title}]]`).join("\n");
}

/**
 * Rótulo legível de um excerto de aula: "Curso · Módulo · Aula (/academia/…)".
 * Usa o catálogo efetivo porque as transcrições nem sempre têm course_title.
 */
export function describeLessonRef(
  courses: Course[],
  ref: { course_id?: string | null; lesson_id?: string | null; course_title?: string | null; lesson_title?: string | null },
): string {
  const course = courses.find((c) => c.id === ref.course_id);
  let moduleTitle: string | null = null;
  let lessonTitle: string | null = null;
  for (const mod of course?.modules ?? []) {
    const lesson = mod.lessons?.find((l) => l.id === ref.lesson_id);
    if (lesson) {
      moduleTitle = mod.title?.trim() || null;
      lessonTitle = lesson.title?.trim() || null;
      break;
    }
  }
  const parts = [
    course?.title ?? ref.course_title ?? ref.course_id ?? null,
    moduleTitle ? `Módulo ${moduleTitle}` : null,
    lessonTitle ?? ref.lesson_title ?? null,
  ].filter(Boolean);
  const label = parts.join(" · ") || "Aula";
  return course && lessonTitle ? `${label} (/academia/${course.id}/${ref.lesson_id})` : label;
}

export type LessonRef = {
  courseId: string;
  courseTitle: string;
  moduleTitle: string | null;
  lessonId: string;
  lessonTitle: string;
};

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Aulas citadas pelo nome na mensagem (ex.: o botão "Resumo da aula" envia
 * «Psicologia dos criativos» … curso «Marca Milionária Legacy»). Títulos
 * genéricos ("AULA 1") só contam quando o curso também é referido.
 */
export function findReferencedLessons(courses: Course[], text: string, max = 2): LessonRef[] {
  const hay = norm(text);
  if (!hay) return [];
  // Cursos referidos: o título mais comprido ganha ("Marca Milionária Legacy"
  // contém "Marca Milionária").
  const mentioned = courses
    .filter((c) => c.title && hay.includes(norm(c.title)))
    .sort((a, b) => b.title.length - a.title.length);
  const preferred = mentioned[0]?.id ?? null;
  const found: Array<LessonRef & { score: number }> = [];
  for (const course of courses) {
    for (const mod of course.modules ?? []) {
      for (const lesson of mod.lessons ?? []) {
        const title = norm(lesson.title ?? "");
        if (!title) continue;
        const generic = title.length < 8 || /^aula\s*\d+$/.test(title);
        if (generic && course.id !== preferred) continue;
        if (!hay.includes(title)) continue;
        let score = title.length;
        if (course.id === preferred) score += 1000;
        found.push({
          courseId: course.id,
          courseTitle: course.title,
          moduleTitle: mod.title?.trim() || null,
          lessonId: lesson.id,
          lessonTitle: lesson.title.trim(),
          score,
        });
      }
    }
  }
  found.sort((a, b) => b.score - a.score);
  return found.slice(0, max).map(({ score: _s, ...r }) => r);
}
