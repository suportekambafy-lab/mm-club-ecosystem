/** Types shared between the admin progress server layer and the UI. */

export interface StudentCourseProgress {
  courseId: string;
  courseTitle: string;
  totalLessons: number;
  completedLessons: number;
  startedLessons: number;
  percent: number; // 0..100
  watchedSeconds: number;
  lastWatchedAt: string | null;
  /** Aula onde o aluno está (última tocada). */
  currentLessonId: string | null;
  currentLessonTitle: string | null;
  currentLessonIndex: number | null; // 1-based
  currentLessonSeconds: number;
  /** Próxima aula não concluída, na ordem do curso. */
  nextLessonTitle: string | null;
  nextLessonIndex: number | null;
  finished: boolean;
}

export interface StudentProgressRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** Email da conta (ou da compra, se ainda não houver conta). */
  email: string | null;
  phones: string[];
  hasAccount: boolean;
  lastSignInAt: string | null;
  /** Compra MMpay mais recente com este email. */
  purchasedAt: string | null;
  /** Primeira vez que abriu uma aula. */
  firstActivityAt: string | null;
  /** Minutos de vídeo (sem o minuto da visita diária) e em quantos dias diferentes. */
  studyMinutes: number;
  studyDays: number;
  totalCompleted: number;
  totalStarted: number;
  watchedSeconds: number;
  coursesStarted: number;
  coursesFinished: number;
  overallPercent: number; // média ponderada por aulas do catálogo iniciado
  lastActivityAt: string | null;
  activeCourseTitle: string | null;
  activeLessonTitle: string | null;
  courses: StudentCourseProgress[];
}

export interface CourseAggregate {
  courseId: string;
  courseTitle: string;
  totalLessons: number;
  students: number;
  finishers: number;
  avgPercent: number;
  completions: number;
  lastActivityAt: string | null;
}

/** Ponto diário de atividade (global ou de um curso). */
export interface ProgressTimelinePoint {
  date: string; // YYYY-MM-DD
  activeStudents: number;
  lessonsCompleted: number;
  watchedHours: number;
}

export interface CourseTimeline {
  courseId: string;
  courseTitle: string;
  points: ProgressTimelinePoint[];
}

export interface ProgressOverview {
  generatedAt: string;
  totalStudents: number;
  activeLast7Days: number;
  activeLast30Days: number;
  totalCompletions: number;
  totalWatchedSeconds: number;
  catalogLessons: number;
  /** Todos: com aulas vistas, sem aulas vistas e compradores ainda sem conta. */
  students: StudentProgressRow[];
  courses: CourseAggregate[];
  /** Últimos 30 dias, agregado global. */
  timeline: ProgressTimelinePoint[];
  /** Últimos 30 dias, por curso. */
  timelineByCourse: CourseTimeline[];
}

/** Detalhe de uma aula para o drill-down (aluno + curso). */
export interface LessonDetailRow {
  lessonId: string;
  title: string;
  index: number;
  durationSeconds: number;
  watchedSeconds: number;
  completed: boolean;
  percent: number;
  firstWatchedAt: string | null;
  lastWatchedAt: string | null;
}
