import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type DayBar = { day: string; cents: number; n?: number };

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "29/11 · domingo" a partir de "2026-11-29". */
function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")} · ${wd}`;
}

/**
 * Barras por dia com uma caixinha que mostra a data, o valor e o número de vendas.
 * Abre ao passar o rato e com um toque no telemóvel (arrastar o dedo também funciona).
 */
export function DayBars({ days, max, barClass, minPct = 1, format, className, dark, unit = ["venda", "vendas"], children }: {
  days: DayBar[];
  max: number;
  barClass: (d: DayBar, i: number, active: boolean) => string;
  minPct?: number;
  format: (cents: number) => string;
  className?: string;
  dark?: boolean;
  /** Como se chama cada coisa contada no dia (singular, plural). */
  unit?: [string, string];
  children?: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // No telemóvel a caixinha fica aberta até tocar fora do gráfico.
  useEffect(() => {
    if (active == null) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setActive(null); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [active]);

  const pick = (clientX: number) => {
    const el = ref.current;
    if (!el || !days.length) return;
    const r = el.getBoundingClientRect();
    const i = Math.floor(((clientX - r.left) / r.width) * days.length);
    setActive(Math.min(days.length - 1, Math.max(0, i)));
  };

  const d = active != null ? days[active] : null;
  const pos = active != null ? (active + 0.5) / days.length : 0;

  return (
    <div
      ref={ref}
      className={cn("relative flex touch-pan-y items-end gap-[3px]", className)}
      onPointerMove={e => pick(e.clientX)}
      onPointerDown={e => pick(e.clientX)}
      onPointerLeave={e => { if (e.pointerType === "mouse") setActive(null); }}
    >
      {days.map((x, i) => (
        <div
          key={x.day}
          className={cn("flex-1 rounded-t-[3px] transition-colors", barClass(x, i, i === active))}
          style={{ height: `${Math.max((x.cents / max) * 100, x.cents ? Math.max(minPct, 3) : minPct)}%` }}
        />
      ))}
      {children}
      {d && (
        <div
          role="tooltip"
          className={cn(
            "pointer-events-none absolute bottom-full z-20 mb-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs shadow-lg",
            dark ? "border border-[#2b4b68] bg-[#0a2438] text-white" : "border border-border bg-popover text-popover-foreground",
          )}
          style={{ left: `${pos * 100}%`, transform: `translateX(${pos < 0.15 ? "-10%" : pos > 0.85 ? "-90%" : "-50%"})` }}
        >
          <p className={cn("text-[11px]", dark ? "text-[#a9b8c6]" : "text-muted-foreground")}>{dayLabel(d.day)}</p>
          <p className="font-semibold tabular-nums">{format(d.cents)}</p>
          {d.n != null && <p className={cn("text-[11px]", dark ? "text-[#a9b8c6]" : "text-muted-foreground")}>{d.n} {d.n === 1 ? unit[0] : unit[1]}</p>}
        </div>
      )}
    </div>
  );
}
