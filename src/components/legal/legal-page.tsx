import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { MMLogo } from "@/components/mm/logo";
import { cn } from "@/lib/utils";

/** Página legal com o mesmo modelo: logótipo, índice lateral e secções numeradas. */
export type LegalSection = { id: string; nav: string; title: string; body: ReactNode };

function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [ids]);
  return active;
}

export function LegalPage({
  eyebrow,
  title,
  updatedAt,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  updatedAt: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  const ids = useMemo(() => sections.map((s) => s.id), [sections]);
  const active = useActiveSection(ids);

  // Ao chegar com #secção (ex.: /reembolsos → /termos#s3), ir direto a ela.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, []);

  const nav = (
    <ul className="space-y-1">
      {sections.map((s) => (
        <li key={s.id}>
          <a
            href={`#${s.id}`}
            className={cn(
              "block border-l-2 py-1.5 pl-3 text-[13px] uppercase leading-snug tracking-wide transition-colors",
              active === s.id
                ? "border-primary font-semibold text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {s.nav}
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex justify-center border-b border-border py-6">
        <Link to="/" aria-label="MM Club">
          <MMLogo size={40} />
        </Link>
      </header>

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:grid-cols-[260px_1fr] md:px-6">
        <aside className="hidden md:block">
          <nav className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto pr-2">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Índice</p>
            {nav}
          </nav>
        </aside>

        <main className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
          <h1 className="mt-2 font-display text-3xl font-semibold uppercase leading-tight sm:text-4xl">
            {title}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">Última atualização: {updatedAt}</p>

          <details className="mt-6 rounded-xl border border-border p-4 md:hidden">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Índice
            </summary>
            <div className="mt-3">{nav}</div>
          </details>

          <p className="mt-8 text-[15px] leading-relaxed text-muted-foreground">{intro}</p>

          <div className="mt-10 space-y-12">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-6">
                <h2 className="font-display text-lg font-semibold uppercase tracking-wide">{s.title}</h2>
                <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-muted-foreground [&_strong]:text-foreground">
                  {s.body}
                </div>
              </section>
            ))}
          </div>

          <footer className="mt-16 border-t border-border pt-6 text-xs text-muted-foreground">
            <p>
              © {new Date().getFullYear()} MM Club · Kambafy, LLC ·{" "}
              <Link to="/termos" className="underline">
                Termos do Contrato
              </Link>{" "}
              ·{" "}
              <Link to="/privacidade" className="underline">
                Política de Privacidade
              </Link>
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
