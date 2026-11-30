import { useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export type WizardStep = {
  /** Short name shown in the step list ("Produto"). */
  label: string;
  /** The question asked on this step ("Qual é o produto?"). */
  title: string;
  hint?: string;
  content: ReactNode;
  /** When false, "Continuar" is disabled. Defaults to true. */
  ready?: boolean;
};

/**
 * One question at a time: progress bar, the current question, Voltar / Continuar.
 * The last step shows `finish` (the generate button) instead of "Continuar".
 * Steps already visited can be reopened from the step list.
 */
export function StudioWizard({
  steps,
  finish,
  className,
  onStep,
}: {
  steps: WizardStep[];
  finish: ReactNode;
  className?: string;
  /** Told which step is showing, e.g. to show extra content under the first one. */
  onStep?: (index: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;
  const ready = step.ready !== false;

  const go = (i: number) => {
    setIndex(i);
    onStep?.(i);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <section className={cn("mx-auto w-full max-w-5xl", className)}>
      <div className="text-center">
        <div className="flex items-center justify-center gap-1.5">
          {steps.map((s, i) => (
            <span
              key={s.label}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index ? "w-12 bg-primary" : i < index ? "w-8 bg-primary" : "w-8 bg-surface-2 ring-1 ring-border",
              )}
            />
          ))}
        </div>
        <p className="mt-3 text-xs font-semibold text-muted-foreground">
          Passo {index + 1} de {steps.length} · {step.label}
        </p>
        <h2 className="mt-1.5 font-display text-[28px] leading-tight tracking-tight text-foreground md:text-[40px]">
          {step.title}
        </h2>
        {step.hint && <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground md:text-[15px]">{step.hint}</p>}
      </div>

      <div className="mt-7 md:mt-9">{step.content}</div>

      <div className="sticky bottom-24 z-10 mt-8 flex items-center justify-between gap-3 rounded-full bg-background/85 p-1.5 ring-1 ring-border backdrop-blur-xl md:bottom-4 md:mt-10">
        {index > 0 ? (
          <button
            type="button"
            onClick={() => go(index - 1)}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-surface-1 px-5 py-3 text-sm font-semibold text-foreground ring-1 ring-border transition hover:ring-primary/40"
          >
            <ChevronLeft className="h-4 w-4" /> Voltar
          </button>
        ) : (
          <span />
        )}
        {last ? (
          finish
        ) : (
          <button
            type="button"
            disabled={!ready}
            onClick={() => go(index + 1)}
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-[0_12px_40px_-14px_oklch(0.82_0.13_82/0.7)] transition hover:brightness-110",
              !ready && "cursor-not-allowed opacity-40 shadow-none",
            )}
          >
            Continuar <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  );
}

/** Small "Escolhe uma opção para continuar" helper shown under a step when nothing is picked yet. */
export function WizardNeedsChoice({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="mt-3 text-xs text-muted-foreground">Escolhe uma opção para continuar.</p>;
}
