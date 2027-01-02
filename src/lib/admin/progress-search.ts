/**
 * Pesquisa e estado de estudo no painel "Progresso dos alunos".
 * Pedido do victor (02/01/2027): procurar pelo email de quem comprou e ver o que
 * já assistiu, para decidir pedidos de reembolso.
 */
import { phoneDigitsOf, phoneMatches } from "@/lib/commercial/sale-search";
import type { StudentProgressRow } from "./progress-types";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export const normEmail = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

type Searchable = Pick<StudentProgressRow, "name" | "email" | "phones" | "courses">;

export function matchesStudent(student: Searchable, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const text = [student.name, student.email ?? "", ...student.courses.map((c) => c.courseTitle)];
  if (text.some((t) => fold(t).includes(q))) return true;
  const digits = phoneDigitsOf(query);
  return digits !== null && student.phones.some((p) => phoneMatches(p, digits));
}

export type StudyState = "watched" | "opened" | "never_signed_in" | "no_account";

/** "opened" = entrou na conta mas não há nenhuma aula registada. */
export function studyState(
  s: Pick<StudentProgressRow, "totalStarted" | "lastSignInAt" | "hasAccount">,
): StudyState {
  if (s.totalStarted > 0) return "watched";
  if (!s.hasAccount) return "no_account";
  return s.lastSignInAt ? "opened" : "never_signed_in";
}

export const STUDY_STATE_LABEL: Record<StudyState, string> = {
  watched: "Já abriu aulas",
  opened: "Entrou na conta, sem aulas registadas",
  never_signed_in: "Ainda não entrou na conta",
  no_account: "Pagou, mas não há conta com este email",
};
