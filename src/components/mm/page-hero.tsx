import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PageHeroStat = { value: ReactNode; label: string };

/**
 * Cabeçalho das páginas da área do aluno, no mesmo estilo do Início:
 * cartão escuro com brilho dourado, etiqueta, título grande, texto curto,
 * botões e (opcional) números ou uma imagem à direita.
 */
export function PageHero({
  eyebrow,
  title,
  description,
  icon: Icon,
  actions,
  stats,
  image,
  children,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  actions?: ReactNode;
  stats?: PageHeroStat[];
  image?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "hero-theme mm-stage relative isolate overflow-hidden rounded-[28px] text-foreground ring-1 ring-border",
        className,
      )}
    >
      {image && (
        <>
          <img
            src={image}
            alt=""
            aria-hidden
            decoding="async"
            className="absolute inset-y-0 right-0 -z-20 hidden h-full w-[55%] object-cover opacity-80 md:block"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-[color:var(--background)] via-[color:var(--background)]/85 to-transparent md:block"
          />
        </>
      )}
      <div className="relative flex flex-col gap-6 p-6 md:p-10">
        <div className="max-w-2xl space-y-3">
          {(eyebrow || Icon) && (
            <p className="type-eyebrow flex items-center gap-2 !text-primary">
              {Icon && <Icon className="h-3.5 w-3.5" />}
              {eyebrow}
            </p>
          )}
          <h1 className="font-display text-[34px] leading-[1.02] tracking-[-0.04em] md:text-5xl">{title}</h1>
          {description && (
            <p className="text-sm leading-relaxed text-muted-foreground md:text-base">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
        {stats && stats.length > 0 && (
          <dl className="flex flex-wrap gap-x-8 gap-y-3 border-t border-[color:var(--hairline)] pt-5">
            {stats.map((s) => (
              <div key={s.label}>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{s.label}</dt>
                <dd className="mt-1 font-display text-2xl leading-none tracking-tight tabular-nums text-foreground">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {children}
      </div>
    </section>
  );
}

/** Título de secção com número dourado (01, 02…) como no Início. */
export function SectionTitle({
  index,
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  index?: number;
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="flex min-w-0 items-end gap-4">
        {index != null && (
          <span aria-hidden className="mm-numeral font-display text-5xl leading-[0.8] md:text-6xl">
            {String(index).padStart(2, "0")}
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="type-eyebrow">{eyebrow}</p>}
          <h2 className="mt-1 font-display text-2xl leading-tight tracking-tight text-foreground md:text-[28px]">
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export const heroPrimaryBtn =
  "tap-target inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-[0_18px_50px_-18px_oklch(0.82_0.13_82_/_0.8)] transition hover:opacity-90";
export const heroGhostBtn =
  "tap-target inline-flex items-center gap-2 rounded-full bg-foreground/[0.06] px-5 py-3 text-sm font-semibold text-foreground ring-1 ring-border transition hover:bg-foreground/10";
