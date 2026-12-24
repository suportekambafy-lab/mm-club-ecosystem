/** Primeira aula do módulo por concluir, sem contar a aula aberta. */
export function firstPendingLesson<T extends { id: string }>(
  lessons: readonly T[],
  completedIds: ReadonlySet<string>,
  currentLessonId: string,
): T | null {
  return lessons.find((l) => l.id !== currentLessonId && !completedIds.has(l.id)) ?? null;
}
