import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Aulas concluídas de um curso. Volta a ler quando `refreshKey` muda.
 * Devolve null enquanto não se sabe (a carregar ou falha de rede).
 */
export function useCompletedLessons(courseId: string, enabled: boolean, refreshKey: string) {
  const [state, setState] = useState<{ courseId: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void (async () => {
      const { data: s } = await supabase.auth.getSession();
      const userId = s.session?.user?.id;
      if (!userId) return;
      const { data, error } = await supabase
        .from("lesson_progress")
        .select("lesson_id")
        .eq("user_id", userId)
        .eq("course_id", courseId)
        .eq("completed", true);
      if (cancelled || error) return;
      setState({ courseId, ids: new Set((data ?? []).map((r) => r.lesson_id)) });
    })();
    return () => {
      cancelled = true;
    };
  }, [courseId, enabled, refreshKey]);

  return state?.courseId === courseId ? state.ids : null;
}
