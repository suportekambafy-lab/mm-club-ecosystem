import { useEffect } from "react";
import mmIconGold from "@/assets/mm-icon-gold.png";

/** Paleta do workshop (pedido do victor, 12/12/2026): preto/grafite com dourado #C5A059. */
export const WS_GOLD = "#C5A059";
export const WS_BG = "#070707";

/** Estilos partilhados das páginas do workshop (animações e brilho dourado). */
export function WorkshopStyles() {
  return (
    <style>{`
.ws-root{background:${WS_BG};color:#f5f5f5;font-family:"Plus Jakarta Sans",Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.ws-root h1,.ws-root h2,.ws-root h3{font-family:"Plus Jakarta Sans",Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:-0.025em;font-feature-settings:normal}
.ws-root input:focus-visible,.ws-root select:focus-visible{outline:none;box-shadow:none}
.ws-root ::selection{background:${WS_GOLD};color:#000}
.ws-glow{position:absolute;pointer-events:none;border-radius:9999px;filter:blur(90px);opacity:.22;background:radial-gradient(circle,${WS_GOLD} 0%,transparent 70%)}
.ws-gold-text{background:linear-gradient(100deg,#a8823f 0%,#e9cf93 35%,#C5A059 55%,#f4e2b4 75%,#b48d47 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:ws-shine 6s linear infinite}
.ws-btn{position:relative;overflow:hidden;background:linear-gradient(180deg,#e2c27f 0%,${WS_GOLD} 45%,#a9843f 100%);color:#0b0b0b;box-shadow:0 10px 30px -10px rgba(197,160,89,.65),inset 0 1px 0 rgba(255,255,255,.45)}
.ws-btn::after{content:"";position:absolute;inset:0;transform:translateX(-120%) skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:ws-sweep 3.2s ease-in-out infinite}
.ws-btn:active{transform:translateY(1px)}
.ws-card{background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.015));border:1px solid rgba(197,160,89,.18)}
.ws-border-anim{position:relative}
.ws-border-anim::before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1px;background:linear-gradient(120deg,transparent 20%,rgba(197,160,89,.9) 50%,transparent 80%);background-size:250% 100%;animation:ws-shine 5s linear infinite;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.ws-marquee{display:flex;width:max-content;animation:ws-marquee 28s linear infinite}
.ws-marquee.rev{animation-direction:reverse;animation-duration:32s}
.ws-pulse{animation:ws-pulse 1.6s ease-out infinite}
@keyframes ws-shine{0%{background-position:0% 50%}100%{background-position:220% 50%}}
@keyframes ws-sweep{0%,55%{transform:translateX(-120%) skewX(-20deg)}100%{transform:translateX(220%) skewX(-20deg)}}
@keyframes ws-marquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes ws-pulse{0%{box-shadow:0 0 0 0 rgba(239,68,68,.7)}70%{box-shadow:0 0 0 10px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
@media (prefers-reduced-motion:reduce){.ws-marquee,.ws-gold-text,.ws-btn::after,.ws-border-anim::before,.ws-pulse{animation:none}}
`}</style>
  );
}

/** Pinta de preto a barra do browser e o "elástico" do scroll nestas páginas. */
export function useDarkChrome() {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = { html: html.style.backgroundColor, body: body.style.backgroundColor };
    html.style.backgroundColor = WS_BG;
    body.style.backgroundColor = WS_BG;
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const prevMeta = metas.map((m) => m.content);
    let created: HTMLMetaElement | null = null;
    if (!metas.length) {
      created = document.createElement("meta");
      created.name = "theme-color";
      document.head.appendChild(created);
      metas.push(created);
    }
    metas.forEach((m) => (m.content = WS_BG));
    return () => {
      html.style.backgroundColor = prev.html;
      body.style.backgroundColor = prev.body;
      metas.forEach((m, i) => (m.content = prevMeta[i] ?? ""));
      created?.remove();
    };
  }, []);
}

const RIBBON_TERMS = ["Workshop Marca Milionária", "E-commerce sem stock", "Reserva a tua vaga", "Ao vivo online", "3 Segredos revelados", "Victor Muabi"];

function RibbonRow({ dark }: { dark?: boolean }) {
  const items = [...RIBBON_TERMS, ...RIBBON_TERMS];
  return (
    <div className={`ws-marquee ${dark ? "rev" : ""}`} aria-hidden>
      {[0, 1].map((k) => (
        <div key={k} className="flex shrink-0 items-center">
          {items.map((t, i) => (
            <span key={`${k}-${i}`} className="flex items-center whitespace-nowrap px-4 text-[11px] font-extrabold uppercase tracking-[0.18em] sm:text-xs">
              {t}
              <span className="ml-8 text-[10px] opacity-70">✦</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Duas fitas diagonais animadas (dourada e branca) que se cruzam no topo. */
export function WorkshopRibbons() {
  return (
    <div className="relative h-[120px] overflow-hidden sm:h-[124px]" aria-hidden>
      <div className="absolute left-[-10%] right-[-10%] top-[34px] rotate-[4deg] bg-white py-2 text-[#0b0b0b] shadow-[0_6px_24px_rgba(0,0,0,.5)] sm:top-[26px]">
        <RibbonRow dark />
      </div>
      <div className="absolute left-[-10%] right-[-10%] top-[50px] -rotate-[4deg] py-2 text-[#0b0b0b] shadow-[0_6px_24px_rgba(0,0,0,.5)] sm:top-[46px]" style={{ background: `linear-gradient(90deg,#b48d47,${WS_GOLD},#ecd39b,${WS_GOLD},#b48d47)` }}>
        <RibbonRow />
      </div>
    </div>
  );
}

export function LiveBadge({ label = "SESSÃO ONLINE EXCLUSIVA" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-3.5 py-1.5 text-[11px] font-bold tracking-[0.16em] text-red-200">
      <span className="ws-pulse h-2 w-2 rounded-full bg-red-500" />
      {label}
    </span>
  );
}

export function WsLogo({ className = "", size = 30 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img src={mmIconGold} alt="" width={size} height={size} className="shrink-0" draggable={false} />
      <span className="text-[17px] font-light tracking-tight text-white">MM <span className="font-semibold">Club</span></span>
    </span>
  );
}
