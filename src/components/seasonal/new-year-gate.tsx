import { lazy, Suspense, useEffect, useState } from "react";
import { NEW_YEAR_SEEN_KEY, shouldGreetNewYear } from "@/lib/new-year";

const NewYearGreeting = lazy(() => import("./new-year-greeting"));

/** Decide no navegador se mostra a saudação; o código da animação só é carregado nesse caso. */
export function NewYearGate({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(NEW_YEAR_SEEN_KEY) === "1";
    } catch {
      // Sem armazenamento não há como lembrar: não repetir a cada visita.
      seen = true;
    }
    const forced = new URLSearchParams(window.location.search).get("ano-novo") === "1";
    setOpen(shouldGreetNewYear({ pathname, now: Date.now(), seen, forced }));
  }, [pathname]);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <NewYearGreeting
        onClose={() => {
          try {
            localStorage.setItem(NEW_YEAR_SEEN_KEY, "1");
          } catch {
            /* sem armazenamento */
          }
          setOpen(false);
        }}
      />
    </Suspense>
  );
}
