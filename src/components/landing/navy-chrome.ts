import { useEffect } from "react";

export const NAVY_HEX = "#072135";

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
