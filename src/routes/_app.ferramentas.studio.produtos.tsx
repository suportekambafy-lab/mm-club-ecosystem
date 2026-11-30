import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Trash2, Package } from "lucide-react";
import { deleteProduct } from "@/lib/studio.functions";
import { useStudio } from "@/lib/studio-context";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/mm/confirm-dialog";
import { ProductDrawer, type Product } from "@/components/mm/studio/product-drawer";

export const Route = createFileRoute("/_app/ferramentas/studio/produtos")({
  component: ProdutosPage,
});


function ProdutosPage() {
  const { products, refresh } = useStudio();
  const [editing, setEditing] = useState<Product | null>(null);
  const [creating, setCreating] = useState(false);
  const { confirm: askConfirm, dialog: confirmDialog } = useConfirm();
  const del = useServerFn(deleteProduct);
  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: refresh,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl text-foreground">Biblioteca de produtos</h2>
          <p className="text-sm text-muted-foreground">Guarda uma vez. Reutiliza em cada criativo.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> Novo produto
        </button>
      </div>

      {products.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-surface-1 p-12 text-center">
          <Package className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">Ainda sem produtos. Cria o primeiro.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(products as unknown as Product[]).map((p) => (
            <div key={p.id} className="group relative overflow-hidden rounded-[20px] ring-1 ring-border bg-surface-1 p-4">
              <div className="flex gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl ring-1 ring-border bg-surface-2">
                  {p.photos?.[0] ? <img loading="lazy" decoding="async" src={p.photos[0]} alt="" className="h-full w-full object-cover" /> : <Package className="m-auto h-6 w-6 text-muted-foreground" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.category ?? "Sem categoria"}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{p.photos?.length ?? 0} foto(s)</p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => setEditing(p)} className="flex-1 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs text-foreground hover:border-primary/40">
                  Editar
                </button>
                <button
                  type="button"
                  aria-label={`Eliminar ${p.name}`}
                  onClick={async () => {
                    const ok = await askConfirm({
                      title: `Eliminar "${p.name}"?`,
                      description: "O produto e as fotos associadas saem da tua biblioteca. Esta ação não pode ser desfeita.",
                      confirmLabel: "Eliminar",
                      surface: "studio_produtos",
                      action: "delete_product",
                    });
                    if (ok) delMut.mutate(p.id);
                  }}
                  className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(creating || editing) && (
        <ProductDrawer
          initial={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            refresh();
            setCreating(false);
            setEditing(null);
          }}
        />
      )}

      {confirmDialog}
    </div>

  );
}
