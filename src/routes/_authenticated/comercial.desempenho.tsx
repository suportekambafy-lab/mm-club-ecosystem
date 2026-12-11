import { PageSkeleton } from "@/components/ui/page-skeleton";
import { DayCloseTeam } from "@/components/commercial/day-close";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { performanceReport } from "@/lib/commercial/performance.functions";
import { dayWindow, monthlyWindow, previousMonthWindow } from "@/lib/commercial/goal-rules";
import { pct, toExcelCsv, type PersonStats } from "@/lib/commercial/performance-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";

export const Route = createFileRoute("/_authenticated/comercial/desempenho")({
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Performance,
});

type Period = "month" | "last_month" | "7" | "30" | "90";
const PERIODS: [Period, string][] = [["month", "Este mês"], ["last_month", "Mês passado"], ["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]];
function rangeFor(p: Period) {
  const now = new Date();
  if (p === "month") { const w = monthlyWindow(now); return { fromIso: w.startIso, toIso: w.endIso }; }
  if (p === "last_month") { const w = previousMonthWindow(now); return { fromIso: w.startIso, toIso: w.endIso }; }
  return { fromIso: dayWindow(new Date(now.getTime() - (Number(p) - 1) * 864e5)).startIso, toIso: dayWindow(now).endIso };
}

type Row = PersonStats & { name: string };
const PEOPLE_HEAD = ["Pessoa", "Calls", "Realizadas", "Faltou", "Remarcadas", "Sem resultado", "Por acontecer", "Comparência", "Vendas", "Taxa de fecho", "Faturamento"];
const peopleCells = (r: Row) => [r.name, r.calls, r.held, r.noShow, r.rescheduled, r.pending, r.upcoming, pct(r.showRate), r.sales, pct(r.closeRate), formatSaleAmount(r.revenueCents)];
const sum = (rows: Row[], k: "calls" | "held" | "noShow" | "rescheduled" | "pending" | "upcoming" | "sales" | "revenueCents") => rows.reduce((t, r) => t + r[k], 0);
const totalCells = (rows: Row[]) => { const held = sum(rows, "held"), noShow = sum(rows, "noShow"), sales = sum(rows, "sales"); return ["Total", sum(rows, "calls"), held, noShow, sum(rows, "rescheduled"), sum(rows, "pending"), sum(rows, "upcoming"), pct(held + noShow ? held / (held + noShow) : null), sales, pct(held ? sales / held : null), formatSaleAmount(sum(rows, "revenueCents"))]; };

function PeopleTable({ title, rows, hint }: { title: string; rows: Row[]; hint: string }) {
  return <section className="space-y-3"><div><h2 className="text-xl font-semibold">{title}</h2><p className="text-xs text-muted-foreground">{hint}</p></div>
    <div className="overflow-x-auto border-y border-border"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border">{PEOPLE_HEAD.map((h, i) => <th key={h} className={`whitespace-nowrap px-3 py-3 ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.id ?? "none"} className="border-b border-border last:border-b-0">{peopleCells(r).map((c, i) => <td key={i} className={`whitespace-nowrap px-3 py-3 tabular-nums ${i ? "text-right" : "font-medium"}`}>{i ? c : <span className="flex items-center gap-2"><StaffAvatar id={r.id} name={r.name} size={26} />{c}</span>}</td>)}</tr>)}
        {rows.length > 1 && <tr className="border-t border-border bg-muted/40 font-semibold">{totalCells(rows).map((c, i) => <td key={i} className={`whitespace-nowrap px-3 py-3 tabular-nums ${i ? "text-right" : ""}`}>{c}</td>)}</tr>}
        {!rows.length && <tr><td colSpan={PEOPLE_HEAD.length} className="px-3 py-8 text-center text-muted-foreground">Sem calls nem vendas neste período.</td></tr>}</tbody></table></div></section>;
}

function Performance() {
  const [view, setView] = useState<"numeros" | "fecho">("numeros");
  const [period, setPeriod] = useState<Period>("month");
  const range = useMemo(() => rangeFor(period), [period]);
  const q = useQuery({ queryKey: ["commercial-performance", range.fromIso, range.toIso], queryFn: () => performanceReport({ data: range }) });
  const label = PERIODS.find(([k]) => k === period)?.[1] ?? "";

  function exportExcel() {
    if (!q.data) return;
    const d = q.data;
    const rows: (string | number)[][] = [[`Desempenho comercial · ${label}`], [], ["CLOSERS"], PEOPLE_HEAD, ...d.closers.map(peopleCells), [], ["SDR"], PEOPLE_HEAD, ...d.sdrs.map(peopleCells), [],
      ["CAMPANHAS"], ["Campanha", "Leads", "Calls marcadas", "% com call", "Vendas", "% venda", "Faturamento"], ...d.campaigns.map(c => [c.campaign, c.leads, c.calls, pct(c.callRate), c.sales, pct(c.saleRate), formatSaleAmount(c.revenueCents)]), [],
      ["MOTIVOS DE PERDA"], ["Motivo", "Leads"], ...d.lostReasons.map(r => [r.reason, r.count])];
    const blob = new Blob([toExcelCsv(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `desempenho-comercial-${period}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  return <div className="commercial-enter space-y-9">
    <section className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-8">
      <div><p className="mb-4 text-xs font-medium text-commercial-accent">EQUIPA</p><h1 className="commercial-page-heading">Visão geral</h1><p className="mt-3 max-w-2xl text-sm text-muted-foreground">Calls pela data da call e o que aconteceu a cada uma. Vendas e faturamento são os da página Vendas, por quem fechou.</p>
        <div role="tablist" aria-label="Vista" className="mt-5 flex w-fit items-center gap-0.5 rounded-xl border border-border bg-card p-1">{([["numeros", "Números da equipa"], ["fecho", "Fecho do dia"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-lg px-3 py-1.5 text-[13px] font-medium ${view === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>)}</div></div>
      {view === "numeros" && <Button variant="outline" disabled={!q.data} onClick={exportExcel}><Download />Exportar para Excel</Button>}
    </section>
    {view === "fecho" && <DayCloseTeam />}
    {view === "numeros" && <>
    <section className="flex flex-wrap items-center gap-2"><span className="mr-1 text-xs text-muted-foreground">Período:</span>{PERIODS.map(([k, l]) => <Button key={k} size="sm" variant={period === k ? "default" : "outline"} onClick={() => setPeriod(k)}>{l}</Button>)}</section>
    {q.isLoading && <PageSkeleton />}
    {q.isError && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}
    {q.data && <>
      <section aria-label="Conferência" className="rounded-2xl border border-border bg-card px-5 py-4 text-sm">
        <p className="font-semibold">{q.data.totals.calls} calls com data neste período = {q.data.totals.held} realizadas + {q.data.totals.noShow} faltas + {q.data.totals.rescheduled} remarcadas + {q.data.totals.pending} sem resultado + {q.data.totals.upcoming} por acontecer</p>
        <p className="mt-1 text-muted-foreground">{q.data.totals.sales} {q.data.totals.sales === 1 ? "venda" : "vendas"} do Comercial · {formatSaleAmount(q.data.totals.revenueCents)} de faturamento bruto.{q.data.totals.pending > 0 ? ` Há ${q.data.totals.pending} ${q.data.totals.pending === 1 ? "call que já passou" : "calls que já passaram"} sem resultado registado: enquanto não forem registadas, a comparência e a taxa de fecho ficam incompletas.` : ""}</p>
      </section>
      <PeopleTable title="Closers" rows={q.data.closers} hint="Calls atribuídas a cada closer. Comparência = realizadas ÷ (realizadas + faltou). Taxa de fecho = vendas ÷ calls realizadas. As vendas sem closer aparecem em Sem closer, para o total bater com a página Vendas." />
      <PeopleTable title="SDR" rows={q.data.sdrs} hint="Calls que cada SDR marcou e o resultado delas; as vendas são as dos leads cuja call foi marcada por ele." />
      <section className="space-y-3"><div><h2 className="text-xl font-semibold">Campanhas</h2><p className="text-xs text-muted-foreground">Aplicações recebidas no período, pela campanha de origem.</p></div>
        <div className="overflow-x-auto border-y border-border"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border">{["Campanha", "Leads", "Calls", "% com call", "Vendas", "% venda", "Faturamento"].map((h, i) => <th key={h} className={`whitespace-nowrap px-3 py-3 ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{q.data.campaigns.map(c => <tr key={c.campaign} className="border-b border-border last:border-b-0"><td className="max-w-64 break-words px-3 py-3 font-medium">{c.campaign}</td>{[c.leads, c.calls, pct(c.callRate), c.sales, pct(c.saleRate), formatSaleAmount(c.revenueCents)].map((v, i) => <td key={i} className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{v}</td>)}</tr>)}
            {!q.data.campaigns.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Sem aplicações neste período.</td></tr>}</tbody></table></div></section>
      <section className="space-y-3"><h2 className="text-xl font-semibold">Motivos de perda</h2>
        <ul className="divide-y divide-border border-y border-border text-sm">{q.data.lostReasons.map(r => <li key={r.reason} className="flex justify-between px-3 py-3"><span>{r.reason}</span><span className="tabular-nums text-muted-foreground">{r.count}</span></li>)}{!q.data.lostReasons.length && <li className="px-3 py-6 text-center text-muted-foreground">Sem leads perdidos neste período.</li>}</ul></section>
    </>}
    </>}
  </div>;
}
