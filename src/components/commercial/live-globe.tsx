import { useEffect, useRef } from "react";
import DottedMap from "dotted-map";

export type GlobePin = { lat: number; lng: number; kind: "sale" | "visitor"; label?: string; sub?: string; highlight?: boolean };

type LandDot = { lat: number; lng: number };
let land: LandDot[] | null = null;

/** Pontos de terra (lat/lng) a partir do mapa às bolinhas, calibrado com dois pontos conhecidos. */
function landDots(): LandDot[] {
  if (land) return land;
  const map = new DottedMap({ height: 150, grid: "vertical" } as never) as unknown as {
    getPoints(): { x: number; y: number }[];
    getPin(p: { lat: number; lng: number }): { x: number; y: number };
  };
  const a = map.getPin({ lat: 0, lng: 0 }), b = map.getPin({ lat: 0, lng: 90 }), c = map.getPin({ lat: 60, lng: 0 });
  const lngPerX = 90 / (b.x - a.x);
  const mercPerY = Math.log(Math.tan(Math.PI / 4 + Math.PI / 6)) / (a.y - c.y);
  land = map.getPoints().map(p => {
    const merc = (a.y - p.y) * mercPerY;
    return { lat: (2 * Math.atan(Math.exp(merc)) - Math.PI / 2) * 180 / Math.PI, lng: (p.x - a.x) * lngPerX };
  });
  return land;
}

const RAD = Math.PI / 180;

/** Globo azul às bolinhas que roda devagar, com as vendas a dourado e os visitantes a azul. */
export function LiveGlobe({ pins, className }: { pins: GlobePin[]; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dots = landDots();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let size = 0, raf = 0, last = 0;
    const resize = () => {
      const s = Math.round(canvas.clientWidth);
      if (!s || s === size) return;
      size = s;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = s * dpr; canvas.height = s * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 33) return; // ~30 fps
      last = t;
      if (!size) return;
      const R = size * 0.44, C = size / 2;
      const lon0 = (-15 + (reduce ? 0 : 38 * Math.sin(t / 26000))) * RAD;
      const lat0 = 14 * RAD;
      const sinLat0 = Math.sin(lat0), cosLat0 = Math.cos(lat0);
      const project = (lat: number, lng: number) => {
        const la = lat * RAD, dl = lng * RAD - lon0;
        const cosc = sinLat0 * Math.sin(la) + cosLat0 * Math.cos(la) * Math.cos(dl);
        return { x: C + R * Math.cos(la) * Math.sin(dl), y: C - R * (cosLat0 * Math.sin(la) - sinLat0 * Math.cos(la) * Math.cos(dl)), z: cosc };
      };

      ctx.clearRect(0, 0, size, size);
      const halo = ctx.createRadialGradient(C, C, R * 0.9, C, C, R * 1.12);
      halo.addColorStop(0, "rgba(58,123,255,0.45)"); halo.addColorStop(1, "rgba(58,123,255,0)");
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(C, C, R * 1.12, 0, Math.PI * 2); ctx.fill();
      const body = ctx.createRadialGradient(C - R * 0.3, C - R * 0.35, R * 0.1, C, C, R);
      body.addColorStop(0, "#1d55e0"); body.addColorStop(0.6, "#0c2a8c"); body.addColorStop(1, "#061247");
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.fill();

      const dot = Math.max(0.9, size / 520);
      for (const band of [0, 1, 2]) {
        ctx.fillStyle = ["rgba(207,224,255,0.35)", "rgba(207,224,255,0.65)", "rgba(220,232,255,0.95)"][band];
        ctx.beginPath();
        for (const d of dots) {
          const p = project(d.lat, d.lng);
          if (p.z <= 0.04) continue;
          const b = p.z < 0.35 ? 0 : p.z < 0.7 ? 1 : 2;
          if (b !== band) continue;
          const r = dot * (0.65 + 0.55 * p.z);
          ctx.rect(p.x - r / 2, p.y - r / 2, r, r);
        }
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(111,160,255,0.55)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.stroke();

      const pulse = (t % 2200) / 2200;
      const labels: { x: number; y: number; pin: GlobePin }[] = [];
      for (const pin of pinsRef.current) {
        const p = project(pin.lat, pin.lng);
        if (p.z <= 0.05) continue;
        const sale = pin.kind === "sale";
        const color = sale ? "255,196,77" : "127,178,255";
        const base = sale ? (pin.highlight ? 5.5 : 3.5) : 3;
        if (!reduce && (sale || pin.highlight)) {
          ctx.strokeStyle = `rgba(${color},${(1 - pulse) * 0.9})`; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(p.x, p.y, base + pulse * (pin.highlight ? 26 : 14), 0, Math.PI * 2); ctx.stroke();
        }
        ctx.shadowColor = `rgba(${color},0.9)`; ctx.shadowBlur = 12;
        ctx.fillStyle = `rgb(${color})`; ctx.beginPath(); ctx.arc(p.x, p.y, base, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
        if (pin.label && pin.highlight) labels.push({ x: p.x, y: p.y, pin });
      }
      ctx.font = "600 12px Inter, system-ui, sans-serif";
      for (const l of labels.slice(0, 3)) {
        const w = Math.max(ctx.measureText(l.pin.label!).width, ctx.measureText(l.pin.sub ?? "").width) + 18;
        const x = Math.min(Math.max(l.x + 10, 4), size - w - 4), y = Math.max(l.y - 50, 4);
        ctx.fillStyle = "rgba(10,16,44,0.92)"; ctx.strokeStyle = "rgba(255,207,107,0.9)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(x, y, w, 38, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#eef2ff"; ctx.fillText(l.pin.label!, x + 9, y + 16);
        if (l.pin.sub) { ctx.fillStyle = "#ffd27a"; ctx.fillText(l.pin.sub, x + 9, y + 31); }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={canvasRef} role="img" aria-label="Globo com as vendas do mês e os visitantes agora" className={className} style={{ aspectRatio: "1 / 1", width: "100%" }} />;
}
