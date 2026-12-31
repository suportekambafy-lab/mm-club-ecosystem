import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { financeMonth, financeYear } from "@/lib/commercial/finance.functions";
import { cn } from "@/lib/utils";

export type FinanceMonth = Awaited<ReturnType<typeof financeMonth>>;
export type FinanceYear = Awaited<ReturnType<typeof financeYear>>;

export {
  addTo,
  cash,
  cashByCurrency,
  dayLabel,
  dayOf,
  monthLabel,
  monthOnly,
  todayKey,
} from "@/lib/commercial/finance-format";

export const CARD = "rounded-2xl border border-border bg-card";
export const LABEL = "text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground";
export const FIELD =
  "h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";
export const TH =
  "whitespace-nowrap px-3 py-3 text-xs font-medium text-muted-foreground first:pl-5 last:pr-5";
export const TD = "px-3 py-3.5 align-middle first:pl-5 last:pr-5";
export const GREEN = "text-[oklch(0.52_0.13_150)]";
export const ORANGE = "text-[oklch(0.6_0.15_50)]";

export function Tile({
  label,
  value,
  hint,
  tone,
  icon,
  children,
}: {
  label: ReactNode;
  value?: ReactNode;
  hint?: ReactNode;
  tone?: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={cn(CARD, "min-w-0 p-5")}>
      <p className={cn(LABEL, "flex items-center gap-2")}>
        {icon}
        {label}
      </p>
      {value != null && (
        <p
          className={cn("mt-2.5 text-2xl font-bold tabular-nums sm:text-[28px] sm:leading-9", tone)}
        >
          {value}
        </p>
      )}
      {hint && <p className="mt-1.5 text-[13px] text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}

export function Segments<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1 [scrollbar-width:none]"
    >
      {items.map(([k, l]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors",
            value === k ? "bg-primary/10 text-primary" : "text-foreground/80 hover:text-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  label,
  unit,
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
}: {
  label: string;
  unit: string;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
}) {
  const btn =
    "grid h-10 w-10 place-items-center rounded-lg text-foreground hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex w-fit items-center rounded-xl border border-border bg-card p-0.5">
      <button
        type="button"
        className={btn}
        onClick={onPrev}
        disabled={prevDisabled}
        aria-label={`${unit} anterior`}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span aria-live="polite" className="min-w-24 px-2 text-center text-sm font-medium">
        {label}
      </span>
      <button
        type="button"
        className={btn}
        onClick={onNext}
        disabled={nextDisabled}
        aria-label={`${unit} seguinte`}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {children}
    </label>
  );
}

/** Janela com formulário: título, campos e Guardar/Cancelar. */
export function FormDialog({
  title,
  description,
  submit = "Guardar",
  working = "A guardar…",
  busy,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  description?: string;
  submit?: string;
  working?: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : "sr-only"}>
            {description ?? title}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? working : submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Pending() {
  return (
    <p role="status" className={cn(CARD, "p-4 text-sm text-muted-foreground")}>
      Só leitura por agora: falta ativar esta parte do Financeiro na base de dados.
    </p>
  );
}
