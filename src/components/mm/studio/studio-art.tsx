import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { thumbSrc } from "@/components/mm/studio/media-thumb";

/** Colour mood for each style id (image, video and logo styles share ids where they overlap). */
const MOODS: Record<string, { bg: string; glow: string; ink: string; light?: boolean }> = {
  luxo: { bg: "#2a1d10", glow: "#d4a656", ink: "#f2d6a6" },
  dark_luxury: { bg: "#120d08", glow: "#b88a3a", ink: "#e9c98a" },
  escuro: { bg: "#0d0c0b", glow: "#9c7a3c", ink: "#e2c590" },
  premium: { bg: "#2a1219", glow: "#a0485e", ink: "#f0c4cf" },
  minimalista: { bg: "#d9d6d1", glow: "#ffffff", ink: "#7d776f", light: true },
  apple: { bg: "#f3f3f1", glow: "#ffffff", ink: "#1d1d1f", light: true },
  claro: { bg: "#f6efe4", glow: "#ffffff", ink: "#b99566", light: true },
  estudio: { bg: "#c9c6c1", glow: "#f5f3ef", ink: "#4a4640", light: true },
  tecnologia: { bg: "#0b1424", glow: "#2f7bff", ink: "#9fd0ff" },
  cinematografico: { bg: "#10171c", glow: "#3f6b7c", ink: "#d5b88a" },
  moda: { bg: "#1b0f1a", glow: "#d6407a", ink: "#ffd0e2" },
  beleza: { bg: "#f1dbe0", glow: "#fff4f6", ink: "#b45f7a", light: true },
  beauty: { bg: "#f1dbe0", glow: "#fff4f6", ink: "#b45f7a", light: true },
  comida: { bg: "#2b160a", glow: "#e07a2c", ink: "#ffd2a3" },
  fitness: { bg: "#0f1f16", glow: "#3fbf6f", ink: "#c8f5d6" },
  elegante: { bg: "#2a2620", glow: "#cbb796", ink: "#efe3cc" },
  lifestyle: { bg: "#3a2a1c", glow: "#d39a62", ink: "#f6dcc0" },
  ugc: { bg: "#1f2430", glow: "#8a9bbd", ink: "#e3e9f6" },
};
const FALLBACK = { bg: "#1b1916", glow: "#a88a52", ink: "#efe0b8" };

export function moodOf(id: string) {
  return MOODS[id] ?? FALLBACK;
}

/** The illustration shown on a style card: the member's own product photo on the style's mood, or a simple bottle. */
export function StyleArt({ id, photo, className }: { id: string; photo?: string | null; className?: string }) {
  const m = moodOf(id);
  return (
    <div
      className={cn("relative flex items-center justify-center overflow-hidden", className)}
      style={{ background: `radial-gradient(110% 85% at 30% 15%, ${m.glow}66, transparent 62%), linear-gradient(165deg, ${m.bg}, ${m.light ? m.bg : "#0c0b0a"})` }}
    >
      {photo ? (
        <img
          src={thumbSrc(photo, 640)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-[62%] w-[62%] rounded-xl object-cover shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)]"
        />
      ) : (
        <svg viewBox="0 0 100 100" className="h-1/2 w-1/2" style={{ color: m.ink }} aria-hidden>
          <path d="M42 10h16v12l6 8v58a4 4 0 0 1-4 4H40a4 4 0 0 1-4-4V30l6-8z" fill="currentColor" opacity=".92" />
          <rect x="40" y="48" width="20" height="18" rx="2" fill="#000" opacity=".16" />
        </svg>
      )}
    </div>
  );
}

/** Big picture card: an illustration on top, title and one line underneath. */
export function VisualCard({
  active,
  onClick,
  title,
  hint,
  art,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  hint?: string;
  art: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative flex flex-col rounded-[20px] bg-surface-1 p-2.5 text-left ring-1 transition",
        active ? "ring-2 ring-primary" : "ring-border hover:ring-primary/40",
      )}
    >
      <div className="overflow-hidden rounded-[14px]">
        <div className="transition duration-500 group-hover:scale-[1.03]">{art}</div>
      </div>
      {active && (
        <span className="absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
      <span className="mt-3 px-1.5 text-[15px] font-semibold text-foreground">{title}</span>
      {hint && <span className="mt-0.5 px-1.5 pb-1.5 text-xs leading-snug text-muted-foreground">{hint}</span>}
    </button>
  );
}

/** Card for a size/format: draws the frame shape (1:1, 4:5, 9:16, 16:9). */
export function FormatCard({ active, onClick, label, aspect }: { active: boolean; onClick: () => void; label: string; aspect: string }) {
  const [w, h] = aspect.split(":").map(Number);
  const box = 56;
  const scale = box / Math.max(w, h);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-3 rounded-[18px] p-4 text-center ring-1 transition",
        active ? "bg-primary/10 ring-2 ring-primary" : "bg-surface-1 ring-border hover:ring-primary/40",
      )}
    >
      <span className="flex h-16 items-center justify-center">
        <span
          className={cn("rounded-md border-2", active ? "border-primary bg-primary/15" : "border-muted-foreground/50")}
          style={{ width: w * scale, height: h * scale }}
        />
      </span>
      <span className="text-sm font-semibold text-foreground">{label}</span>
      <span className="-mt-2 text-[11px] text-muted-foreground">{aspect}</span>
    </button>
  );
}

/** A small rendering of each logo style using the brand's initials/name. */
export function LogoArt({ id, name }: { id: string; name: string }) {
  const clean = name.trim() || "Marca";
  const initials = clean
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const gold = "#e2b866";
  const base = "flex aspect-[4/3] items-center justify-center bg-[#f4f1ec] text-[#16130f]";
  switch (id) {
    case "monograma":
      return (
        <div className={base}>
          <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-current font-display text-2xl font-bold">{initials}</span>
        </div>
      );
    case "wordmark":
      return <div className={base}><span className="truncate px-3 font-display text-xl font-bold tracking-tight">{clean.slice(0, 12)}</span></div>;
    case "emblema":
      return (
        <div className={base}>
          <span className="flex h-20 w-16 flex-col items-center justify-center rounded-b-[28px] rounded-t-lg border-2 border-current">
            <span className="font-display text-xl font-bold">{initials}</span>
            <span className="text-[7px] tracking-[0.25em]">EST.</span>
          </span>
        </div>
      );
    case "minimalista":
      return <div className={base}><span className="text-3xl font-light tracking-[0.3em]">{initials}</span></div>;
    case "luxo":
      return (
        <div className={cn(base, "overflow-hidden bg-[#111] px-3")}>
          <span style={{ color: gold, fontFamily: "Georgia, serif" }} className="truncate text-base tracking-[0.3em]">{clean.slice(0, 9).toUpperCase()}</span>
        </div>
      );
    case "geometrico":
      return (
        <div className={base}>
          <svg viewBox="0 0 60 60" className="h-16 w-16"><circle cx="22" cy="30" r="16" fill="none" stroke="currentColor" strokeWidth="3" /><rect x="26" y="14" width="26" height="32" fill="none" stroke="currentColor" strokeWidth="3" /></svg>
        </div>
      );
    case "organico":
      return (
        <div className={base}>
          <svg viewBox="0 0 60 60" className="h-16 w-16 text-[#4d7a52]"><path d="M30 52C12 40 10 20 30 8c20 12 18 32 0 44z" fill="currentColor" /><path d="M30 50V14" stroke="#f4f1ec" strokeWidth="2" /></svg>
        </div>
      );
    case "tech":
      return (
        <div className={cn(base, "bg-[#0b1424] text-[#7cc0ff]")}>
          <span className="flex items-center gap-2 font-mono text-xl font-bold"><span className="h-6 w-6 rotate-45 rounded-[5px] bg-current" />{initials}</span>
        </div>
      );
    case "vintage":
      return (
        <div className={cn(base, "bg-[#efe4cf] text-[#5a3a1e]")}>
          <span className="rounded-full border-[3px] border-double border-current px-4 py-3 text-center" style={{ fontFamily: "Georgia, serif" }}>
            <span className="block text-lg font-bold">{initials}</span>
            <span className="block text-[7px] tracking-[0.3em]">DESDE</span>
          </span>
        </div>
      );
    case "mascote":
      return (
        <div className={base}>
          <svg viewBox="0 0 60 60" className="h-16 w-16"><circle cx="30" cy="32" r="20" fill="#e2b866" /><circle cx="23" cy="29" r="3" fill="#16130f" /><circle cx="37" cy="29" r="3" fill="#16130f" /><path d="M23 39q7 6 14 0" stroke="#16130f" strokeWidth="2.5" fill="none" /><path d="M14 18l6 8M46 18l-6 8" stroke="#16130f" strokeWidth="3" /></svg>
        </div>
      );
    default:
      return <div className={base}><span className="font-display text-2xl font-bold">{initials}</span></div>;
  }
}
