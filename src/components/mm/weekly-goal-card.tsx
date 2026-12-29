import { useEffect, useState } from "react";
import { Flame } from "lucide-react";
import { useLearningStreak } from "@/hooks/use-learning-streak";
import {
  StreakCelebration,
  markStreakCelebrated,
  shouldCelebrateStreak,
} from "@/components/mm/streak-celebration";
import { WEEKLY_GOAL_MINUTES, lisbonDay } from "@/lib/learning-activity";
import { cn } from "@/lib/utils";

const DAY_LABELS = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Segunda a domingo da semana atual (fuso de Lisboa). */
function thisWeek(): string[] {
  const today = new Date();
  const dow = (Number(new Date(lisbonDay(today) + "T12:00:00").getDay()) + 6) % 7; // 0 = segunda
  const out: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    out.push(lisbonDay(new Date(today.getTime() + (i - dow) * 86_400_000)));
  }
  return out;
}

/** Meta semanal: anel de minutos, dias ativos e sequência. */
export function WeeklyGoalCard({ className }: { className?: string }) {
  const { streak, loaded } = useLearningStreak();
  const current = streak?.current_streak ?? 0;
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    if (!loaded) return;
    if (!shouldCelebrateStreak(current)) return;
    markStreakCelebrated(current);
    const t = window.setTimeout(() => setCelebrate(true), 600);
    return () => window.clearTimeout(t);
  }, [loaded, current]);

  if (!loaded) {
    return <div className={cn("min-h-[300px] animate-pulse lg:min-h-[190px] rounded-[28px] bg-surface-1 ring-1 ring-border", className)} />;
  }

  const weekMinutes = streak?.week_minutes ?? 0;
  const pct = Math.min(100, Math.round((weekMinutes / WEEKLY_GOAL_MINUTES) * 100));
  const left = Math.max(0, WEEKLY_GOAL_MINUTES - weekMinutes);
  const active = new Set(streak?.active_days ?? []);
  const today = lisbonDay();
  const days = thisWeek();
  const ring = `conic-gradient(var(--color-primary) 0 ${pct}%, color-mix(in oklab, var(--color-foreground) 9%, transparent) ${pct}% 100%)`;

  return (
    <>
      <StreakCelebration open={celebrate} streak={current} onClose={() => setCelebrate(false)} />
      <section className={cn("flex flex-col gap-5 rounded-[28px] bg-surface-1 p-6 ring-1 ring-border md:p-7 lg:grid lg:grid-cols-[1.1fr_1.3fr_auto] lg:items-center lg:gap-x-10", className)}>
        <p className="type-eyebrow lg:col-span-full">Meta da semana</p>
        <div className="flex items-center gap-5">
          <div className="flex h-[104px] w-[104px] shrink-0 items-center justify-center rounded-full" style={{ background: ring }} role="img" aria-label={`${weekMinutes} de ${WEEKLY_GOAL_MINUTES} minutos esta semana`}>
            <div className="flex h-[88px] w-[88px] flex-col items-center justify-center rounded-full bg-surface-1">
              <span className="font-display text-[26px] leading-none tracking-tight text-foreground tabular-nums">{weekMinutes}</span>
              <span className="mt-1 text-[11px] text-muted-foreground">de {WEEKLY_GOAL_MINUTES} min</span>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {left === 0 ? (
              <>Meta cumprida. <strong className="text-foreground">Excelente semana!</strong></>
            ) : (
              <>Faltam <strong className="text-foreground">{left} min</strong> para cumprires a meta desta semana.</>
            )}
          </p>
        </div>
        <div className="grid grid-cols-7 gap-1.5" aria-label="Dias com atividade esta semana">
          {days.map((day) => {
            const on = active.has(day);
            const future = day > today;
            return (
              <div key={day} className="flex flex-col items-center gap-1.5">
                <span
                  className={cn(
                    "h-7 w-full rounded-lg transition",
                    on ? "bg-primary" : future ? "bg-surface-2/60" : "bg-surface-2",
                    day === today && !on && "ring-1 ring-primary/50",
                  )}
                  aria-label={`${day}: ${on ? "ativo" : "sem atividade"}`}
                />
                <span className={cn("text-[10px]", day === today ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  {DAY_LABELS[new Date(day + "T12:00:00").getDay()]}
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-auto flex items-center gap-3 lg:mt-0 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted-foreground">
          <Flame className={cn("h-[18px] w-[18px] shrink-0", current > 0 ? "text-primary" : "text-muted-foreground")} />
          {current > 0 ? (
            <span>
              <strong className="text-foreground">{current} {current === 1 ? "dia" : "dias"}</strong> seguidos a aprender
            </span>
          ) : (
            <span>Vê uma aula hoje para começares a tua sequência.</span>
          )}
        </div>
      </section>
    </>
  );
}
