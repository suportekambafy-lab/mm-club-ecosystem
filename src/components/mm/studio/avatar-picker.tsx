import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Package, Plus } from "lucide-react";
import { listAvatars } from "@/lib/studio.functions";
import { AVATAR_ACTIONS, type AvatarAction } from "@/lib/studio-config";
import { cn } from "@/lib/utils";

export function useAvatars() {
  const fn = useServerFn(listAvatars);
  return useQuery({ queryKey: ["studio", "avatars"], queryFn: () => fn() });
}

/** "Quem mostra o produto?": only the product, or one of the member's avatars plus what they do. */
export function AvatarStep({
  value,
  onChange,
  action,
  onAction,
  noneTitle = "Sem pessoa",
  noneLabel = "Só o produto",
  showActions = true,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  action?: AvatarAction;
  onAction?: (a: AvatarAction) => void;
  /** Texts of the "no avatar" card. */
  noneTitle?: string;
  noneLabel?: string;
  showActions?: boolean;
}) {
  const { data: avatars = [], isLoading } = useAvatars();

  return (
    <div className="mx-auto max-w-3xl space-y-6 text-center">
      <div className="grid grid-cols-3 gap-3 text-left sm:grid-cols-4 md:grid-cols-5">
        <button type="button" onClick={() => onChange(null)} className="group text-left">
          <span
            className={cn(
              "relative flex aspect-[3/4] flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl bg-background/50 text-muted-foreground ring-1 transition",
              value === null ? "ring-2 ring-primary ring-offset-2 ring-offset-[color:var(--surface-1)]" : "ring-border group-hover:ring-primary/40",
            )}
          >
            <Package className="h-6 w-6" />
            <span className="px-2 text-center text-[11px]">{noneTitle}</span>
            {value === null && <Tick />}
          </span>
          <span className={cn("mt-1.5 block truncate text-xs font-medium", value === null ? "text-foreground" : "text-muted-foreground")}>
            {noneLabel}
          </span>
        </button>

        {isLoading &&
          Array.from({ length: 2 }).map((_, i) => <span key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-surface-2 ring-1 ring-border" />)}

        {avatars.map((a) => {
          const active = value === a.id;
          return (
            <button key={a.id} type="button" onClick={() => onChange(a.id)} className="group text-left">
              <span
                className={cn(
                  "relative block aspect-[3/4] overflow-hidden rounded-2xl bg-background/50 ring-1 transition",
                  active ? "ring-2 ring-primary ring-offset-2 ring-offset-[color:var(--surface-1)]" : "ring-border group-hover:ring-primary/40",
                )}
              >
                <img src={a.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                {active && <Tick />}
              </span>
              <span className={cn("mt-1.5 block truncate text-xs font-medium", active ? "text-foreground" : "text-muted-foreground")}>{a.name}</span>
            </button>
          );
        })}

        <Link to="/ferramentas/studio/avatares" className="group text-left">
          <span className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-border text-muted-foreground transition group-hover:border-primary/50 group-hover:text-primary">
            <Plus className="h-5 w-5" />
            <span className="px-2 text-center text-[11px]">Criar avatar</span>
          </span>
          <span className="mt-1.5 block text-xs font-medium text-muted-foreground">Novo</span>
        </Link>
      </div>

      {value && showActions && onAction && (
        <div>
          <p className="mb-3 text-sm font-semibold text-foreground">O que faz com o produto?</p>
          <div className="flex flex-wrap justify-center gap-2">
            {AVATAR_ACTIONS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onAction(a.id)}
                className={cn(
                  "rounded-full border px-4 py-2 text-xs font-medium transition",
                  action === a.id
                    ? "border-primary bg-primary text-primary-foreground shadow-[0_10px_30px_-15px_oklch(0.82_0.13_82/0.7)]"
                    : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
                )}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Tick() {
  return (
    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
      <Check className="h-3 w-3" />
    </span>
  );
}
