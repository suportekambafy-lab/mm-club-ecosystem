import { Suspense, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { webinarSales } from "@/lib/commercial/webinar.functions";
import { ORIGIN_LABEL } from "@/lib/commercial/commercial-scope-rules";
import { PERIODS, lisbonDay, periodLabel, periodRange, shortDay, type Period } from "@/lib/commercial/period-range";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { TransactionsView } from "@/components/commercial/transactions-view";
import { RemoveDepositAccessButton } from "@/components/commercial/remove-deposit-access-button";
import { ResendAccessButton } from "@/components/commercial/resend-access-button";
import { SaleNet } from "@/components/webinar/sale-net";
import { SaleScopeButton } from "@/components/webinar/sale-scope-button";
import { RegisterWebinarSaleButton } from "@/components/webinar/register-webinar-sale";
import { ChangeEmailButton } from "@/components/commercial/change-email-button";
import { cn } from "@/lib/utils";
import { matchesSaleSearch } from "@/lib/commercial/sale-search";
import { Search } from "lucide-react";
import { PhoneCell } from "@/components/commercial/phone-cell";

export const Route = createFileRoute("/_authenticated/webinar/vendas")({
  head: () => ({ meta: [{ title: "Vendas — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WebinarSalesPage,
});

const chip = (on: boolean) => cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");

type ActionSale = Parameters<typeof ChangeEmailButton>[0]["target"] & Parameters<typeof RemoveDepositAccessButton>[0]["sale"];
/** Uma transferência usa a ligação das prestações (o id dela é o da primeira prestação). */
function SaleActions({ sale }: { sale: ActionSale }) {
  return <>{sale.email && <ChangeEmailButton target={sale} />}<ResendAccessButton sale={sale} /><RemoveDepositAccessButton sale={sale} /></>;
}

/** Todas as vendas (Comercial + Webinar) e todas as transações. */
function WebinarSalesPage() {
  const [tab, setTab] = useState<"vendas" | "transacoes">("vendas");
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [origin, setOrigin] = useState<"all" | "comercial" | "webinar">("all");
  const [needle, setNeedle] = useState("");
  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const q = useQuery({ queryKey: ["webinar-sales", "v3", range?.fromIso, range?.toIso], queryFn: () => webinarSales({ data: range! }), enabled: tab === "vendas" && Boolean(range), refetchInterval: 60_000, retry: 2 });
  const list = (q.data?.list ?? []).filter(x => (origin === "all" || (origin === "comercial" ? x.commercial : !x.commercial)) && matchesSaleSearch(x, needle));
  const shown = list.slice(0, 300);
  const total = list.reduce((t, x) => t + x.grossCents, 0);
  const count = list.filter(x => x.kind !== "charge").length;
  const charges = list.length - count;
  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Vendas</h1>
      <div className="flex flex-wrap items-center gap-2"><RegisterWebinarSaleButton />
      <div role="tablist" aria-label="Vendas" className="flex w-fit items-center gap-0.5 rounded-xl border border-border bg-card p-1">
        {([["vendas", "Vendas"], ["transacoes", "Transações"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={chip(tab === k)}>{l}</button>)}
      </div></div>
    </section>
    {tab === "vendas" && <section className="crm-card p-4 sm:p-5" aria-label="Todas as vendas">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]"><div role="tablist" aria-label="Período" className="flex w-max items-center gap-0.5 rounded-xl border border-border bg-background p-1">
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => setPeriod(k)} className={chip(period === k)}>{l}</button>)}
        </div></div>
        <div role="tablist" aria-label="Origem" className="flex w-fit items-center gap-0.5 rounded-xl border border-border bg-background p-1">
          {([["all", "Todas"], ["comercial", "Comercial"], ["webinar", "Webinar"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={origin === k} onClick={() => setOrigin(k)} className={chip(origin === k)}>{l}</button>)}
        </div>
      </div>
      <label className="relative mb-3 block sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input type="search" aria-label="Procurar venda" value={needle} onChange={e => setNeedle(e.target.value)} placeholder="Procurar por nome, email ou telefone" className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm" /></label>
      {period === "custom" && <div className="mb-3 flex items-center gap-2 text-xs"><input type="date" aria-label="Desde" value={from} onChange={e => setFrom(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" />até<input type="date" aria-label="Até" value={to} onChange={e => setTo(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" /></div>}
      <p className="mb-2 text-xs text-muted-foreground">{q.data ? `${count} ${count === 1 ? "venda" : "vendas"}${charges ? ` e ${charges} ${charges === 1 ? "prestação" : "prestações"}` : ""} · bruto ${formatSaleAmount(total)} · ${periodLabel(period, from, to)}` : q.isError ? "Não foi possível carregar." : range ? "A carregar…" : "Escolhe as datas."}</p>
      <ul>
        {shown.map(x => <li key={`${x.kind}:${x.id}`} className="grid grid-cols-[minmax(0,1.4fr)_auto_auto] sm:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border/60 py-2.5 text-sm last:border-0">
          <span className="min-w-0"><span className="block truncate font-medium">{x.buyer || x.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{shortDay(lisbonDay(new Date(x.at)))} · {x.commercial ? "Comercial" : `Webinar · ${x.kind === "transfer" ? "Transferência" : ORIGIN_LABEL[x.origin]}`}</span></span>
          <PhoneCell phone={x.phone} className="text-xs" />
          <span className="hidden truncate text-xs text-muted-foreground sm:block">{x.product ?? "Fecho à mão"}</span>
          <span className="text-right font-semibold tabular-nums">{formatSaleAmount(x.cents)}<SaleNet sale={x} /></span>
          <span className="col-span-full flex flex-wrap items-center justify-end gap-1.5 sm:col-span-1"><SaleScopeButton sale={x} /><SaleActions sale={x.kind === "transfer" ? { ...x, kind: "charge" } : { ...x, kind: x.kind }} /></span>
        </li>)}
        {q.data && !list.length && <li className="py-6 text-center text-sm text-muted-foreground">{needle.trim() ? "Nenhuma venda encontrada neste período." : "Sem vendas neste período."}</li>}
      </ul>
      {list.length > shown.length && <p className="mt-2 text-xs text-muted-foreground">A mostrar as 300 mais recentes de {list.length}. Usa a pesquisa para encontrar as outras.</p>}
    </section>}
    {tab === "transacoes" && <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">A carregar…</p>}><TransactionsView embedded /></Suspense>}
  </div>;
}
