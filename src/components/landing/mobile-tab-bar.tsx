import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowRight, House, LayoutGrid, LogIn, Users } from "lucide-react";
import { NAVY } from "./programs-landing";

/** Barra fixa em baixo, só no telemóvel (proposta pedida pelo victor). */
export function MobileTabBar() {
  const item = "flex flex-1 flex-col items-center gap-1 py-2 text-[10.5px] font-medium text-white/75 active:text-white";
  return (
    <>
      <div aria-hidden className="h-[76px] sm:hidden" />
      <nav
        style={NAVY}
        aria-label="Atalhos"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-background/95 pb-[env(safe-area-inset-bottom)] text-foreground backdrop-blur-md sm:hidden"
      >
        <div className="mx-auto flex max-w-md items-end px-2">
          <a href="/" className={item}>
            <House className="h-5 w-5" strokeWidth={1.6} /> Início
          </a>
          <a href="/#programas" className={item}>
            <LayoutGrid className="h-5 w-5" strokeWidth={1.6} /> Programas
          </a>
          <Link to="/aplicacao" className="flex flex-1 flex-col items-center gap-1 pb-2 text-[10.5px] font-semibold text-[oklch(0.74_0.08_74)]">
            <span className="-mt-5 grid h-12 w-12 place-items-center rounded-full bg-[oklch(0.68_0.08_72)] text-[oklch(0.24_0.05_245)] shadow-lg ring-4 ring-[oklch(0.24_0.05_245)]">
              <ArrowRight className="h-5 w-5" strokeWidth={2.2} />
            </span>
            Aplicar
          </Link>
          <a href="/#mentores" className={item}>
            <Users className="h-5 w-5" strokeWidth={1.6} /> Mentores
          </a>
          <Link to="/auth" className={item}>
            <LogIn className="h-5 w-5" strokeWidth={1.6} /> Entrar
          </Link>
        </div>
      </nav>
    </>
  );
}

const NAVY_HEX = "#0B2540";

/**
 * Pinta de azul-marinho as zonas do browser à volta da página (barra de estado do
 * iPhone, zona da barra do Safari e o "elástico" ao fazer scroll), só nestas páginas.
 */
export function useNavyChrome() {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = { html: html.style.backgroundColor, body: body.style.backgroundColor };
    html.style.backgroundColor = NAVY_HEX;
    body.style.backgroundColor = NAVY_HEX;
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const prevMeta = metas.map((m) => m.content);
    let created: HTMLMetaElement | null = null;
    if (metas.length === 0) {
      created = document.createElement("meta");
      created.name = "theme-color";
      document.head.appendChild(created);
      metas.push(created);
    }
    metas.forEach((m) => (m.content = NAVY_HEX));
    return () => {
      html.style.backgroundColor = prev.html;
      body.style.backgroundColor = prev.body;
      metas.forEach((m, i) => (m.content = prevMeta[i] ?? ""));
      created?.remove();
    };
  }, []);
}
