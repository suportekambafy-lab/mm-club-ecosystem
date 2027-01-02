import { describe, expect, it, vi } from "vitest";

const { tables, users } = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  users: [] as Record<string, unknown>[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let rows = tables[table] ?? [];
      const q = {
        select: () => q,
        order: () => q,
        eq: (k: string, v: unknown) => {
          rows = rows.filter((r) => r[k] === v);
          return q;
        },
        // O Supabase nunca devolve mais de 1000 linhas.
        range: async (f: number, t: number) => ({
          data: rows.slice(f, Math.min(t + 1, f + 1000)),
          error: null,
        }),
        then: (ok: (v: unknown) => unknown) => ok({ data: rows, error: null }),
      };
      return q;
    },
    auth: {
      admin: {
        listUsers: async ({ page, perPage }: { page: number; perPage: number }) => ({
          data: { users: users.slice((page - 1) * perPage, page * perPage) },
          error: null,
        }),
      },
    },
  },
}));
vi.mock("@/lib/jade-catalog.server", () => ({
  loadEffectiveCourses: async () => [
    {
      id: "c1",
      title: "E-commerce",
      modules: [
        {
          id: "m1",
          title: "M1",
          lessons: [
            { id: "a1", title: "Aula 1", duration: "10:00" },
            { id: "a2", title: "Aula 2", duration: "10:00" },
          ],
        },
      ],
    },
  ],
}));

import { collectProgressOverview, collectStudentCourseLessons } from "./progress.server";

const row = (user_id: string, lesson_id: string, completed: boolean, progress_seconds: number) => ({
  user_id,
  course_id: "c1",
  lesson_id,
  completed,
  progress_seconds,
  created_at: "2026-12-10T10:00:00Z",
  last_watched_at: "2026-12-12T10:00:00Z",
});
const pay = (email: string, amount_cents: number, status = "paid") => ({
  email,
  name: `Nome ${email}`,
  phone: "+351912345678",
  amount_cents,
  status,
  paid_at: "2026-12-09T10:00:00Z",
  created_at: "2026-12-09T10:00:00Z",
});

describe("progresso dos alunos", () => {
  it("mostra compradores por email, com e sem aulas vistas", async () => {
    users.push(
      ...Array.from({ length: 1000 }, (_, i) => ({ id: `x${i}`, email: `x${i}@x.pt` })),
      { id: "ana", email: "ana@x.pt", last_sign_in_at: "2026-12-10T09:00:00Z" },
      { id: "rui", email: "rui@x.pt", last_sign_in_at: null },
    );
    tables.profiles = [{ id: "ana", display_name: "", avatar_url: null }];
    tables.lesson_progress = [row("ana", "a1", true, 0), row("ana", "antiga", true, 0)];
    tables.learning_activity = [
      { user_id: "ana", day: "2026-12-10", minutes: 13 },
      { user_id: "x1", day: "2026-12-10", minutes: 1 },
    ];
    tables.mmpay_payments = [
      pay(" Ana@X.pt", 49700),
      pay("rui@x.pt", 49700),
      pay("semconta@x.pt", 49700),
      pay("sinal@x.pt", 5000),
      pay("falhou@x.pt", 49700, "failed"),
    ];

    const out = await collectProgressOverview();
    const find = (email: string) => out.students.find((s) => s.email === email);

    expect(find("ana@x.pt")).toMatchObject({
      name: "Nome  Ana@X.pt",
      totalStarted: 2,
      totalCompleted: 1,
      overallPercent: 50,
      watchedSeconds: 720,
      purchasedAt: "2026-12-09T10:00:00Z",
      firstActivityAt: "2026-12-10T10:00:00Z",
    });
    expect(find("rui@x.pt")).toMatchObject({ hasAccount: true, totalStarted: 0, courses: [] });
    // Só entrou na app: o minuto da visita não é tempo de vídeo.
    expect(find("x1@x.pt")).toMatchObject({ studyMinutes: 0, studyDays: 0 });
    expect(find("semconta@x.pt")).toMatchObject({ hasAccount: false });
    expect(find("sinal@x.pt")).toMatchObject({ hasAccount: false });
    expect(find("falhou@x.pt")).toBeUndefined();
    // Os totais do topo continuam a contar só quem abriu aulas.
    expect(out.totalStudents).toBe(1);
  });

  it("guarda no detalhe as aulas que já saíram do curso", async () => {
    const lessons = await collectStudentCourseLessons("ana", "c1");
    expect(lessons.map((l) => [l.lessonId, l.completed])).toEqual([
      ["a1", true],
      ["a2", false],
      ["antiga", true],
    ]);
  });
});
