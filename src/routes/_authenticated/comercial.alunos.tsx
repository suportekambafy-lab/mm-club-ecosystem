import { useMemo, useState } from "react";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listStudents } from "@/lib/commercial/crm.functions";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/alunos")({
  beforeLoad: ({ context }) => { const c = context as { isAdmin?: boolean; isSupport?: boolean }; if (!c.isAdmin && !c.isSupport) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Quem comprou pelo Comercial: o que contratou e o que já pagou." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Students,
  pendingComponent: PageSkeleton,
});

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "short", year: "numeric" });

function Students() {
  // O suporte consulta; gerir contas e abrir leads é de quem tem acesso total.
  const { full } = useAccess(Route.useRouteContext() as SessionAccess);
  const q = useQuery({ queryKey: ["commercial-students"], queryFn: () => listStudents(), refetchInterval: 120_000 });
  const [search, setSearch] = useState("");
  const [only, setOnly] = useState<"all" | "paying">("all");
  const all = q.data ?? [];
  const rows = useMemo(() => all.filter(s => (only === "all" || s.cashCents < s.grossCents) && `${s.name ?? ""} ${s.email ?? ""} ${s.products.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [all, search, only]);
  const gross = all.reduce((t, s) => t + s.grossCents, 0), cash = all.reduce((t, s) => t + s.cashCents, 0);
  const tiles = [["Alunos", q.data ? String(all.length) : "…"], ["Valor contratado", q.data ? formatSaleAmount(gross) : "…"], ["Já recebido", q.data ? formatSaleAmount(cash) : "…"], ["A receber", q.data ? formatSaleAmount(gross - cash) : "…"]];
  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Alunos</h1><p className="mt-1 text-sm text-muted-foreground">Quem comprou pelo Comercial, desde o início.</p></div>
      {full && <Button asChild variant="outline" size="sm" className="h-9 w-fit rounded-xl text-xs"><Link to="/comercial/utilizadores">Contas e acessos</Link></Button>}
    </section>
    <section aria-label="Resumo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(([l, v]) => <div key={l} className="rounded-2xl border border-border bg-card p-4"><p className="truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{l}</p><p className="mt-2 text-2xl font-bold tabular-nums">{v}</p></div>)}
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <Input placeholder="Procurar nome, email ou produto" value={search} onChange={e => setSearch(e.target.value)} className="max-w-xs" />
      <div role="tablist" aria-label="Filtro" className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1">
        {([["all", "Todos"], ["paying", "Com valor a receber"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={only === k} onClick={() => setOnly(k)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${only === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>)}
      </div>
    </div>
    <div className="overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-border">{["Aluno", "Produto", "Vendedor", "Última compra", "Contratado", "Já pagou", "Estado", ""].map(h => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.map(s => <tr key={s.key} className="border-b border-border last:border-0">
        <td className="px-4 py-3"><p className="font-medium">{s.name || "—"}</p><p className="text-xs text-muted-foreground">{s.email}</p></td>
        <td className="px-4 py-3">{s.products.join(", ") || "Fecho à mão"}</td>
        <td className="px-4 py-3">{s.seller ?? "—"}</td>
        <td className="whitespace-nowrap px-4 py-3">{day(s.lastAt)}</td>
        <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">{formatSaleAmount(s.grossCents)}</td>
        <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatSaleAmount(s.cashCents)}</td>
        <td className="px-4 py-3">{s.cashCents >= s.grossCents ? <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">Pago</span> : <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">{s.plan ? `${s.plan.paid}/${s.plan.cycles ?? "…"} pagas` : "A receber"}</span>}</td>
        <td className="px-4 py-3 text-right">{s.leadId && full && <Link to="/comercial/aplicacoes" search={{ lead: s.leadId }} className="text-xs text-primary hover:underline">Abrir lead</Link>}</td>
      </tr>)}</tbody></table>
      {q.data && !rows.length && <p className="p-8 text-center text-sm text-muted-foreground">Sem alunos para mostrar.</p>}
      {!q.data && <p className="p-8 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar os alunos." : "A carregar…"}</p>}
    </div>
  </div>;
}
