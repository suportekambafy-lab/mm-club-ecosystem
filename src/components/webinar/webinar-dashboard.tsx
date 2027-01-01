import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { webinarSales } from "@/lib/commercial/webinar.functions";
import { ORIGIN_LABEL } from "@/lib/commercial/commercial-scope-rules";
import { deltaPercent } from "@/lib/commercial/dashboard-rules";
import { PERIODS, lisbonDay, periodLabel, periodRange, shortDay, type Period } from "@/lib/commercial/period-range";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { DayBars } from "@/components/commercial/day-bars";
import { cn } from "@/lib/utils";
import { WebinarMetaHero } from "./webinar-month";
import { SaleNet } from "./sale-net";

/**
 * Início do /webinar (pedido do victor, 10/12/2026): o mesmo formato do Início do Comercial, mas com
 * todas as vendas, e a divisão entre Comercial e Webinar (vendas diretas: links, lives, suporte).
 * Bruto = valor total das vendas do período; líquido = o que entrou nele, com as prestações (Victor, 01/01/2027).
 */
export function WebinarDashboard() {
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const label = periodLabel(period, from, to);
  const q = useQuery({ queryKey: ["webinar-sales", "v3", range?.fromIso, range?.toIso], queryFn: () => webinarSales({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  const d = q.data;
  const money = (c?: number | null) => q.isError ? "Erro" : c == null ? "…" : formatSaleAmount(c);
  const num = (n?: number | null) => q.isError ? "Erro" : n == null ? "…" : String(n);
  const pct = (a?: number, b?: number) => a != null && b ? `${Math.round((a / b) * 100)}%` : "—";
  const delta = d ? deltaPercent(d.totalCents, d.previous.totalCents) : null;

  const tiles: { label: string; value: string; hint: string; tone?: "soft" | "solid" }[] = [
    { label: "Faturamento bruto", value: money(d?.totalCents), hint: delta == null ? "Valor total das vendas" : `${delta >= 0 ? "+" : ""}${delta}% face ao período anterior`, tone: "soft" },
    { label: "Comercial", value: money(d?.commercial.grossCents), hint: `${pct(d?.commercial.grossCents, d?.totalCents)} do total · ${num(d?.commercial.sales)} vendas`, tone: "solid" },
    { label: "Webinar", value: money(d?.direct.cents), hint: `${pct(d?.direct.cents, d?.totalCents)} do total · ${num(d?.direct.sales)} vendas` },
    { label: "Faturamento líquido", value: money(d?.cashCents), hint: "O que já entrou, com as prestações", tone: "soft" },
    { label: "Vendas", value: num(d?.sales), hint: d ? `${d.previous.sales} no período anterior` : "Todas as vendas pagas" },
    { label: "Ticket médio", value: d ? (d.ticketCents != null ? formatSaleAmount(d.ticketCents) : "—") : num(null), hint: "Valor total ÷ vendas" },
    { label: "Links, lives e suporte", value: money(d ? d.direct.direta.cents + d.direct.suporte.cents : null), hint: d ? `${d.direct.direta.count} links e lives · ${d.direct.suporte.count} suporte` : "" },
    { label: "Prestações pagas", value: money(d?.installments.cents), hint: d ? `${d.installments.count} ${d.installments.count === 1 ? "prestação" : "prestações"} · já no líquido` : "" },
  ];
  const maxDay = Math.max(1, ...(d?.days.map(x => x.cents) ?? [1]));
  const latest = (d?.list ?? []).slice(0, 6);
  const split = [
    { name: "Comercial", cents: d?.commercial.grossCents ?? 0, rows: [["Vendas de closer", d?.commercial.closer], ["Fechos à mão", d?.commercial.manual], ...(d?.renewals.commercialCents ? [["Assinaturas sem fim", { cents: d.renewals.commercialCents }] as const] : [])] as const },
    { name: "Webinar", cents: d?.direct.cents ?? 0, rows: [["Links diretos e lives", d?.direct.direta], ["Suporte", d?.direct.suporte], ...(d?.renewals.directCents ? [["Assinaturas sem fim", { cents: d.renewals.directCents }] as const] : [])] as const },
  ];
  const topProduct = Math.max(1, ...(d?.products.map(p => p.cents) ?? [1]));

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
      <div>
        <p className="text-sm text-muted-foreground">Todas as vendas do MM Club</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[28px]">Visão geral</h1>
      </div>
      <div className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0">
        <div role="tablist" aria-label="Período" className="flex w-max items-center gap-0.5 rounded-xl border border-border bg-card p-1">
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => setPeriod(k)} className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", period === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
        </div>
      </div>
    </section>
    {period === "custom" && <div className="flex items-center gap-2 text-xs"><input type="date" aria-label="Desde" value={from} onChange={e => setFrom(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" />até<input type="date" aria-label="Até" value={to} onChange={e => setTo(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" /></div>}

    <WebinarMetaHero />

    <section aria-label="Números das vendas">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Números das vendas</h2>
      <div className="commercial-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(t => <div key={t.label} className={cn("rounded-2xl border p-4 sm:p-5", t.tone === "solid" ? "border-primary bg-primary text-primary-foreground" : t.tone === "soft" ? "border-primary/40 bg-primary/[0.07]" : "border-border bg-card")}>
          <p className={cn("truncate text-[11px] font-medium uppercase tracking-[0.08em]", t.tone === "solid" ? "text-primary-foreground/80" : t.tone === "soft" ? "text-primary" : "text-muted-foreground")}>{t.label}</p>
          <p className={cn("mt-2 text-2xl font-bold tabular-nums", t.tone === "soft" && "text-primary")}>{range ? t.value : "—"}</p>
          <p className={cn("mt-1.5 truncate text-xs", t.tone === "solid" ? "text-primary-foreground/80" : "text-muted-foreground")}>{t.hint}</p>
        </div>)}
      </div>
    </section>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <section className="crm-card p-4 sm:p-5" aria-label="Faturamento bruto por dia">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-semibold">Faturamento bruto por dia · {label}</h2><span className="text-xs text-muted-foreground">{d ? `${formatSaleAmount(d.totalCents)} · ${d.sales} ${d.sales === 1 ? "venda" : "vendas"}` : ""}</span></div>
          <DayBars className="mt-4 h-40 border-b border-border" days={d?.days ?? []} max={maxDay} format={formatSaleAmount} barClass={(_, i, on) => on || i === (d?.days.length ?? 0) - 1 ? "bg-primary" : "bg-primary/35"}>
            {!d && <p className="m-auto text-xs text-muted-foreground">{q.isError ? "Não foi possível carregar." : range ? "A carregar…" : "Escolhe as datas."}</p>}
          </DayBars>
          {d && d.days.length > 1 && <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{shortDay(d.days[0].day)}</span><span>{shortDay(d.days[d.days.length - 1].day)}</span></div>}
        </section>

        <section className="crm-card p-4 sm:p-5" aria-label="Últimas vendas">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Últimas vendas</h2><Link to="/webinar/vendas" className="text-xs text-primary hover:underline">Ver todas</Link></div>
          <ul className="mt-2">
            {latest.map(x => <li key={`${x.kind}:${x.id}`} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 py-2.5 text-sm last:border-0">
              <span className="min-w-0"><span className="block truncate font-medium">{x.buyer || x.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{shortDay(lisbonDay(new Date(x.at)))} · {x.commercial ? "Comercial" : `Webinar · ${ORIGIN_LABEL[x.origin]}`}</span></span>
              <span className="truncate text-xs text-muted-foreground">{x.product ?? "Fecho à mão"}</span>
              <span className="text-right font-semibold tabular-nums">{formatSaleAmount(x.cents)}<SaleNet sale={x} /></span>
            </li>)}
            {d && !latest.length && <li className="py-6 text-center text-sm text-muted-foreground">Ainda sem vendas neste período.</li>}
            {!d && range && <li className="py-6 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar." : "A carregar…"}</li>}
          </ul>
        </section>
      </div>

      <div className="min-w-0 space-y-4">
        <section className="crm-card p-4 sm:p-5" aria-label="Comercial e Webinar">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Comercial e Webinar</h2><span className="text-xs text-muted-foreground">{label}</span></div>
          {d && d.totalCents > 0 && <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-primary" style={{ width: `${(d.commercial.grossCents / d.totalCents) * 100}%` }} /><span className="block h-full bg-primary/35" style={{ width: `${(d.direct.cents / d.totalCents) * 100}%` }} /></div>}
          <div className="mt-2 space-y-4">
            {split.map((g, i) => <div key={g.name}>
              <div className="flex items-baseline justify-between gap-3 pt-2"><span className="flex items-center gap-2 text-sm font-semibold"><span className={cn("h-2.5 w-2.5 rounded-full", i === 0 ? "bg-primary" : "bg-primary/35")} />{g.name}</span><span className="font-semibold tabular-nums">{range ? money(d ? g.cents : null) : "—"}</span></div>
              <ul className="mt-1">
                {g.rows.map(([name, t]) => <li key={name} className="flex items-center justify-between gap-3 py-1 text-xs text-muted-foreground"><span className="truncate">{name}{t && !("count" in t) ? "" : ` · ${t?.count ?? 0}`}</span><span className="tabular-nums">{formatSaleAmount(t?.cents ?? 0)}</span></li>)}
              </ul>
            </div>)}
          </div>
        </section>

        <section className="crm-card p-4 sm:p-5" aria-label="Produtos mais vendidos">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Produtos mais vendidos</h2><span className="text-xs text-muted-foreground">{label}</span></div>
          <ol className="mt-3 space-y-3">
            {(d?.products ?? []).map((p, i) => <li key={p.name} className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-2.5 text-sm">
              <span className="font-semibold text-muted-foreground">{i + 1}</span>
              <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-primary" style={{ width: `${(p.cents / topProduct) * 100}%` }} /></span></span>
              <span className="text-right font-semibold tabular-nums">{formatSaleAmount(p.cents)}<span className="block text-[11px] font-normal text-muted-foreground">{p.count} {p.count === 1 ? "venda" : "vendas"}</span></span>
            </li>)}
            {d && !d.products.length && <li className="py-4 text-sm text-muted-foreground">Ainda sem vendas neste período.</li>}
          </ol>
        </section>
      </div>
    </div>
  </div>;
}
