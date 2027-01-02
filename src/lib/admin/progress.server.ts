/**
 * Progresso dos alunos — admin only, server only.
 * Lê `lesson_progress` com a service role e cruza com o catálogo efetivo
 * (cursos estáticos + edições do admin).
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadEffectiveCourses } from "@/lib/jade-catalog.server";
import { parseDurationToMinutes } from "@/lib/course-duration";
import type { Course } from "@/data/types";
import { normEmail } from "./progress-search";
import type {
  CourseAggregate,
  ProgressOverview,
  StudentCourseProgress,
  StudentProgressRow,
} from "./progress-types";

const DAY = 86_400_000;
const PAGE = 1000;

/** O Supabase devolve no máximo 1000 linhas: lê sempre todas as páginas. */
async function readAll<T>(
  fetch: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 500_000; from += PAGE) {
    const { data, error } = await fetch(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

type Account = {
  id: string;
  email?: string | null;
  phone?: string | null;
  last_sign_in_at?: string | null;
};

async function readAccounts(): Promise<Account[]> {
  const out: Account[] = [];
  for (let page = 1; page <= 200; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(error.message);
    out.push(...data.users);
    if (data.users.length < PAGE) break;
  }
  return out;
}

type FlatLesson = { id: string; title: string; index: number; seconds: number };

function flattenLessons(course: Course): FlatLesson[] {
  const out: FlatLesson[] = [];
  for (const mod of course.modules ?? []) {
    for (const lesson of mod.lessons ?? []) {
      out.push({
        id: lesson.id,
        title: lesson.title,
        index: out.length + 1,
        seconds: parseDurationToMinutes(lesson.duration) * 60,
      });
    }
  }
  return out;
}

export async function collectProgressOverview(): Promise<ProgressOverview> {
  const courses = await loadEffectiveCourses();
  const lessonsByCourse = new Map<string, FlatLesson[]>();
  const courseTitle = new Map<string, string>();
  for (const c of courses) {
    lessonsByCourse.set(c.id, flattenLessons(c));
    courseTitle.set(c.id, c.title);
  }
  const catalogLessons = [...lessonsByCourse.values()].reduce((n, l) => n + l.length, 0);

  type ProgressRow = {
    user_id: string;
    course_id: string;
    lesson_id: string;
    completed: boolean;
    progress_seconds: number;
    last_watched_at: string;
    created_at: string;
  };
  type Payment = {
    email: string | null;
    name: string | null;
    phone: string | null;
    paid_at: string | null;
    created_at: string;
  };

  const [rows, profiles, accounts, payments, activity] = await Promise.all([
    readAll<ProgressRow>((f, t) =>
      supabaseAdmin
        .from("lesson_progress")
        .select(
          "user_id, course_id, lesson_id, completed, progress_seconds, last_watched_at, created_at",
        )
        .order("id")
        .range(f, t),
    ),
    readAll<{ id: string; display_name: string | null; avatar_url: string | null }>((f, t) =>
      supabaseAdmin.from("profiles").select("id, display_name, avatar_url").order("id").range(f, t),
    ),
    readAccounts(),
    readAll<Payment>((f, t) =>
      supabaseAdmin
        .from("mmpay_payments")
        .select("email, name, phone, paid_at, created_at")
        .eq("status", "paid")
        .order("id")
        .range(f, t),
    ),
    readAll<{ user_id: string; day: string; minutes: number }>((f, t) =>
      supabaseAdmin
        .from("learning_activity")
        .select("user_id, day, minutes")
        .order("user_id")
        .order("day")
        .range(f, t),
    ),
  ]);

  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const accountEmails = new Set(accounts.map((a) => normEmail(a.email)).filter(Boolean));

  type Buyer = {
    name: string | null;
    phones: string[];
    purchasedAt: string | null;
  };
  const buyerByEmail = new Map<string, Buyer>();
  for (const p of payments) {
    const email = normEmail(p.email);
    if (!email) continue;
    const b = buyerByEmail.get(email) ?? {
      name: null,
      phones: [],
      purchasedAt: null,
    };
    buyerByEmail.set(email, b);
    b.name ??= p.name?.trim() || null;
    if (p.phone && !b.phones.includes(p.phone)) b.phones.push(p.phone);
    const at = p.paid_at ?? p.created_at;
    if (!b.purchasedAt || at > b.purchasedAt) b.purchasedAt = at;
  }

  const studyByUser = new Map<string, { minutes: number; days: number }>();
  for (const a of activity) {
    const s = studyByUser.get(a.user_id) ?? { minutes: 0, days: 0 };
    studyByUser.set(a.user_id, s);
    // Entrar na app já regista 1 minuto por dia (markDailyVisit), mesmo sem ver
    // vídeos: descontamos esse minuto para não parecer que assistiu a aulas.
    if (a.minutes > 1) {
      s.minutes += a.minutes - 1;
      s.days += 1;
    }
  }

  /** Quem é a pessoa: conta, compra e tempo de estudo. */
  const identity = (userId: string) => {
    const account = accountById.get(userId);
    const buyer = buyerByEmail.get(normEmail(account?.email));
    const profile = profileById.get(userId);
    return {
      userId,
      name: profile?.display_name?.trim() || buyer?.name || account?.email || "Aluno",
      avatarUrl: profile?.avatar_url ?? null,
      email: account?.email ?? null,
      phones: [...(buyer?.phones ?? []), ...(account?.phone ? [account.phone] : [])],
      hasAccount: true,
      lastSignInAt: account?.last_sign_in_at ?? null,
      purchasedAt: buyer?.purchasedAt ?? null,
      studyMinutes: studyByUser.get(userId)?.minutes ?? 0,
      studyDays: studyByUser.get(userId)?.days ?? 0,
    };
  };

  // user -> course -> lesson rows
  const byUser = new Map<string, Map<string, typeof rows>>();
  for (const r of rows) {
    const perUser = byUser.get(r.user_id) ?? new Map<string, typeof rows>();
    byUser.set(r.user_id, perUser);
    const list = perUser.get(r.course_id) ?? [];
    list.push(r);
    perUser.set(r.course_id, list);
  }

  const students: StudentProgressRow[] = [];
  const aggregate = new Map<string, CourseAggregate>();

  for (const [userId, perUser] of byUser) {
    const courseRows: StudentCourseProgress[] = [];
    let totalCompleted = 0;
    let totalStarted = 0;
    let watchedSeconds = 0;
    let lastActivityAt: string | null = null;
    let weightedDone = 0;
    let weightedTotal = 0;

    for (const [courseId, lessonRows] of perUser) {
      const flat = lessonsByCourse.get(courseId) ?? [];
      const known = new Set(flat.map((l) => l.id));
      // Aulas que já saíram do curso continuam no histórico do aluno, mas não
      // contam para a percentagem do curso atual.
      const relevant = lessonRows;

      const completedIds = new Set(
        relevant
          .filter((r) => r.completed && (known.size === 0 || known.has(r.lesson_id)))
          .map((r) => r.lesson_id),
      );
      const secondsById = new Map(relevant.map((r) => [r.lesson_id, r.progress_seconds ?? 0]));
      const courseWatched = relevant.reduce((n, r) => n + (r.progress_seconds ?? 0), 0);
      const total = flat.length || relevant.length;

      let last: (typeof relevant)[number] | null = null;
      for (const r of relevant) {
        if (!last || r.last_watched_at > last.last_watched_at) last = r;
      }
      const currentFlat = flat.find((l) => l.id === last?.lesson_id) ?? null;
      const nextFlat = flat.find((l) => !completedIds.has(l.id)) ?? null;

      const percent = total > 0 ? Math.round((completedIds.size / total) * 100) : 0;
      const entry: StudentCourseProgress = {
        courseId,
        courseTitle: courseTitle.get(courseId) ?? courseId,
        totalLessons: total,
        completedLessons: completedIds.size,
        startedLessons: relevant.length,
        percent,
        watchedSeconds: courseWatched,
        lastWatchedAt: last?.last_watched_at ?? null,
        currentLessonId: last?.lesson_id ?? null,
        currentLessonTitle: currentFlat?.title ?? null,
        currentLessonIndex: currentFlat?.index ?? null,
        currentLessonSeconds: secondsById.get(last?.lesson_id ?? "") ?? 0,
        nextLessonTitle: nextFlat?.title ?? null,
        nextLessonIndex: nextFlat?.index ?? null,
        finished: total > 0 && completedIds.size >= total,
      };
      courseRows.push(entry);

      totalCompleted += completedIds.size;
      totalStarted += relevant.length;
      watchedSeconds += courseWatched;
      weightedDone += completedIds.size;
      weightedTotal += total;
      if (entry.lastWatchedAt && (!lastActivityAt || entry.lastWatchedAt > lastActivityAt)) {
        lastActivityAt = entry.lastWatchedAt;
      }

      const agg =
        aggregate.get(courseId) ??
        ({
          courseId,
          courseTitle: entry.courseTitle,
          totalLessons: total,
          students: 0,
          finishers: 0,
          avgPercent: 0,
          completions: 0,
          lastActivityAt: null,
        } satisfies CourseAggregate);
      agg.students += 1;
      agg.completions += completedIds.size;
      if (entry.finished) agg.finishers += 1;
      agg.avgPercent += percent;
      if (
        entry.lastWatchedAt &&
        (!agg.lastActivityAt || entry.lastWatchedAt > agg.lastActivityAt)
      ) {
        agg.lastActivityAt = entry.lastWatchedAt;
      }
      aggregate.set(courseId, agg);
    }

    if (courseRows.length === 0) continue;
    courseRows.sort((a, b) => (b.lastWatchedAt ?? "").localeCompare(a.lastWatchedAt ?? ""));
    const active = courseRows[0];

    let firstActivityAt: string | null = null;
    for (const list of perUser.values()) {
      for (const r of list) {
        if (!firstActivityAt || r.created_at < firstActivityAt) firstActivityAt = r.created_at;
      }
    }

    const who = identity(userId);
    students.push({
      ...who,
      firstActivityAt,
      totalCompleted,
      totalStarted,
      // Ao concluir uma aula a posição volta a 0, por isso a soma das posições
      // fica abaixo do real: usamos os minutos registados quando são maiores.
      watchedSeconds: Math.max(watchedSeconds, who.studyMinutes * 60),
      coursesStarted: courseRows.length,
      coursesFinished: courseRows.filter((c) => c.finished).length,
      overallPercent: weightedTotal > 0 ? Math.round((weightedDone / weightedTotal) * 100) : 0,
      lastActivityAt,
      activeCourseTitle: active?.courseTitle ?? null,
      activeLessonTitle: active?.currentLessonTitle ?? null,
      courses: courseRows,
    });
  }

  students.sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""));

  const now = Date.now();
  const activeSince = (days: number) =>
    students.filter(
      (s) => s.lastActivityAt && now - new Date(s.lastActivityAt).getTime() <= days * DAY,
    ).length;

  // Sem isto, quem comprou e ainda não abriu aulas não aparecia na pesquisa.
  const empty = {
    firstActivityAt: null,
    totalCompleted: 0,
    totalStarted: 0,
    watchedSeconds: 0,
    coursesStarted: 0,
    coursesFinished: 0,
    overallPercent: 0,
    lastActivityAt: null,
    activeCourseTitle: null,
    activeLessonTitle: null,
    courses: [],
  };
  const withoutLessons: StudentProgressRow[] = accounts
    .filter((a) => !byUser.has(a.id))
    .map((a) => ({ ...empty, ...identity(a.id) }));
  for (const [email, b] of buyerByEmail) {
    if (accountEmails.has(email)) continue;
    withoutLessons.push({
      ...empty,
      userId: `compra:${email}`,
      name: b.name ?? email,
      avatarUrl: null,
      email,
      phones: b.phones,
      hasAccount: false,
      lastSignInAt: null,
      purchasedAt: b.purchasedAt,
      studyMinutes: 0,
      studyDays: 0,
    });
  }
  withoutLessons.sort((a, b) => (b.purchasedAt ?? "").localeCompare(a.purchasedAt ?? ""));

  const courseList = [...aggregate.values()].map((c) => ({
    ...c,
    avgPercent: c.students > 0 ? Math.round(c.avgPercent / c.students) : 0,
  }));
  courseList.sort((a, b) => b.students - a.students);

  // ---- Evolução diária (últimos 30 dias) ----
  const WINDOW_DAYS = 30;
  const dayKeys: string[] = [];
  for (let i = WINDOW_DAYS - 1; i >= 0; i -= 1) {
    dayKeys.push(new Date(now - i * DAY).toISOString().slice(0, 10));
  }
  const dayIndex = new Set(dayKeys);

  type Bucket = { users: Set<string>; completed: number; seconds: number };
  const emptySeries = () => new Map<string, Bucket>();
  const globalSeries = emptySeries();
  const perCourseSeries = new Map<string, Map<string, Bucket>>();

  const touch = (series: Map<string, Bucket>, day: string) => {
    const b = series.get(day) ?? { users: new Set<string>(), completed: 0, seconds: 0 };
    series.set(day, b);
    return b;
  };

  for (const r of rows) {
    if (!r.last_watched_at) continue;
    const day = r.last_watched_at.slice(0, 10);
    if (!dayIndex.has(day)) continue;
    const g = touch(globalSeries, day);
    g.users.add(r.user_id);
    if (r.completed) g.completed += 1;
    g.seconds += r.progress_seconds ?? 0;

    const cs = perCourseSeries.get(r.course_id) ?? emptySeries();
    perCourseSeries.set(r.course_id, cs);
    const c = touch(cs, day);
    c.users.add(r.user_id);
    if (r.completed) c.completed += 1;
    c.seconds += r.progress_seconds ?? 0;
  }

  const toPoints = (series: Map<string, Bucket>) =>
    dayKeys.map((date) => {
      const b = series.get(date);
      return {
        date,
        activeStudents: b?.users.size ?? 0,
        lessonsCompleted: b?.completed ?? 0,
        watchedHours: b ? Math.round(((b.seconds ?? 0) / 3600) * 10) / 10 : 0,
      };
    });

  const timelineByCourse = courseList.map((c) => ({
    courseId: c.courseId,
    courseTitle: c.courseTitle,
    points: toPoints(perCourseSeries.get(c.courseId) ?? emptySeries()),
  }));

  return {
    timeline: toPoints(globalSeries),
    timelineByCourse,
    generatedAt: new Date().toISOString(),
    totalStudents: students.length,
    activeLast7Days: activeSince(7),
    activeLast30Days: activeSince(30),
    totalCompletions: students.reduce((n, s) => n + s.totalCompleted, 0),
    totalWatchedSeconds: students.reduce((n, s) => n + s.watchedSeconds, 0),
    catalogLessons,
    students: [...students, ...withoutLessons],
    courses: courseList,
  };
}

/** Detalhe aula-a-aula de um aluno num curso (para o drill-down do admin). */
export async function collectStudentCourseLessons(
  userId: string,
  courseId: string,
): Promise<import("./progress-types").LessonDetailRow[]> {
  const courses = await loadEffectiveCourses();
  const course = courses.find((c) => c.id === courseId);
  const flat = course ? flattenLessons(course) : [];

  const { data, error } = await supabaseAdmin
    .from("lesson_progress")
    .select("lesson_id, completed, progress_seconds, last_watched_at, created_at")
    .eq("user_id", userId)
    .eq("course_id", courseId);
  if (error) throw new Error(error.message);

  const byLesson = new Map((data ?? []).map((r) => [r.lesson_id, r]));

  const known = new Set(flat.map((l) => l.id));
  const removed = (data ?? [])
    .filter((r) => !known.has(r.lesson_id))
    .map((r, i) => ({
      id: r.lesson_id,
      title: flat.length ? "Aula que já não está no curso" : r.lesson_id,
      index: flat.length + i + 1,
      seconds: 0,
    }));
  const base = [...flat, ...removed];

  return base.map((l) => {
    const r = byLesson.get(l.id);
    const total = l.seconds || 0;
    const watched = r?.progress_seconds ?? 0;
    return {
      lessonId: l.id,
      title: l.title,
      index: l.index,
      durationSeconds: total,
      watchedSeconds: watched,
      completed: Boolean(r?.completed),
      percent: r?.completed
        ? 100
        : total > 0
          ? Math.min(99, Math.round((watched / total) * 100))
          : watched > 0
            ? 1
            : 0,
      firstWatchedAt: r?.created_at ?? null,
      lastWatchedAt: r?.last_watched_at ?? null,
    };
  });
}
