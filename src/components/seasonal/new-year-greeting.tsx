import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Volume2, VolumeX } from "lucide-react";
import markGold from "@/assets/mm-icon-gold.png";
import { createFireworksSound, type FireworksSound } from "./fireworks-sound";
import "./new-year.css";

const AUTO_CLOSE_MS = 9000;
/** Ao ligar o som, a animação dura pelo menos mais isto. */
const WITH_SOUND_MS = 7000;
const LEAVE_MS = 450;
const COLORS = ["#E9CF9A", "#D4AF6E", "#B9915B", "#FFF6E0", "#8FB4D9"];

type Rocket = { x: number; y: number; vy: number; top: number; big: boolean };
/** Confetis que saltam de baixo, como pipocas. */
type Popcorn = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  color: string;
  bounced: boolean;
};
type Spark = {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  life: number;
  fade: number;
  color: string;
};

type Show = { stop: () => void; extend: (ms: number) => void };

/** Fogo de artifício em canvas. `sound` devolve null enquanto o som estiver desligado. */
function runFireworks(
  canvas: HTMLCanvasElement,
  sound: () => FireworksSound | null,
  onElapsed: () => void,
): Show {
  const ctx = canvas.getContext("2d");
  let w = 0;
  let h = 0;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener("resize", resize);

  const rockets: Rocket[] = [];
  let sparks: Spark[] = [];
  let popcorn: Popcorn[] = [];
  let nextPop = 1700;
  const pop = () => {
    const from = Math.random() * w;
    const n = 7 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      popcorn.push({
        x: from + (Math.random() - 0.5) * 40,
        y: h,
        vx: (Math.random() - 0.5) * 260,
        vy: -Math.sqrt(h * 900) * (0.55 + Math.random() * 0.5),
        size: 6 + Math.random() * 7,
        angle: Math.random() * 6,
        spin: (Math.random() - 0.5) * 12,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        bounced: false,
      });
    }
  };
  const launch = (x: number, top: number, big = false) => {
    rockets.push({ x: x * w, y: h, vy: -h * 0.95, top: top * h, big });
    sound()?.launch((1 - top) / 0.95, x * 2 - 1);
  };

  const burst = (r: Rocket) => {
    sound()?.burst(r.big, (r.x / w) * 2 - 1);
    const count = r.big ? 110 : 64;
    const reach = Math.min(Math.max(Math.min(w, h), 380), 820) * (r.big ? 0.62 : 0.42);
    const main = COLORS[Math.floor(Math.random() * COLORS.length)];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const v = reach * (i % 3 === 0 ? 0.55 : 1) * (0.85 + Math.random() * 0.3);
      sparks.push({
        x: r.x,
        y: r.top,
        px: r.x,
        py: r.top,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1,
        fade: 0.45 + Math.random() * 0.3,
        color: i % 4 === 0 ? COLORS[3] : main,
      });
    }
  };

  let frame = 0;
  let last = 0;
  // Só conta tempo com a página à vista: num separador em segundo plano, espera.
  let elapsed = 0;
  let endAt = AUTO_CLOSE_MS;
  let next = 250;
  let finale = false;
  let done = false;

  const tick = (t: number) => {
    const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
    last = t;
    elapsed += dt * 1000;

    if (!finale && elapsed > 1150) {
      // Rebenta quando o 6 vira 7 (ver new-year.css).
      finale = true;
      launch(0.5, 0.2, true);
      launch(0.18, 0.3);
      launch(0.82, 0.28);
    } else if (elapsed > next && elapsed < endAt - 1500) {
      const side = Math.random() < 0.5 ? 0.06 + Math.random() * 0.26 : 0.68 + Math.random() * 0.26;
      launch(side, 0.1 + Math.random() * 0.3);
      next = elapsed + 420 + Math.random() * 420;
    }

    if (elapsed > nextPop && elapsed < endAt - 1200) {
      pop();
      nextPop = elapsed + 170;
    }

    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.y += r.vy * dt;
        if (r.y <= r.top) {
          burst(r);
          rockets.splice(i, 1);
          continue;
        }
        const trail = ctx.createLinearGradient(0, r.y, 0, r.y + 70);
        trail.addColorStop(0, "rgba(255,246,224,.9)");
        trail.addColorStop(1, "rgba(212,175,110,0)");
        ctx.strokeStyle = trail;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x, r.y + 70);
        ctx.stroke();
      }
      const drag = Math.exp(-2.1 * dt);
      for (const s of sparks) {
        s.vx *= drag;
        s.vy = s.vy * drag + 90 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        // A cauda segue a faísca com atraso.
        s.px += (s.x - s.px) * Math.min(1, dt * 7);
        s.py += (s.y - s.py) * Math.min(1, dt * 7);
        s.life -= s.fade * dt;
        if (s.life <= 0) continue;
        ctx.globalAlpha = s.life;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 0.8 + s.life * 1.4;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      sparks = sparks.filter((s) => s.life > 0);

      ctx.globalCompositeOperation = "source-over";
      for (const c of popcorn) {
        c.vy += 900 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.angle += c.spin * dt;
        if (c.y > h && c.vy > 0 && !c.bounced) {
          // Um salto mais pequeno ao tocar no fundo.
          c.bounced = true;
          c.y = h;
          c.vy *= -0.45;
        }
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
        ctx.restore();
      }
      popcorn = popcorn.filter((c) => c.y < h + 20);
    }

    if (!done && elapsed >= endAt) {
      done = true;
      onElapsed();
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    stop: () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    },
    extend: (ms) => {
      endAt = Math.max(endAt, elapsed + ms);
    },
  };
}

export default function NewYearGreeting({ onClose }: { onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => setLeaving(true), []);

  const audioRef = useRef<AudioContext | null>(null);
  const soundRef = useRef<FireworksSound | null>(null);
  const showRef = useRef<Show | null>(null);
  const mutedRef = useRef(false);
  /** null: sem som neste dispositivo. "blocked": o navegador espera por um toque. */
  const [soundState, setSoundState] = useState<null | "blocked" | "on" | "off">(null);

  // Os navegadores só deixam tocar som depois de um toque na página. Quem acabou
  // de entrar na conta já tocou; nos outros casos mostramos "Toca para ouvir".
  useEffect(() => {
    if (!window.AudioContext) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let audio: AudioContext;
    try {
      audio = new AudioContext();
      soundRef.current = createFireworksSound(audio);
    } catch {
      return;
    }
    audioRef.current = audio;
    const sync = () => {
      if (mutedRef.current) return;
      setSoundState(audio.state === "running" ? "on" : "blocked");
    };
    audio.addEventListener("statechange", sync);
    sync();
    return () => {
      audio.removeEventListener("statechange", sync);
      audioRef.current = null;
      soundRef.current = null;
      void audio.close().catch(() => {});
    };
  }, []);

  const turnOn = () => {
    mutedRef.current = false;
    showRef.current?.extend(WITH_SOUND_MS);
    void audioRef.current
      ?.resume()
      .then(() => setSoundState("on"))
      .catch(() => {});
  };
  const toggleSound = (e: MouseEvent) => {
    e.stopPropagation();
    if (soundState !== "on") return turnOn();
    mutedRef.current = true;
    setSoundState("off");
    void audioRef.current?.suspend().catch(() => {});
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => onCloseRef.current(), LEAVE_MS);
    return () => window.clearTimeout(id);
  }, [leaving]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    buttonRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
      if (e.key !== "Tab") return;
      // O Tab anda só entre os botões da janela, sem sair para a página por baixo.
      e.preventDefault();
      const buttons = [...(rootRef.current?.querySelectorAll("button") ?? [])];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step = e.shiftKey ? -1 : 1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [leave]);

  useEffect(() => {
    if (!canvasRef.current) return;
    // Quem pediu menos movimento vê a mensagem parada, sem fogo de artifício.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = window.setTimeout(leave, AUTO_CLOSE_MS);
      return () => window.clearTimeout(id);
    }
    const show = runFireworks(
      canvasRef.current,
      // Com o áudio parado, os sons ficariam em fila e tocavam todos juntos ao ligar.
      () => (audioRef.current?.state === "running" ? soundRef.current : null),
      leave,
    );
    showRef.current = show;
    return show.stop;
  }, [leave]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ny-title"
      className={`ny${leaving ? " ny-leaving" : ""}`}
      onClick={soundState === "blocked" ? turnOn : leave}
    >
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap"
      />
      <canvas ref={canvasRef} className="ny-sky" aria-hidden />
      {soundState && (
        <button
          type="button"
          className={`ny-sound${soundState === "blocked" ? " ny-sound-ask" : ""}`}
          aria-label={soundState === "on" ? "Desligar o som" : "Ligar o som"}
          onClick={toggleSound}
        >
          {soundState === "on" ? (
            <Volume2 size={20} aria-hidden />
          ) : (
            <VolumeX size={20} aria-hidden />
          )}
          {soundState === "blocked" && <span>Toca para ouvir</span>}
        </button>
      )}
      <div className="ny-content">
        <img src={markGold} alt="MM Club" className="ny-mark" />
        <h2 id="ny-title" className="ny-title">
          Feliz Ano Novo
        </h2>
        <p className="ny-year" aria-label="2027">
          <span aria-hidden>202</span>
          <span aria-hidden className="ny-digit">
            <span className="ny-old">6</span>
            <span className="ny-new">7</span>
          </span>
        </p>
        <p className="ny-text">Boas vendas e muito sucesso na tua loja!</p>
        <button
          ref={buttonRef}
          type="button"
          className="ny-button"
          onClick={(e) => {
            e.stopPropagation();
            leave();
          }}
        >
          Bora para 2027
        </button>
      </div>
    </div>
  );
}
