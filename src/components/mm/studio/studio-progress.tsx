import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Estimated progress for AI jobs that don't report their own: rises quickly at first,
 * slows down near the end and holds at 97% until the job finishes, then shows 100%.
 */
export function useEstimatedProgress(active: boolean, expectedSeconds: number): number {
  const [pct, setPct] = useState(0);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      if (startedAt.current !== null) {
        setPct(100);
        const t = setTimeout(() => setPct(0), 900);
        startedAt.current = null;
        return () => clearTimeout(t);
      }
      return;
    }
    startedAt.current = Date.now();
    setPct(2);
    const id = setInterval(() => {
      const elapsed = (Date.now() - (startedAt.current ?? Date.now())) / 1000;
      // 1 - e^(-t/τ): ~63% at the expected time, ~86% at twice that, never above 97.
      const value = 97 * (1 - Math.exp(-elapsed / (expectedSeconds * 0.85)));
      setPct((p) => Math.max(p, Math.min(97, Math.round(value))));
    }, 400);
    return () => clearInterval(id);
  }, [active, expectedSeconds]);

  return pct;
}

const STAGES: [number, string][] = [
  [0, "A preparar"],
  [20, "A compor a cena"],
  [55, "A desenhar os detalhes"],
  [85, "A dar os últimos retoques"],
  [100, "Pronto"],
];

export function stageFor(pct: number): string {
  let label = STAGES[0][1];
  for (const [min, l] of STAGES) if (pct >= min) label = l;
  return label;
}

/** A placeholder tile with a big percentage and a progress bar, shown while a creative is being made. */
export function ProgressTile({
  pct,
  label,
  className,
  style,
}: {
  pct: number;
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={cn("relative overflow-hidden rounded-[20px] bg-surface-1 ring-1 ring-border", className)}
      style={style}
    >
      <div
        className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-primary/25 via-primary/10 to-transparent transition-[height] duration-500 ease-out"
        style={{ height: `${pct}%` }}
      />
      <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_50%_40%,oklch(0.82_0.13_82/0.10),transparent_60%)]" />
      <div className="relative flex h-full flex-col items-center justify-center gap-3 p-5 text-center">
        <span className="font-display text-5xl tabular-nums tracking-tight text-foreground md:text-6xl">{pct}%</span>
        <span className="text-xs font-medium text-muted-foreground">{label ?? stageFor(pct)}</span>
        <div className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-background/60 ring-1 ring-border">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}
