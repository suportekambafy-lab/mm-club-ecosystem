import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteMaterial, listMaterials, saveMaterial } from "@/lib/commercial/crm.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/materiais")({
  head: () => ({ meta: [{ title: "Materiais — Comercial MM Club" }, { name: "description", content: "Biblioteca e provas sociais da equipa comercial." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Materials,
  pendingComponent: PageSkeleton,
});

type Kind = "biblioteca" | "prova_social";
const KINDS: [Kind, string][] = [["biblioteca", "Biblioteca"], ["prova_social", "Provas sociais"]];

function Materials() {
  const { isAdmin } = Route.useRouteContext() as { isAdmin?: boolean };
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["commercial-materials"], queryFn: () => listMaterials() });
  const [kind, setKind] = useState<Kind>("biblioteca");
  const [title, setTitle] = useState(""); const [url, setUrl] = useState(""); const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const items = (q.data?.items ?? []).filter(m => m.kind === kind);
  const ready = q.data?.ready ?? true;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await saveMaterial({ data: { kind, title, url, notes } });
      setTitle(""); setUrl(""); setNotes("");
      await qc.invalidateQueries({ queryKey: ["commercial-materials"] });
      toast.success("Material adicionado.");
    } catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível guardar."); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    try { await deleteMaterial({ data: { id } }); await qc.invalidateQueries({ queryKey: ["commercial-materials"] }); } catch { toast.error("Não foi possível apagar."); }
  }

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Materiais</h1><p className="mt-1 text-sm text-muted-foreground">Guiões, apresentações e provas sociais para a equipa usar nas calls.</p></div>
      <div role="tablist" aria-label="Tipo" className="flex w-fit items-center gap-0.5 rounded-xl border border-border bg-card p-1">
        {KINDS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${kind === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>)}
      </div>
    </section>
    {!ready && <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">Os materiais ainda não estão ativos: falta aplicar na base de dados a migração <span className="font-mono text-xs">0048_commercial_materials_costs</span>. Depois disso, este ecrã passa a guardar.</p>}
    {isAdmin && ready && <form onSubmit={add} className="grid gap-3 rounded-2xl border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto]">
      <Input required placeholder="Título" value={title} onChange={e => setTitle(e.target.value)} maxLength={160} />
      <Input type="url" placeholder="Link (https://…)" value={url} onChange={e => setUrl(e.target.value)} maxLength={1000} />
      <Input placeholder="Nota (opcional)" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} />
      <Button type="submit" disabled={busy}>Adicionar</Button>
    </form>}
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map(m => <li key={m.id} className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3"><p className="font-medium">{m.title}</p>{isAdmin && <button type="button" onClick={() => remove(m.id)} aria-label={`Apagar ${m.title}`} className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="h-4 w-4" /></button>}</div>
        {m.notes && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{m.notes}</p>}
        {m.url && /^https?:\/\//i.test(m.url) && <a href={m.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">Abrir<ExternalLink className="h-3.5 w-3.5" /></a>}
      </li>)}
    </ul>
    {q.data && ready && !items.length && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{kind === "biblioteca" ? "Ainda sem materiais na biblioteca." : "Ainda sem provas sociais."}</p>}
    {!q.data && <p className="p-8 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar os materiais." : "A carregar…"}</p>}
  </div>;
}
