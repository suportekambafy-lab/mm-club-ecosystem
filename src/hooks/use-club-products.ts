import { useEffect, useState, useCallback, useMemo, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useAdminOverridesStatus } from "@/hooks/use-admin-overrides";
import { courses as allCourses } from "@/data/courses";
import {
  CLUB_PRODUCTS,
  GATE_PRODUCT,
  gateStatus,
  isProductGated,
  isProductUnlocked,
  productOfCourse,
  type ClubProductId,
} from "@/lib/club/products";
import type { Course } from "@/data/types";

/* Aulas concluídas do membro, partilhadas por todos os componentes que
 * precisam de saber se o E-commerce já está concluído (menu, Academia, cursos).
 * Um só pedido por sessão; volta a ler quando uma aula é concluída. */
type Completed = Map<string, Set<string>>;
let gateUser: string | null = null;
let gateData: Completed | null = null;
let gateInflight: Promise<void> | null = null;
let gateVersion = 0;
let gateToken: object | null = null;
const gateListeners = new Set<() => void>();

function notifyGate() {
  gateVersion++;
  gateListeners.forEach((l) => l());
}

function loadGate(userId: string) {
  if (gateUser === userId && (gateData || gateInflight)) return;
  gateUser = userId;
  gateData = null;
  const token = {};
  gateToken = token;
  gateInflight = (async () => {
    const { data, error } = await supabase
      .from("lesson_progress")
      .select("course_id, lesson_id")
      .eq("user_id", userId)
      .eq("completed", true);
    if (gateToken !== token) return;
    const map: Completed = new Map();
    if (!error) {
      for (const row of data ?? []) {
        const set = map.get(row.course_id) ?? new Set<string>();
        set.add(row.lesson_id);
        map.set(row.course_id, set);
      }
    }
    gateData = map;
    gateInflight = null;
    notifyGate();
  })();
}

/** Chamar quando uma aula é concluída: o E-commerce pode ter ficado concluído. */
export function invalidateClubGate() {
  if (!gateUser) return;
  const user = gateUser;
  gateData = null;
  gateInflight = null;
  gateToken = null;
  gateUser = null;
  if (gateListeners.size > 0) loadGate(user);
  notifyGate();
}

function useGateCompleted(userId: string | null): Completed | null {
  useSyncExternalStore(
    (cb) => {
      gateListeners.add(cb);
      return () => gateListeners.delete(cb);
    },
    () => gateVersion,
    () => 0,
  );
  useEffect(() => {
    if (userId) loadGate(userId);
  }, [userId]);
  return userId && gateUser === userId ? gateData : null;
}

/** Que produtos extra o membro já desbloqueou, e quais estão à espera do E-commerce. */
export function useClubProducts() {
  const { user, isAdmin, loading } = useCurrentUser();
  const overrides = useAdminOverridesStatus();
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(false);
  const completed = useGateCompleted(user?.id ?? null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setReady(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const next = new Set<string>();
      await Promise.all(
        CLUB_PRODUCTS.filter((p) => p.feature).map(async (p) => {
          const { data } = await supabase.rpc("has_feature", {
            _user_id: user.id,
            _feature: p.feature!,
          });
          if (data) next.add(p.feature!);
        }),
      );
      if (!cancelled) {
        setOwned(next);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, loading]);

  // Os cursos criados no admin chegam depois: sem eles o E-commerce parecia
  // vazio e os outros clubes abriam por engano durante um instante.
  const hasGateCourses = allCourses.some((c) => productOfCourse(c) === GATE_PRODUCT);
  const catalogReady = overrides.remoteLoaded || !!overrides.remoteError || hasGateCourses;
  const gateReady = isAdmin || !user || (completed !== null && catalogReady);

  const gate = useMemo(
    () => gateStatus(allCourses, completed ?? new Map()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [completed, overrides.remoteUpdatedAt, overrides.remoteLoaded, hasGateCourses],
  );

  const isGated = useCallback(
    (id: ClubProductId) => !!user && isProductGated(id, { isStaff: isAdmin, gateDone: gate.done }),
    [user, isAdmin, gate.done],
  );
  const isUnlocked = useCallback(
    (id: ClubProductId) => isProductUnlocked(id, owned, isAdmin),
    [owned, isAdmin],
  );
  const courseUnlocked = useCallback((c: Course) => isUnlocked(productOfCourse(c)), [isUnlocked]);
  const courseGated = useCallback((c: Course) => isGated(productOfCourse(c)), [isGated]);
  return {
    ready: ready && !loading && gateReady,
    isUnlocked,
    courseUnlocked,
    isGated,
    courseGated,
    gate,
  };
}
