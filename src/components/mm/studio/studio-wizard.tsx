import { useState, type ReactNode } from "react";
import { ArrowRight, Check, ChevronLeft } from "lucide-react";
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
export function StudioWizard({ steps, finish, className }: { steps: WizardStep[]; finish: ReactNode; className?: string }) {
  const [index, setIndex] = useState(0);
  const [reached, setReached] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;
  const ready = step.ready !== false;

  const go = (i: number) => {
    setIndex(i);
    setReached((r) => Math.max(r, i));
  };

  return (
    <section className={cn("rounded-[28px] bg-surface-1 p-5 ring-1 ring-border md:p-8", className)}>
      <div className="flex items-center gap-1.5">
        {steps.map((s, i) => (
          <span
            key={s.label}
            className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= index ? "bg-primary" : "bg-surface-2")}
          />
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {steps.map((s, i) => {
          const done = i < index || (i <= reached && i !== index);
          const canOpen = i <= reached && i !== index;
          return (
            <button
              key={s.label}
              type="button"
              disabled={!canOpen}
              onClick={() => go(i)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                i === index
                  ? "bg-primary/15 text-primary"
                  : canOpen
                    ? "text-foreground hover:bg-surface-2"
                    : "text-muted-foreground/60",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full text-[9px]",
                  done ? "bg-primary text-primary-foreground" : "ring-1 ring-current",
                )}
              >
                {done ? <Check className="h-2.5 w-2.5" /> : i + 1}
              </span>
              {s.label}
            </button>
          );
        })}
      </div>

      <div className="mt-6 md:mt-8">
        <p className="text-xs font-semibold text-muted-foreground">
          Passo {index + 1} de {steps.length}
        </p>
        <h2 className="mt-1 font-display text-2xl leading-tight tracking-tight text-foreground md:text-[34px]">
          {step.title}
        </h2>
        {step.hint && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{step.hint}</p>}
      </div>

      <div className="mt-6">{step.content}</div>

      <div className="mt-8 flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        {index > 0 ? (
          <button
            type="button"
            onClick={() => go(index - 1)}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-surface-2 px-5 py-3 text-sm font-semibold text-foreground ring-1 ring-border transition hover:ring-primary/40"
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
              "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-110",
              !ready && "cursor-not-allowed opacity-40",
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
