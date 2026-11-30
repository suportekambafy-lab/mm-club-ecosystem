import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Upload, X, Loader2, Link2, Sparkles } from "lucide-react";
import { upsertProduct } from "@/lib/studio.functions";
import { importProductFromUrl } from "@/lib/product-import.functions";
import { uploadMedia } from "@/lib/media-upload";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export type Product = {
  id: string;
  name: string;
  category: string | null;
  logo_url: string | null;
  brand_colors: string[];
  photos: string[];
  notes: string | null;
};

/** Criar/editar produto. Num produto novo, aceita o link da página da loja e preenche os campos. */
export function ProductDrawer({ initial, onClose, onSaved }: { initial?: Product; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [colors, setColors] = useState<string>((initial?.brand_colors ?? []).join(", "));
  const [photos, setPhotos] = useState<string[]>(initial?.photos ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [imported, setImported] = useState<string | null>(null);

  const importFn = useServerFn(importProductFromUrl);
  const importMut = useMutation({
    mutationFn: () => importFn({ data: { url: link.trim() } }),
    onMutate: () => {
      setErr(null);
      setImported(null);
    },
    onSuccess: (p) => {
      if (p.name) setName(p.name);
      if (p.category && !category.trim()) setCategory(p.category);
      const extra = [p.price ? `Preço: ${p.price}` : "", p.description ?? ""].filter(Boolean).join("\n");
      if (extra) setNotes((n) => (n.trim() ? `${n.trim()}\n${extra}` : extra).slice(0, 1500));
      if (p.photos.length) setPhotos((prev) => [...prev, ...p.photos].slice(0, 10));
      setImported(`Preenchido a partir de ${p.source}${p.photos.length ? ` (${p.photos.length} foto${p.photos.length > 1 ? "s" : ""})` : ""}. Confirma e guarda.`);
    },
    onError: (e) => setErr((e as Error).message),
  });

  const save = useServerFn(upsertProduct);
  const saveMut = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: initial?.id,
          name: name.trim(),
          category: category.trim() || null,
          brand_colors: colors.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8),
          photos,
          notes: notes.trim() || null,
        },
      }),
    onSuccess: (r) => onSaved(String((r as { id?: string } | null)?.id ?? initial?.id ?? "")),
    onError: (e) => setErr((e as Error).message),
  });

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    setUploading(true);
    setErr(null);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id ?? "anon";
      const uploaded: string[] = [];
      for (const f of Array.from(files).slice(0, 10)) {
        const { url } = await uploadMedia("studio-media", f, `${uid}/products`);
        uploaded.push(url);
      }
      setPhotos((prev) => [...prev, ...uploaded].slice(0, 10));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm md:items-center md:p-6" onClick={onClose}>
      <div
        className="w-full max-w-2xl overflow-hidden rounded-t-3xl border border-[color:var(--hairline)] bg-background md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border p-5">
          <h3 className="font-display text-xl text-foreground">{initial ? "Editar produto" : "Novo produto"}</h3>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
          {!initial && (
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
              <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Link2 className="h-4 w-4 text-primary" /> Tens o link da página do produto?
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Cola-o aqui e preenchemos o nome, as fotos, o preço e a descrição por ti.</p>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (link.trim() && !importMut.isPending) importMut.mutate();
                }}
              >
                <input
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  inputMode="url"
                  className={cn(inputCls, "min-w-0 flex-1")}
                  placeholder="https://loja.com/produto"
                />
                <button
                  type="submit"
                  disabled={!link.trim() || importMut.isPending}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground",
                    (!link.trim() || importMut.isPending) && "opacity-50",
                  )}
                >
                  {importMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {importMut.isPending ? "A ler…" : "Preencher"}
                </button>
              </form>
              {imported && <p className="mt-2 text-xs text-primary">{imported}</p>}
            </div>
          )}
          <Field label="Nome">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Ex.: Sérum Facial Aurora" />
          </Field>
          <Field label="Categoria">
            <input value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} placeholder="Ex.: Beleza" />
          </Field>
          <Field label="Cores da marca (separadas por vírgula)">
            <input value={colors} onChange={(e) => setColors(e.target.value)} className={inputCls} placeholder="#111111, #C9A96E" />
          </Field>
          <Field label="Descrição e notas para a IA">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={cn(inputCls, "resize-none")} placeholder="Ex.: frasco âmbar, gotas visíveis" />
          </Field>

          <Field label="Fotos do produto">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {photos.map((p, i) => (
                <div key={i} className="group relative aspect-square overflow-hidden rounded-xl ring-1 ring-border">
                  <img loading="lazy" decoding="async" src={p} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos(photos.filter((_, idx) => idx !== i))}
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 backdrop-blur transition group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {photos.length < 10 && (
                <label className="flex aspect-square cursor-pointer items-center justify-center rounded-xl border border-dashed border-border bg-surface-1 text-muted-foreground transition hover:border-primary/40 hover:text-foreground">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
                </label>
              )}
            </div>
          </Field>

          {err && <p className="text-sm text-destructive">{err}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border p-4">
          <button type="button" onClick={onClose} className="rounded-full border border-border bg-surface-1 px-4 py-2 text-sm text-muted-foreground hover:text-foreground">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!name.trim() || saveMut.isPending}
            onClick={() => saveMut.mutate()}
            className={cn("rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground", (!name.trim() || saveMut.isPending) && "opacity-50")}
          >
            {saveMut.isPending ? "A guardar…" : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border border-border bg-surface-1 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/20";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
