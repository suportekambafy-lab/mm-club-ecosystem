import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { officeApi } from "@/components/commercial/office/office-api";
import { useAccess } from "@/lib/commercial/use-access";

// O mapa só funciona no navegador, e só se carrega para quem abre esta página.
const LiveOffice = lazy(() =>
  import("@/components/commercial/office/live-office").then((m) => ({ default: m.LiveOffice })),
);

export const Route = createFileRoute("/_authenticated/comercial/escritorio")({
  head: () => ({
    meta: [
      { title: "Escritório · Comercial MM Club" },
      { name: "description", content: "Escritório virtual da equipa comercial." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: OfficePage,
});

function OfficePage() {
  const session = Route.useRouteContext() as {
    isAdmin?: boolean;
    userId?: string;
    displayName?: string | null;
    title?: string;
  };
  const { full } = useAccess(session);
  const client = supabase as unknown as SupabaseClient;
  const api = useMemo(() => officeApi(client), [client]);
  const { userId = "", displayName, title } = session;
  const me = useMemo(
    () => ({ id: userId, name: displayName || "Colega", title: title ?? "Equipa comercial" }),
    [userId, displayName, title],
  );
  // Ocupa o ecrã todo por baixo do topo do Comercial, seja qual for a altura dele.
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(64);
  useLayoutEffect(() => {
    const measure = () => setTop((box.current?.getBoundingClientRect().top ?? 64) + window.scrollY);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return (
    <div ref={box} style={{ height: `calc(100dvh - ${top}px)`, minHeight: 480 }}>
      <Suspense fallback={null}>
        {userId && <LiveOffice me={me} full={full} api={api} client={client} />}
      </Suspense>
    </div>
  );
}
