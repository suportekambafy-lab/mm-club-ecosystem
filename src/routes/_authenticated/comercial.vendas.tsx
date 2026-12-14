import { Suspense, useState } from "react";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowUpRight, Receipt, TrendingUp, Wallet } from "lucide-react";
import { mySalesOptions } from "@/lib/commercial/queries";
import { formatMoney } from "@/lib/commercial/commission-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { Button } from "@/components/ui/button";
import { SalesSkeleton } from "@/components/ui/page-skeleton";
import { RegisterSaleButton, SalesBoard, SalesSignals } from "@/components/commercial/sales-board";
import { TransactionsView } from "@/components/commercial/transactions-view";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/comercial/vendas")({
  loader: ({ context }) => { void context.queryClient.prefetchQuery(mySalesOptions); },
  head: () => ({ meta: [
    { title: "Comercial MM Club" },
    { name: "description", content: "Vendas do Comercial, transações e comissões pessoais." },
    { property: "og:title", content: "Comercial MM Club" },
    { property: "og:description", content: "Resultados e comissões das tuas vendas no MM Club." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: () => <Suspense fallback={<SalesSkeleton />}><Sales /></Suspense>,
  pendingComponent: SalesSkeleton,
});

type Tab = "geral" | "registo" | "sinais" | "transacoes" | "minhas";
// As três primeiras abas são as do CRM de referência; Transações e As minhas vendas são do MM Club.
const TABS: [Tab, string][] = [["geral", "Visão geral"], ["registo", "Registo de vendas"], ["sinais", "Sinais"], ["transacoes", "Transações"], ["minhas", "As minhas vendas"]];

const chip = (on: boolean) => cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");

/** Super admin: todas as vendas do Comercial, as transações e as suas próprias vendas. A equipa vê só as suas. */
function Sales() {
  const access = useAccess(Route.useRouteContext() as SessionAccess);
  if (access.full) return <AdminSales />;
  // SDR, closers e suporte veem todas as vendas do Comercial e podem corrigir o closer e o SDR (Victor, 14/12/2026).
  // Registar vendas e Transações continuam só para quem tem acesso total. Quem é SDR ou closer tem também as suas vendas.
  return <SupportSales withOwn={access.team} canOpenLead={access.team} />;
}

function SupportSales({ withOwn, canOpenLead }: { withOwn: boolean; canOpenLead: boolean }) {
  const [tab, setTab] = useState<Tab>("geral");
  const tabs = TABS.filter(([k]) => k === "geral" || k === "registo" || k === "sinais" || (withOwn && k === "minhas"));
  return <div className="commercial-enter space-y-5">
    <section><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Vendas</h1><p className="mt-1 text-sm text-muted-foreground">As vendas do Comercial: quem comprou, o que pagou e o que falta receber. Carrega numa venda para corrigir o closer ou o SDR.</p></section>
    <div role="tablist" aria-label="Vendas" className="flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1">
      {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={chip(tab === k)}>{l}</button>)}
    </div>
    {(tab === "geral" || tab === "registo") && <SalesBoard tab={tab} readOnly canOpenLead={canOpenLead} />}
    {tab === "sinais" && <SalesSignals readOnly canOpenLead={canOpenLead} />}
    {tab === "minhas" && <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">A carregar…</p>}><MySales embedded /></Suspense>}
  </div>;
}

function AdminSales() {
  const [tab, setTab] = useState<Tab>("geral");
  const loading = <p className="py-10 text-center text-sm text-muted-foreground">A carregar…</p>;
  return <div className="commercial-enter space-y-5">
    <section className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Vendas</h1>
        <p className="mt-1 text-sm text-muted-foreground">Só as vendas do Comercial: leads fechados no Kanban e pagamentos que marcaste como do Comercial. Lives e links diretos ficam de fora.</p>
      </div>
      <RegisterSaleButton />
    </section>
    <div role="tablist" aria-label="Vendas" className="flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1">
      {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={chip(tab === k)}>{l}</button>)}
    </div>
    {(tab === "geral" || tab === "registo") && <SalesBoard tab={tab} />}
    {tab === "sinais" && <SalesSignals />}
    {tab === "transacoes" && <Suspense fallback={loading}><TransactionsView embedded /></Suspense>}
    {tab === "minhas" && <Suspense fallback={loading}><MySales embedded /></Suspense>}
  </div>;
}

function MySales({ embedded }: { embedded?: boolean }) {
  const { data: { sales, totals } } = useSuspenseQuery(mySalesOptions);
  const stats = [
    { label: "Faturamento para o MM Club", value: formatSaleAmount(totals.revenueEurCents), icon: TrendingUp },
    { label: "Número de vendas", value: totals.count.toLocaleString("pt-PT"), icon: Receipt },
    { label: "Minhas comissões", value: Object.entries(totals.commissionByCurrency).map(([c, v]) => formatMoney(v, c)).join(" + ") || formatMoney(0, "EUR"), icon: Wallet },
  ];
  return <div className={embedded ? "space-y-9" : "commercial-enter space-y-9"}>
    {!embedded && <section className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-8">
      <div><p className="mb-4 text-xs font-medium text-commercial-accent">RESULTADOS</p><h1 className="commercial-page-heading">Vendas</h1></div>
      <Button asChild variant="outline"><Link to="/comercial/aplicacoes">Ver aplicações<ArrowUpRight /></Link></Button>
    </section>}
    <section aria-label="Resumo das minhas vendas" className="commercial-stagger grid gap-6 border-b border-border pb-8 md:grid-cols-3">
      {stats.map(({ label, value, icon: Icon }) => <div key={label} className="crm-numbox commercial-stat"><div className="mb-4 flex items-center gap-2 text-muted-foreground"><Icon className="h-4 w-4 shrink-0" /><span className="text-xs">{label}</span></div><p className="crm-num-lg font-semibold">{value}</p><p className="mt-2 text-xs text-muted-foreground">Todo o período</p></div>)}
    </section>
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Vendas fechadas</h2><span className="text-sm text-muted-foreground">{totals.count} vendas</span></div>
      {totals.undefinedCommissionCount > 0 && <p className="mb-4 text-sm text-muted-foreground">{totals.undefinedCommissionCount} vendas com comissão por definir.</p>}
      {sales.length ? <div className="overflow-x-auto border-y border-border"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border"><th className="px-4 py-3">Cliente</th><th className="hidden px-4 py-3 sm:table-cell">Data do fecho</th><th className="px-4 py-3 text-right">Venda · EUR</th><th className="hidden px-4 py-3 sm:table-cell">Papel</th><th className="px-4 py-3 text-right">Comissão</th></tr></thead><tbody>{sales.map(sale => <tr key={`${sale.id}-${sale.role}`} className="border-b border-border last:border-b-0"><td className="max-w-52 break-words px-4 py-4 font-medium">{sale.nome || "Sem nome"}{sale.installment ? <span className="ml-1.5 whitespace-nowrap text-xs font-normal text-muted-foreground">· prestação {sale.installment}</span> : null}</td><td className="hidden whitespace-nowrap px-4 py-4 text-muted-foreground sm:table-cell">{sale.sale_closed_at ? new Date(sale.sale_closed_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}</td><td className="whitespace-nowrap px-4 py-4 text-right tabular-nums">{sale.sale_amount_cents === null ? "—" : formatSaleAmount(sale.sale_amount_cents)}</td><td className="hidden px-4 py-4 text-muted-foreground sm:table-cell">{sale.role === "sdr" ? "SDR" : "Closer"}</td><td className="px-4 py-4 text-right font-medium tabular-nums text-commercial-accent">{sale.commission_cents === null || !sale.commission_currency ? "Por definir" : formatMoney(sale.commission_cents, sale.commission_currency)}</td></tr>)}</tbody></table></div> : <div className="border-y border-border py-16 text-center"><Receipt className="mx-auto mb-4 h-8 w-8 text-muted-foreground" /><p className="font-medium">Ainda não tens vendas fechadas.</p></div>}
    </section>
  </div>;
}