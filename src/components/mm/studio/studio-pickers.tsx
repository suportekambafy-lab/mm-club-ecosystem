import { Check, Plus } from "lucide-react";
import { StyleArt } from "@/components/mm/studio/studio-art";

const ART_MOODS = ["luxo", "tecnologia", "premium", "fitness", "elegante", "moda"];
import { useState, type ReactNode } from "react";
import { ProductDrawer } from "@/components/mm/studio/product-drawer";
import { useStudio } from "@/lib/studio-context";
import { cn } from "@/lib/utils";

type ProductRow = { id?: unknown; name?: unknown; photos?: unknown };

/** Product choice as picture cards, plus "Sem produto" and a shortcut to add one. */
export function ProductPicker({
  products,
  value,
  onChange,
}: {
  products: Array<Record<string, unknown>>;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const rows = products as ProductRow[];
  const { refresh } = useStudio();
  const [adding, setAdding] = useState(false);
  return (
    <div className="mx-auto max-w-3xl space-y-4 text-center">
      {adding && (
        <ProductDrawer
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            refresh();
            if (id) onChange(id);
          }}
        />
      )}
      <div className="grid grid-cols-3 gap-3 text-left sm:grid-cols-4 md:grid-cols-5">
        {rows.map((p, index) => {
          const id = String(p.id);
          const photo = Array.isArray(p.photos) ? (p.photos[0] as string | undefined) : undefined;
          const active = value === id;
          return (
            <button key={id} type="button" onClick={() => onChange(id)} className="group text-left">
              <span
                className={cn(
                  "relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-background/50 ring-1 transition",
                  active ? "ring-2 ring-primary ring-offset-2 ring-offset-[color:var(--surface-1)]" : "ring-border group-hover:ring-primary/40",
                )}
              >
                {photo ? (
                  <img src={photo} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                ) : (
                  <StyleArt id={ART_MOODS[index % ART_MOODS.length]} className="h-full w-full" />
                )}
                {active && (
                  <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </span>
              <span className={cn("mt-1.5 block truncate text-xs font-medium", active ? "text-foreground" : "text-muted-foreground")}>
                {String(p.name ?? "Produto")}
              </span>
            </button>
          );
        })}
        <button type="button" onClick={() => setAdding(true)} className="group text-left">
          <span className="flex aspect-square items-center justify-center rounded-2xl border-[1.5px] border-dashed border-border text-muted-foreground transition group-hover:border-primary/50 group-hover:text-primary">
            <Plus className="h-5 w-5" />
          </span>
          <span className="mt-1.5 block text-xs font-medium text-muted-foreground">Adicionar</span>
        </button>
      </div>
      <button
        type="button"
        onClick={() => onChange(null)}
        className={cn(
          "rounded-full border px-4 py-2 text-xs font-medium transition",
          value === null ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
        )}
      >
        {value === null && <Check className="mr-1 inline h-3 w-3" />}
        Sem produto específico
      </button>
      {rows.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Ainda não tens produtos. Podes continuar sem produto, ou adicionar um para a IA mostrar o produto real.
        </p>
      )}
    </div>
  );
}

/** A big selectable option with a title and a one-line explanation. */
export function OptionCard({ active, onClick, title, hint }: { active: boolean; onClick: () => void; title: string; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative rounded-2xl border p-4 text-left transition",
        active ? "border-primary bg-primary/10" : "border-border bg-background/40 hover:border-primary/40",
      )}
    >
      {active && (
        <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="h-3 w-3" />
        </span>
      )}
      <p className="pr-6 text-[15px] font-semibold text-foreground">{title}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </button>
  );
}

export function ChoiceRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
