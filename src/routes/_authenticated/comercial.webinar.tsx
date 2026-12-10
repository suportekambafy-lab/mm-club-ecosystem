import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { webinarSales } from "@/lib/commercial/webinar.functions";
import { ORIGIN_LABEL } from "@/lib/commercial/commercial-scope-rules";
import { deltaPercent } from "@/lib/commercial/dashboard-rules";
import { PERIODS, lisbonDay, periodLabel, periodRange, shortDay, type Period } from "@/lib/commercial/period-range";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { DayBars } from "@/components/commercial/day-bars";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/comercial/webinar")({
  // Só o super admin (pedido do victor, 10/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Webinar — MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Webinar,
});

function Webinar() {
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [origin, setOrigin] = useState<"all" | "comercial" | "direta" | "suporte" | "prestacao">("all");
  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const label = periodLabel(period, from, to);
  const q = useQuery({ queryKey: ["webinar-sales", "v2", range?.fromIso, range?.toIso], queryFn: () => webinarSales({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  const d = q.data;
  const money = (c?: number | null) => q.isError ? "Erro" : c == null ? "…" : formatSaleAmount(c);
  const count = (n?: number | null, one = "venda", many = "vendas") => n == null ? "" : `${n} ${n === 1 ? one : many}`;
  const delta = d ? deltaPercent(d.totalCents, d.previous.totalCents) : null;
  const top = [
    { label: "Faturamento total", value: money(d?.totalCents), hint: delta == null ? "Comercial + vendas diretas" : `${delta >= 0 ? "+" : ""}${delta}% face ao período anterior`, strong: true },
    { label: "Vendas", value: d ? String(d.sales) : q.isError ? "Erro" : "…", hint: d ? `${d.previous.sales} no período anterior` : "" },
    { label: "Ticket médio", value: d ? (d.sales ? formatSaleAmount(Math.round(d.totalCents / d.sales)) : "—") : "…", hint: "Faturamento ÷ vendas" },
  ];
  const parts = [
    { title: "Comercial", total: d?.commercial.grossCents, sales: d?.commercial.sales, rows: [
      { label: "Faturamento bruto", value: money(d?.commercial.grossCents), hint: "Valor contratado" },
      { label: "Cash collect", value: money(d?.commercial.cashCents), hint: "O que já entrou" },
      { label: "Vendas de closer", value: money(d?.commercial.closer.cents), hint: count(d?.commercial.closer.count) },
      { label: "Fechos à mão", value: money(d?.commercial.manual.cents), hint: count(d?.commercial.manual.count) },
    ] },
    { title: "Vendas diretas", total: d?.direct.cents, sales: d?.direct.sales, rows: [
      { label: "Links diretos e lives", value: money(d?.direct.direta.cents), hint: count(d?.direct.direta.count) },
      { label: "Suporte", value: money(d?.direct.suporte.cents), hint: count(d?.direct.suporte.count) },
      { label: "Prestações", value: money(d?.direct.prestacao.cents), hint: count(d?.direct.prestacao.count, "cobrança", "cobranças") },
    ] },
  ];
  const share = (c?: number) => d && d.totalCents && c != null ? `${Math.round((c / d.totalCents) * 100)}% do total` : "";
  const maxDay = Math.max(1, ...(d?.days.map(x => x.cents) ?? [1]));
  const list = (d?.list ?? []).filter(x => origin === "all" || (origin === "comercial" ? x.commercial : !x.commercial && x.origin === origin));

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
      <div>
        <p className="text-sm text-muted-foreground">Todas as vendas: Comercial e vendas diretas</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[28px]">Webinar</h1>
      </div>
      <div className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0">
        <div role="tablist" aria-label="Período" className="flex w-max items-center gap-0.5 rounded-xl border border-border bg-card p-1">
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => setPeriod(k)} className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", period === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
        </div>
      </div>
    </section>
    {period === "custom" && <div className="flex items-center gap-2 text-xs"><input type="date" aria-label="Desde" value={from} onChange={e => setFrom(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" />até<input type="date" aria-label="Até" value={to} onChange={e => setTo(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" /></div>}

    <section aria-label="Total" className="commercial-stagger grid grid-cols-2 gap-3 lg:grid-cols-3">
      {top.map(t => <div key={t.label} className={cn("rounded-2xl border p-4 sm:p-5", t.strong ? "col-span-2 border-primary bg-primary text-primary-foreground lg:col-span-1" : "border-border bg-card")}>
        <p className={cn("truncate text-[11px] font-medium uppercase tracking-[0.08em]", t.strong ? "text-primary-foreground/80" : "text-muted-foreground")}>{t.label}</p>
        <p className="mt-2 text-2xl font-bold tabular-nums">{range ? t.value : "—"}</p>
        <p className={cn("mt-1.5 truncate text-xs", t.strong ? "text-primary-foreground/80" : "text-muted-foreground")}>{t.hint}</p>
      </div>)}
    </section>

    <div className="grid gap-4 lg:grid-cols-2">
      {parts.map(p => <section key={p.title} className="crm-card p-4 sm:p-5" aria-label={p.title}>
        <div className="flex items-baseline justify-between gap-3"><h2 className="text-[15px] font-semibold">{p.title}</h2><span className="text-xs text-muted-foreground">{share(p.total)}</span></div>
        <p className="mt-2 text-2xl font-bold tabular-nums">{range ? money(p.total) : "—"}</p>
        <p className="text-xs text-muted-foreground">{count(p.sales)}</p>
        <ul className="mt-3">
          {p.rows.map(r => <li key={r.label} className="flex items-center justify-between gap-3 border-b border-border/60 py-2 text-sm last:border-0">
            <span className="min-w-0"><span className="block truncate">{r.label}</span><span className="block truncate text-xs text-muted-foreground">{r.hint}</span></span>
            <span className="font-semibold tabular-nums">{range ? r.value : "—"}</span>
          </li>)}
        </ul>
      </section>)}
    </div>

    <section className="crm-card p-4 sm:p-5" aria-label="Faturamento por dia">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-semibold">Faturamento por dia · {label}</h2><span className="text-xs text-muted-foreground">{d ? `${formatSaleAmount(d.totalCents)} · ${d.sales} ${d.sales === 1 ? "venda" : "vendas"}` : ""}</span></div>
      <DayBars className="mt-4 h-40 border-b border-border" days={d?.days ?? []} max={maxDay} format={formatSaleAmount} barClass={(_, i, on) => on || i === (d?.days.length ?? 0) - 1 ? "bg-primary" : "bg-primary/35"}>
        {!d && <p className="m-auto text-xs text-muted-foreground">{q.isError ? "Não foi possível carregar." : range ? "A carregar…" : "Escolhe as datas."}</p>}
      </DayBars>
      {d && d.days.length > 1 && <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{shortDay(d.days[0].day)}</span><span>{shortDay(d.days[d.days.length - 1].day)}</span></div>}
    </section>

    <section className="crm-card p-4 sm:p-5" aria-label="Vendas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Vendas</h2>
        <select aria-label="Origem" value={origin} onChange={e => setOrigin(e.target.value as typeof origin)} className="h-8 rounded-md border border-input bg-background px-2 text-xs">
          <option value="all">Todas as origens</option><option value="comercial">Comercial</option><option value="direta">Direta</option><option value="suporte">Suporte</option><option value="prestacao">Prestação</option>
        </select>
      </div>
      <ul className="mt-2">
        {list.map(x => <li key={`${x.kind}:${x.id}`} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 py-2.5 text-sm last:border-0">
          <span className="min-w-0"><span className="block truncate font-medium">{x.buyer || x.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{shortDay(lisbonDay(new Date(x.at)))} · {ORIGIN_LABEL[x.origin]}</span></span>
          <span className="truncate text-xs text-muted-foreground">{x.product ?? "—"}</span>
          <span className="text-right font-semibold tabular-nums">{formatSaleAmount(x.cents)}</span>
        </li>)}
        {d && !list.length && <li className="py-6 text-center text-sm text-muted-foreground">Sem vendas neste período.</li>}
        {!d && range && <li className="py-6 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar." : "A carregar…"}</li>}
      </ul>
      {d && d.list.length >= 300 && <p className="mt-2 text-xs text-muted-foreground">A mostrar as 300 mais recentes.</p>}
    </section>
  </div>;
}
