import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteFixedCost, financeOverview, saveFixedCost } from "@/lib/commercial/crm.functions";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { formatMoney } from "@/lib/commercial/commission-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/financeiro")({
  // Só o super admin vê a faturação; o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Faturamento, cash collect, comissões e custos fixos do Comercial." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Finance,
  pendingComponent: PageSkeleton,
});

type Tab = "resumo" | "comissoes" | "custos" | "anual";
const TABS: [Tab, string][] = [["resumo", "Resumo"], ["comissoes", "Fixos e comissões"], ["custos", "Custos fixos"], ["anual", "Visão anual"]];
const chip = (on: boolean) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`;
const monthName = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", timeZone: "UTC" });
const money = (totals: Record<string, number>) => Object.entries(totals).map(([c, v]) => formatMoney(v, c)).join(" + ") || formatSaleAmount(0);

function Finance() {
  const qc = useQueryClient();
  const nowKey = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }).slice(0, 7);
  const [year, setYear] = useState(Number(nowKey.slice(0, 4)));
  const [tab, setTab] = useState<Tab>("resumo");
  const [monthKey, setMonthKey] = useState(nowKey);
  const q = useQuery({ queryKey: ["commercial-finance", year], queryFn: () => financeOverview({ data: { year } }), refetchInterval: 120_000 });
  const [name, setName] = useState(""); const [amount, setAmount] = useState("");
  const d = q.data;
  const months = d?.months ?? [];
  const m = months.find(x => x.monthKey === monthKey) ?? months.find(x => x.monthKey.startsWith(String(year)) && x.monthKey <= nowKey && x.sales > 0) ?? months[0];
  const fixed = (d?.fixedCosts ?? []).reduce((t, c) => t + c.amount_cents, 0);
  const eurCommission = m?.commissions.EUR ?? 0;
  const otherCommission = Object.fromEntries(Object.entries(m?.commissions ?? {}).filter(([c]) => c !== "EUR"));

  async function addCost(e: React.FormEvent) {
    e.preventDefault();
    const cents = Math.round(Number(amount.trim().replace(",", ".")) * 100);
    if (!name.trim() || !Number.isFinite(cents) || cents < 0) { toast.error("Indica o nome e um valor válido."); return; }
    try { await saveFixedCost({ data: { name, amountCents: cents } }); setName(""); setAmount(""); await qc.invalidateQueries({ queryKey: ["commercial-finance"] }); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível guardar."); }
  }
  async function removeCost(id: string) {
    try { await deleteFixedCost({ data: { id } }); await qc.invalidateQueries({ queryKey: ["commercial-finance"] }); } catch { toast.error("Não foi possível apagar."); }
  }

  const tiles = m ? [
    ["Faturamento bruto", formatSaleAmount(m.grossCents), `${m.sales} ${m.sales === 1 ? "venda" : "vendas"}`],
    ["Cash collect", formatSaleAmount(m.cashCents), "O que já entrou destas vendas"],
    ["A receber", formatSaleAmount(m.grossCents - m.cashCents), "Prestações por cobrar"],
    ["Comissões", money(m.commissions), "Vendas fechadas, recuperação e prestações pagas"],
    ["Custos fixos", formatSaleAmount(fixed), d?.fixedCostsReady ? "Por mês" : "Por ativar"],
    ["Resultado (EUR)", formatSaleAmount(m.cashCents - eurCommission - fixed), Object.keys(otherCommission).length ? `Sem contar ${money(otherCommission)} de comissões` : "Cash collect − comissões − custos fixos"],
  ] : [];

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Financeiro</h1><p className="mt-1 text-sm text-muted-foreground">Só vendas do Comercial. Visível apenas para ti.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Financeiro" className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={chip(tab === k)}>{l}</button>)}</div>
        <select aria-label="Ano" value={year} onChange={e => { const y = Number(e.target.value); setYear(y); setMonthKey(y === Number(nowKey.slice(0, 4)) ? nowKey : `${y}-12`); }} className="h-9 rounded-xl border border-border bg-card px-3 text-xs">{[0, 1, 2].map(i => Number(nowKey.slice(0, 4)) - i).map(y => <option key={y} value={y}>{y}</option>)}</select>
      </div>
    </section>
    {!d && <p className="p-8 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar o financeiro." : "A carregar…"}</p>}

    {d && tab === "resumo" && <>
      <div role="tablist" aria-label="Mês" className="flex w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1 [scrollbar-width:none]">{months.map(x => <button key={x.monthKey} type="button" role="tab" aria-selected={m?.monthKey === x.monthKey} onClick={() => setMonthKey(x.monthKey)} className={`${chip(m?.monthKey === x.monthKey)} capitalize`}>{monthName(x.monthKey).slice(0, 3)}</button>)}</div>
      <section aria-label="Resumo do mês" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map(([l, v, h]) => <div key={l} className="rounded-2xl border border-border bg-card p-4 sm:p-5"><p className="truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{l}</p><p className="mt-2 text-2xl font-bold tabular-nums">{v}</p><p className="mt-1.5 truncate text-xs text-muted-foreground">{h}</p></div>)}
      </section>
    </>}

    {d && tab === "comissoes" && <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-[15px] font-semibold">Comissões de {year}</h2>
      <p className="mt-1 text-xs text-muted-foreground">Somam-se as comissões de cada venda (closer, SDR e recuperação de vendas) e das prestações pagas. As regras de comissão definem-se em Equipa.</p>
      <ul className="mt-3 divide-y divide-border text-sm">
        {d.commissionsByPerson.map(p => <li key={p.id} className="flex items-center justify-between gap-3 py-2.5"><span>{p.name}</span><span className="font-semibold tabular-nums">{money(p.totals)}</span></li>)}
        {!d.commissionsByPerson.length && <li className="py-6 text-center text-muted-foreground">Ainda sem comissões neste ano.</li>}
      </ul>
      <p className="mt-4 border-t border-border pt-3 text-sm">Custos fixos por mês: <span className="font-semibold tabular-nums">{formatSaleAmount(fixed)}</span></p>
    </section>}

    {d && tab === "custos" && <section className="space-y-3">
      {!d.fixedCostsReady && <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">Os custos fixos ainda não estão ativos: falta aplicar na base de dados a migração <span className="font-mono text-xs">0048_commercial_materials_costs</span>.</p>}
      {d.fixedCostsReady && <form onSubmit={addCost} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
        <Input required placeholder="Custo (ex.: ferramentas)" value={name} onChange={e => setName(e.target.value)} maxLength={120} />
        <Input required inputMode="decimal" placeholder="Valor por mês (€)" value={amount} onChange={e => setAmount(e.target.value)} />
        <Button type="submit">Adicionar</Button>
      </form>}
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
        {d.fixedCosts.map(c => <li key={c.id} className="flex items-center justify-between gap-3 py-3"><span>{c.name}</span><span className="flex items-center gap-3"><span className="font-semibold tabular-nums">{formatSaleAmount(c.amount_cents)}</span><button type="button" onClick={() => removeCost(c.id)} aria-label={`Apagar ${c.name}`} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="h-4 w-4" /></button></span></li>)}
        {!d.fixedCosts.length && <li className="py-6 text-center text-muted-foreground">Sem custos fixos registados.</li>}
      </ul>
    </section>}

    {d && tab === "anual" && <div className="overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-border">{["Mês", "Vendas", "Faturamento bruto", "Cash collect", "A receber", "Comissões"].map(h => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>
        {months.map(x => <tr key={x.monthKey} className="border-b border-border last:border-0"><td className="px-4 py-3 capitalize">{monthName(x.monthKey)}</td><td className="px-4 py-3 tabular-nums">{x.sales}</td><td className="px-4 py-3 font-medium tabular-nums">{formatSaleAmount(x.grossCents)}</td><td className="px-4 py-3 tabular-nums">{formatSaleAmount(x.cashCents)}</td><td className="px-4 py-3 tabular-nums">{formatSaleAmount(x.grossCents - x.cashCents)}</td><td className="px-4 py-3 tabular-nums">{money(x.commissions)}</td></tr>)}
        <tr className="bg-muted/40 font-semibold"><td className="px-4 py-3">Total {year}</td><td className="px-4 py-3 tabular-nums">{months.reduce((t, x) => t + x.sales, 0)}</td><td className="px-4 py-3 tabular-nums">{formatSaleAmount(months.reduce((t, x) => t + x.grossCents, 0))}</td><td className="px-4 py-3 tabular-nums">{formatSaleAmount(months.reduce((t, x) => t + x.cashCents, 0))}</td><td className="px-4 py-3 tabular-nums">{formatSaleAmount(months.reduce((t, x) => t + x.grossCents - x.cashCents, 0))}</td><td className="px-4 py-3" /></tr>
      </tbody></table></div>}
  </div>;
}
