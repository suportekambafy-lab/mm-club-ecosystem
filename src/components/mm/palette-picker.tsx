import { useEffect, useState } from "react";
import { NAVY_HEX } from "@/components/landing/navy-chrome";

/*
 * Versões de cor da área dos alunos, para o victor escolher no link de teste.
 * Guardadas no browser (localStorage) e aplicadas como atributos no <html>:
 *   data-menu  = "claro" | "azul"            (modo claro)
 *   data-dark  = "azul" | "meia-noite" | "preto" (modo escuro)
 * O seletor só aparece fora do mmclub.pt.
 */
export type MenuVariant = "claro" | "azul";
export type DarkVariant = "azul" | "meia-noite" | "preto";

const MENU_KEY = "mm.paleta.menu";
const DARK_KEY = "mm.paleta.escuro";
const MENU_DEFAULT: MenuVariant = "claro";
const DARK_DEFAULT: DarkVariant = "azul";

function readStored() {
  const url = new URL(window.location.href);
  const qm = url.searchParams.get("menu");
  const qd = url.searchParams.get("escuro");
  if (qm === "claro" || qm === "azul") localStorage.setItem(MENU_KEY, qm);
  if (qd === "azul" || qd === "meia-noite" || qd === "preto") localStorage.setItem(DARK_KEY, qd);
  const m = localStorage.getItem(MENU_KEY);
  const d = localStorage.getItem(DARK_KEY);
  return {
    menu: (m === "claro" || m === "azul" ? m : MENU_DEFAULT) as MenuVariant,
    dark: (d === "azul" || d === "meia-noite" || d === "preto" ? d : DARK_DEFAULT) as DarkVariant,
  };
}

/** Cor das zonas do iPhone (barra de estado, indicador) conforme a versão. */
function chromeColor(html: HTMLElement) {
  if (html.classList.contains("dark")) {
    const d = html.dataset.dark;
    if (d === "preto") return "#080706";
    if (d === "meia-noite") return "#020c17";
    return NAVY_HEX;
  }
  return html.dataset.menu === "azul" ? NAVY_HEX : "#ffffff";
}

/** Liga a nova identidade ao <html> enquanto a área dos alunos está aberta. */
export function useBrandPalette() {
  useEffect(() => {
    const html = document.documentElement;
    // Versões escolhidas pelo victor a 08/12: claro B (menu azul-marinho), escuro A (azul-marinho).
    const menu: MenuVariant = "azul";
    const dark: DarkVariant = "azul";
    html.classList.add("brand-navy");
    html.dataset.menu = menu;
    html.dataset.dark = dark;

    const paint = () => {
      const color = chromeColor(html);
      html.style.backgroundColor = color;
      document.body.style.backgroundColor = color;
      let metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
      if (metas.length === 0) {
        const m = document.createElement("meta");
        m.name = "theme-color";
        document.head.appendChild(m);
        metas = [m];
      }
      metas.forEach((m) => (m.content = color));
    };
    paint();
    const obs = new MutationObserver(paint);
    obs.observe(html, { attributes: true, attributeFilter: ["class", "data-menu", "data-dark"] });

    if (!document.getElementById("mm-accent-font")) {
      const link = document.createElement("link");
      link.id = "mm-accent-font";
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap";
      document.head.appendChild(link);
    }
    return () => {
      obs.disconnect();
      html.classList.remove("brand-navy");
      delete html.dataset.menu;
      delete html.dataset.dark;
      html.style.backgroundColor = "";
      document.body.style.backgroundColor = "";
    };
  }, []);
}

const MENU_OPTS: [MenuVariant, string][] = [
  ["claro", "A · Menu claro"],
  ["azul", "B · Menu azul-marinho"],
];
const DARK_OPTS: [DarkVariant, string][] = [
  ["azul", "A · Azul-marinho"],
  ["meia-noite", "B · Azul meia-noite"],
  ["preto", "C · Preto (como antes)"],
];

/** Painel pequeno para trocar de versão ao vivo. Só no link de teste. */
export function PalettePicker({ isDark, onTheme }: { isDark: boolean; onTheme: (t: "light" | "dark") => void }) {
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(true);
  const [menu, setMenu] = useState<MenuVariant>(MENU_DEFAULT);
  const [dark, setDark] = useState<DarkVariant>(DARK_DEFAULT);

  useEffect(() => {
    if (/(^|\.)mmclub\.pt$/.test(window.location.hostname)) return;
    const s = readStored();
    setMenu(s.menu);
    setDark(s.dark);
    setShow(true);
  }, []);

  if (!show) return null;

  const pickMenu = (v: MenuVariant) => {
    setMenu(v);
    localStorage.setItem(MENU_KEY, v);
    document.documentElement.dataset.menu = v;
    onTheme("light");
  };
  const pickDark = (v: DarkVariant) => {
    setDark(v);
    localStorage.setItem(DARK_KEY, v);
    document.documentElement.dataset.dark = v;
    onTheme("dark");
  };

  const btn = (active: boolean) =>
    `w-full rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium transition ${
      active ? "bg-[#B9915B] text-[#072135]" : "text-white/85 hover:bg-white/10"
    }`;

  return (
    <div
      data-palette-picker
      className="fixed left-3 top-[calc(env(safe-area-inset-top)+5rem)] z-[60] w-[210px] rounded-2xl bg-[#072135]/95 p-2.5 text-white shadow-2xl ring-1 ring-white/15 backdrop-blur lg:bottom-4 lg:left-auto lg:right-24 lg:top-auto"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D3B78A]"
      >
        Versões de cor <span>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <div>
            <p className="mb-1 px-1 text-[10.5px] uppercase tracking-[0.16em] text-white/55">Modo claro {!isDark && "· a ver"}</p>
            {MENU_OPTS.map(([v, label]) => (
              <button key={v} type="button" className={btn(!isDark && menu === v)} onClick={() => pickMenu(v)}>
                {label}
              </button>
            ))}
          </div>
          <div>
            <p className="mb-1 px-1 text-[10.5px] uppercase tracking-[0.16em] text-white/55">Modo escuro {isDark && "· a ver"}</p>
            {DARK_OPTS.map(([v, label]) => (
              <button key={v} type="button" className={btn(isDark && dark === v)} onClick={() => pickDark(v)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
