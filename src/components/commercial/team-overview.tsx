import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CalendarDays, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { cn } from "@/lib/utils";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { teamOverview } from "@/lib/commercial/performance.functions";
import { callResult, toExcelCsv } from "@/lib/commercial/performance-rules";
import { daysToRange, monthChoices } from "@/lib/commercial/sales-view-rules";
import {
  againstAverage, callCounts, closerRows, contactCounts, dayByDay, forPerson, funnel, money, periodDays, ratio, sdrRows, workedDays,
  type OverviewPeriod,
} from "@/lib/commercial/overview-rules";

/**
 * Visão geral do Comercial no formato do CRM de referência (Victor, 22/12/2026): períodos, filtro de equipa e
 * pessoa, funil, fecho (closers), pré-venda (SDRs), lado a lado, dia a dia, ranking, origem e motivos de perda.
 * As contas estão em overview-rules (testadas); aqui só se desenha.
 */
const PERIODS: [OverviewPeriod, string][] = [["today", "Hoje"], ["week", "Esta semana"], ["lastWeek", "Semana passada"], ["month", "Este mês"], ["lastMonth", "Mês passado"], ["30", "Últimos 30 dias"], ["custom", "Personalizado"]];
const eur = formatSaleAmount;
const p1 = (v: number | null) => (v === null ? "–" : `${(v * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%`);
const n1 = (v: number | null) => (v === null ? "–" : v.toLocaleString("pt-PT", { maximumFractionDigits: 1 }));
const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const dayTime = (iso: string) => new Date(iso).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const lisbonDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const FIELD = "h-10 rounded-xl border border-border bg-card px-3 text-sm";
const SECTION = "text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground";

type Tone = "plain" | "soft" | "solid" | "danger" | "accent";
type Tile = { label: string; value: string; hint: string; tone?: Tone };
function Tiles({ items }: { items: Tile[] }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map(t => {
    const tone = t.tone ?? "plain";
    return <div key={t.label} className={cn("min-w-0 rounded-2xl border p-4 sm:p-5", tone === "solid" ? "border-primary bg-primary text-primary-foreground" : tone === "soft" ? "border-primary/40 bg-primary/[0.07]" : tone === "danger" ? "border-destructive/40 bg-destructive/[0.05]" : "border-border bg-card")}>
      <p className={cn("truncate text-[11px] font-medium uppercase tracking-[0.08em]", tone === "solid" ? "text-primary-foreground/80" : tone === "soft" ? "text-primary" : tone === "danger" ? "text-destructive" : "text-muted-foreground")}>{t.label}</p>
      <p className={cn("mt-2 truncate text-2xl font-bold tabular-nums", (tone === "soft" || tone === "accent") && "text-primary", tone === "danger" && "text-destructive")}>{t.value}</p>
      <p className={cn("mt-1.5 text-xs leading-snug", tone === "solid" ? "text-primary-foreground/80" : "text-muted-foreground")}>{t.hint}</p>
    </div>;
  })}</div>;
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="overflow-hidden rounded-2xl border border-border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3"><h2 className="text-[15px] font-semibold">{title}</h2>{aside}</div>
    {children}
  </section>;
}
const Legend = () => <div className="flex items-center gap-2 text-[11px] font-semibold"><span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-400">acima da média</span><span className="rounded-md bg-red-500/10 px-1.5 py-0.5 text-red-600 dark:text-red-400">abaixo da média</span></div>;

/** Valor com a marca de acima/abaixo da média da coluna. Em colunas em que menos é melhor, as cores invertem. */
function Mark({ mark, lowIsGood = false, children }: { mark: "up" | "down" | null; lowIsGood?: boolean; children: ReactNode }) {
  if (!mark) return <>{children}</>;
  const good = lowIsGood ? mark === "down" : mark === "up";
  const Icon = mark === "up" ? ArrowUp : ArrowDown;
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold", good ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-600 dark:text-red-400")}><Icon className="h-3 w-3" />{children}</span>;
}

/** Barras lado a lado (duas séries por pessoa ou por dia), com a linha da média da primeira série. */
function Bars({ items, a, b, format }: { items: { label: string; a: number; b: number }[]; a: string; b: string; format: (v: number) => string }) {
  const max = Math.max(1, ...items.flatMap(i => [i.a, i.b]));
  const avg = items.length > 1 ? items.reduce((t, i) => t + i.a, 0) / items.length : null;
  if (!items.length) return <p className="px-5 pb-6 text-sm text-muted-foreground">Sem dados neste período.</p>;
  return <div className="px-5 pb-4">
    <div className="relative flex h-44 items-end gap-2 border-b border-border sm:gap-4">
      {avg !== null && avg > 0 && <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-500/70" style={{ bottom: `${(avg / max) * 100}%` }}><span className="absolute right-0 -top-4 text-[10px] text-amber-600">média</span></div>}
      {items.map(i => <div key={i.label} className="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 sm:gap-1">
        <div title={`${a}: ${format(i.a)}`} className="w-full max-w-10 rounded-t bg-primary" style={{ height: `${(i.a / max) * 100}%` }} />
        <div title={`${b}: ${format(i.b)}`} className="w-full max-w-10 rounded-t bg-emerald-500" style={{ height: `${(i.b / max) * 100}%` }} />
      </div>)}
    </div>
    <div className="mt-1.5 flex gap-2 sm:gap-4">{items.map(i => <p key={i.label} className="min-w-0 flex-1 truncate text-center text-[11px] text-muted-foreground">{i.label}</p>)}</div>
    <div className="mt-2 flex items-center justify-center gap-4 text-xs"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{a}</span><span className="inline-flex items-center gap-1.5 text-emerald-600"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />{b}</span></div>
  </div>;
}

const TH = ({ children, left = false }: { children?: ReactNode; left?: boolean }) => <th className={cn("whitespace-nowrap px-3 py-2.5 text-xs font-medium text-muted-foreground first:pl-5 last:pr-5", left ? "text-left" : "text-right")}>{children}</th>;
const TD = ({ children, left = false, strong = false, className }: { children?: ReactNode; left?: boolean; strong?: boolean; className?: string }) => <td className={cn("whitespace-nowrap px-3 py-3 tabular-nums first:pl-5 last:pr-5", left ? "text-left" : "text-right", strong && "font-semibold", className)}>{children}</td>;

export function TeamOverview() {
  const [period, setPeriod] = useState<OverviewPeriod>("month");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [team, setTeam] = useState<"all" | "closers" | "sdrs">("all");
  const [person, setPerson] = useState("");
  const [chart, setChart] = useState<"calls" | "sales">("calls");
  const [grid, setGrid] = useState<"booked" | "talks">("booked");
  const months = useMemo(() => monthChoices(new Date(), 12), []);
  const days = useMemo(() => periodDays(period, from, to), [period, from, to]);
  const range = useMemo(() => (days ? daysToRange(days.from, days.to) : null), [days]);
  const q = useQuery({ queryKey: ["commercial-overview", range?.fromIso, range?.toIso], queryFn: () => teamOverview({ data: range! }), enabled: Boolean(range), refetchInterval: 120_000, placeholderData: prev => prev });

  const v = useMemo(() => {
    if (!q.data || !range) return null;
    const now = Date.now();
    const d = forPerson(q.data, person || null);
    const c = callCounts(d.calls, now), k = contactCounts(d.contacts), m = money(d);
    const worked = workedDays(range.fromIso, range.toIso, now);
    const open = q.data.open.filter(o => !person || o.closerId === person || o.sdrId === person);
    const closers = closerRows(d, worked, now), sdrs = sdrRows(d, now);
    const pending = d.calls.filter(x => callResult({ call_outcome: x.outcome, status: x.status, call_scheduled_at: x.at }, now) === "pending").sort((x, y) => x.at.localeCompare(y.at));
    return {
      d, c, k, m, worked, closers, sdrs, pending, steps: funnel(d, now), weeks: dayByDay(d, now),
      open: { total: open.reduce((t, o) => t + o.leftCents, 0), recurring: open.filter(o => o.recurring).reduce((t, o) => t + o.leftCents, 0), count: open.length },
    };
  }, [q.data, person, range]);

  const people = q.data?.people ?? [];
  const nameOf = (id: string | null, none: string) => (id ? people.find(p => p.id === id)?.name ?? "Membro" : none);
  const choices = people.filter(p => (team === "closers" ? p.closer : team === "sdrs" ? p.sdr : p.closer || p.sdr));
  const showClosers = team !== "sdrs", showSdrs = team !== "closers";

  function pickDates(nextFrom: string, nextTo: string) { setFrom(nextFrom); setTo(nextTo); setPeriod("custom"); }
  function exportExcel() {
    if (!v || !q.data) return;
    const rows: (string | number)[][] = [[`Visão geral do Comercial · ${days?.from ?? ""} a ${days?.to ?? ""}`], [],
      ["CLOSERS"], ["Closer", "Calls", "Realizadas", "Por dia", "Comparecimento", "No-show", "Remarcadas", "Sem resultado", "Por acontecer", "Vendas", "Taxa de fecho", "Bruto", "Líquido"],
      ...v.closers.map(r => [nameOf(r.id, "Sem closer"), r.booked, r.held, n1(r.perDay), p1(r.showRate), r.noShow, r.rescheduled, r.pending, r.upcoming, r.sales, p1(r.closeRate), eur(r.grossCents), eur(r.cashCents)]), [],
      ["SDRS"], ["SDR", "Conversas", "Taxa resp.", "Ligações", "Calls marcadas", "Taxa call", "Calls/ligação", "Realizadas", "No-show", "Taxa no-show", "Vendas", "Conversão", "Bruto", "Líquido"],
      ...v.sdrs.map(r => [nameOf(r.id, "Sem SDR"), r.talks, p1(r.answerRate), r.phoneCalls, r.booked, p1(r.bookRate), p1(r.perPhoneCall), r.held, r.noShow, p1(r.noShowRate), r.sales, p1(r.conversion), eur(r.grossCents), eur(r.cashCents)]), [],
      ["DIA A DIA"], ["Dia", "Calls marcadas", "Realizadas", "No-show", "Remarcações", "Vendas", "Caixa (líquido)", "Faturamento (bruto)"],
      ...v.weeks.flatMap(w => w.days.map(r => [r.label, r.booked, r.held, r.noShow, r.rescheduled, r.sales, eur(r.cashCents), eur(r.grossCents)])), [],
      ["ORIGEM DOS LEADS"], ["Origem", "Leads", "Com call", "Vendas", "Conversão"], ...q.data.campaigns.map(c => [c.campaign, c.leads, c.calls, c.sales, p1(c.saleRate)]), [],
      ["MOTIVOS DE PERDA"], ["Motivo", "Leads"], ...q.data.lostReasons.map(r => [r.reason, r.count])];
    const blob = new Blob([toExcelCsv(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `visao-geral-comercial-${days?.from ?? ""}-${days?.to ?? ""}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  const seg = (on: boolean) => cn("rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");

  return <div className="space-y-7">
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Período" className="flex flex-wrap items-center gap-0.5 rounded-xl border border-border bg-card p-1">{PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => { if (k === "custom" && days) { setFrom(days.from); setTo(days.to); } setPeriod(k); }} className={seg(period === k)}>{l}</button>)}</div>
        <select aria-label="Escolher mês" value={period === "custom" ? months.find(mo => mo.from === from && mo.to === to)?.key ?? "" : ""} onChange={e => { const mo = months.find(x => x.key === e.target.value); if (mo) pickDates(mo.from, mo.to); }} className={cn(FIELD, "min-w-44")}><option value="">Escolher mês…</option>{months.map(mo => <option key={mo.key} value={mo.key}>{mo.label}</option>)}</select>
        <Button variant="outline" className="ml-auto" disabled={!v} onClick={exportExcel}><Download />Exportar para Excel</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <CalendarDays className="h-4 w-4" /><span>De</span>
        <input aria-label="De" type="date" value={days?.from ?? from} onChange={e => pickDates(e.target.value, days?.to ?? to)} className={FIELD} />
        <span>a</span>
        <input aria-label="a" type="date" value={days?.to ?? to} onChange={e => pickDates(days?.from ?? from, e.target.value)} className={FIELD} />
      </div>
    </section>

    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
      <span className="text-sm text-muted-foreground">Equipa</span>
      <div role="tablist" aria-label="Equipa" className="flex items-center gap-0.5 rounded-xl border border-border bg-background p-1">{([["all", "Todos"], ["closers", "Closers"], ["sdrs", "SDRs"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={team === k} onClick={() => { setTeam(k); setPerson(""); }} className={seg(team === k)}>{l}</button>)}</div>
      <span className="ml-2 text-sm text-muted-foreground">Pessoa</span>
      <select aria-label="Pessoa" value={person} onChange={e => setPerson(e.target.value)} className={cn(FIELD, "min-w-48 bg-background")}><option value="">Toda a equipa</option>{choices.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <span className="ml-auto text-xs text-muted-foreground">{person ? `A ver só ${nameOf(person, "")}` : "A ver a equipa toda"}</span>
    </section>

    {!range && <p className="text-sm text-muted-foreground">Escolhe as duas datas do período.</p>}
    {range && q.isLoading && <PageSkeleton />}
    {q.isError && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}

    {v && q.data && <>
      <section className="space-y-3">
        <p className={SECTION}>Funil do período</p>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-3 lg:grid-cols-6">{v.steps.map((s, i) => <div key={s.label} className="border-b border-r border-border p-4 last:border-r-0 sm:p-5 lg:border-b-0">
          <p className="truncate text-[13px] text-muted-foreground">{i + 1}. {s.label}</p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{s.n}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">{i === 0 ? "Entraram no período" : <><b className="text-primary">{p1(s.rate)}</b> do passo anterior</>}</p>
        </div>)}</div>
      </section>

      {showClosers && <section className="space-y-3">
        <p className={SECTION}>Fecho (closers)</p>
        <Tiles items={[
          { label: "Faturamento bruto", value: eur(v.m.grossCents), hint: "Vendas fechadas e prestações de meses anteriores", tone: "soft" },
          { label: "Cash collect (líquido)", value: eur(v.m.cashCents), hint: `O que já entrou no caixa · ${p1(ratio(v.m.cashCents, v.m.grossCents))} do bruto`, tone: "solid" },
          { label: "Valor em oportunidade", value: eur(v.open.total), hint: `Recorrentes por receber ${eur(v.open.recurring)} · Pago em parte ${eur(v.open.total - v.open.recurring)} · em aberto hoje`, tone: "accent" },
          { label: "Vendas fechadas", value: String(v.m.sales), hint: "Só vendas do Comercial" },
          { label: "Ticket médio", value: v.m.ticketCents === null ? "–" : eur(v.m.ticketCents), hint: "Valor contratado ÷ vendas" },
          { label: "Calls agendadas", value: String(v.c.booked), hint: "Pela data da call" },
          { label: "Calls realizadas", value: String(v.c.held), hint: "O lead apareceu" },
          { label: "Realizadas por dia", value: n1(v.worked ? v.c.held / v.worked : null), hint: `Da equipa em ${v.worked} ${v.worked === 1 ? "dia" : "dias"} · ${n1(v.worked && v.closers.filter(r => r.id && r.booked).length ? v.c.held / v.worked / v.closers.filter(r => r.id && r.booked).length : null)} por closer`, tone: "accent" },
          { label: "Não compareceu", value: String(v.c.noShow), hint: "Faltou à call" },
          { label: "Taxa de comparecimento", value: p1(ratio(v.c.held, v.c.held + v.c.noShow)), hint: "Realizadas ÷ (realizadas + faltas)", tone: "accent" },
          { label: "Taxa de no-show", value: p1(ratio(v.c.noShow, v.c.held + v.c.noShow)), hint: `${v.c.noShow} ${v.c.noShow === 1 ? "falta" : "faltas"} · com o comparecimento dá 100%` },
          { label: "Taxa de fecho", value: p1(ratio(v.m.sales, v.c.held)), hint: "Vendas ÷ calls realizadas" },
          { label: "Sem resultado", value: String(v.c.pending), hint: "Já passou e o closer não registou", tone: v.c.pending ? "danger" : "plain" },
          { label: "Por acontecer", value: String(v.c.upcoming), hint: "Marcadas para mais tarde" },
          { label: "Remarcadas", value: String(v.c.rescheduled), hint: "Ficaram para outra data" },
          { label: "Sinais", value: `${v.m.signals} · ${eur(v.m.signalsCents)}`, hint: "Vendas do período com parte por receber" },
        ]} />
        <p className="rounded-xl border border-border bg-card px-4 py-3 text-[13px] text-muted-foreground"><b className="text-foreground">Conferência:</b> {v.c.booked} agendadas = {v.c.held} realizadas + {v.c.noShow} não compareceu + {v.c.rescheduled} remarcadas + {v.c.pending} sem resultado + {v.c.upcoming} por acontecer {v.c.held + v.c.noShow + v.c.rescheduled + v.c.pending + v.c.upcoming === v.c.booked ? "✓" : ""}</p>
        {v.pending.length > 0 && <Card title={`Calls sem resultado (${v.pending.length})`}>
          <ul className="divide-y divide-border border-t border-border">{v.pending.map(c => <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-sm">
            <Link to="/comercial/aplicacoes" search={{ lead: c.id } as never} className="font-medium text-primary hover:underline">{c.name || "Lead sem nome"}</Link>
            <span className="text-muted-foreground">{nameOf(c.closerId, "Sem closer")} · {dayTime(c.at)}</span>
          </li>)}</ul>
        </Card>}
      </section>}

      {showSdrs && <section className="space-y-3">
        <p className={SECTION}>Pré-venda (SDRs)</p>
        <Tiles items={[
          { label: "Leads novos", value: String(v.d.leads.length), hint: `${v.d.leads.filter(l => !l.hasCall).length} ainda sem call marcada` },
          { label: "Conversas iniciadas", value: String(v.k.talks), hint: "Leads com quem a equipa falou", tone: "accent" },
          { label: "Respostas", value: String(v.k.answered), hint: `Taxa de resposta ${p1(ratio(v.k.answered, v.k.talks))}` },
          { label: "Ligações feitas", value: String(v.k.phoneCalls), hint: `${v.k.phoneAnswered} atendidas (${p1(ratio(v.k.phoneAnswered, v.k.phoneCalls))})` },
          { label: "Calls marcadas", value: String(v.c.booked), hint: "Pela data da call", tone: "accent" },
          { label: "Taxa call marcada", value: p1(ratio(v.c.booked, v.k.answered)), hint: "Calls marcadas ÷ respostas" },
          { label: "Calls por ligação", value: p1(ratio(v.c.booked, v.k.phoneCalls)), hint: "Calls marcadas ÷ ligações feitas" },
          { label: "No-show dos leads", value: String(v.c.noShow), hint: `${p1(ratio(v.c.noShow, v.c.held + v.c.noShow))} das calls que já aconteceram` },
          { label: "Leads qualificados", value: String(v.d.leads.filter(l => l.grade === "A" || l.grade === "B").length), hint: "Leads A e B que entraram no período" },
        ]} />
      </section>}

      {showClosers && (() => {
        const rows = v.closers;
        const marks = { held: againstAverage(rows.map(r => r.held)), show: againstAverage(rows.map(r => r.showRate)), sales: againstAverage(rows.map(r => r.sales)), close: againstAverage(rows.map(r => r.closeRate)), gross: againstAverage(rows.map(r => r.grossCents)), cash: againstAverage(rows.map(r => r.cashCents)) };
        return <Card title="Closers lado a lado" aside={<Legend />}>
          <Bars items={rows.map(r => ({ label: first(nameOf(r.id, "Sem closer")), a: r.grossCents, b: r.cashCents }))} a="Bruto" b="Líquido" format={eur} />
          <div className="overflow-x-auto border-t border-border"><table className="w-full text-sm">
            <thead className="bg-muted/40"><tr><TH left>Closer</TH><TH>Realizadas</TH><TH>Por dia</TH><TH>Comparecimento</TH><TH>No-show</TH><TH>Sem resultado</TH><TH>Vendas</TH><TH>Taxa de fecho</TH><TH>Bruto</TH><TH>Líquido</TH></tr></thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => <tr key={r.id ?? "none"}>
                <TD left strong><span className="flex items-center gap-2.5"><StaffAvatar id={r.id} name={nameOf(r.id, "Sem closer")} size={26} />{nameOf(r.id, "Sem closer")}</span></TD>
                <TD><Mark mark={marks.held[i]}>{r.held}</Mark></TD><TD>{n1(r.perDay)}</TD><TD><Mark mark={marks.show[i]}>{p1(r.showRate)}</Mark></TD><TD>{r.noShow}</TD>
                <TD className={r.pending ? "font-semibold text-destructive" : ""}>{r.pending}</TD>
                <TD><Mark mark={marks.sales[i]}>{r.sales}</Mark></TD><TD><Mark mark={marks.close[i]}>{p1(r.closeRate)}</Mark></TD><TD><Mark mark={marks.gross[i]}>{eur(r.grossCents)}</Mark></TD><TD><Mark mark={marks.cash[i]}>{eur(r.cashCents)}</Mark></TD>
              </tr>)}
              {!rows.length && <tr><td colSpan={10} className="px-5 py-8 text-center text-muted-foreground">Sem calls nem vendas neste período.</td></tr>}
              {rows.length > 0 && <tr className="bg-muted/40 font-semibold"><TD left>Total</TD><TD>{v.c.held}</TD><TD>{n1(v.worked ? v.c.held / v.worked : null)}</TD><TD>{p1(ratio(v.c.held, v.c.held + v.c.noShow))}</TD><TD>{v.c.noShow}</TD><TD>{v.c.pending}</TD><TD>{v.m.sales}</TD><TD>{p1(ratio(v.m.sales, v.c.held))}</TD><TD>{eur(v.m.grossCents)}</TD><TD>{eur(v.m.cashCents)}</TD></tr>}
            </tbody></table></div>
        </Card>;
      })()}

      {showSdrs && (() => {
        const rows = v.sdrs;
        const marks = { talks: againstAverage(rows.map(r => r.talks)), answer: againstAverage(rows.map(r => r.answerRate)), booked: againstAverage(rows.map(r => r.booked)), perCall: againstAverage(rows.map(r => r.perPhoneCall)), noShow: againstAverage(rows.map(r => r.noShowRate)), sales: againstAverage(rows.map(r => r.sales)), conv: againstAverage(rows.map(r => r.conversion)) };
        return <Card title="SDRs lado a lado" aside={<Legend />}>
          <Bars items={rows.map(r => ({ label: first(nameOf(r.id, "Sem SDR")), a: r.booked, b: r.held }))} a="Calls marcadas" b="Calls realizadas" format={String} />
          <div className="overflow-x-auto border-t border-border"><table className="w-full text-sm">
            <thead className="bg-muted/40"><tr><TH left>SDR</TH><TH>Conversas</TH><TH>Taxa resp.</TH><TH>Ligações</TH><TH>Calls marcadas</TH><TH>Taxa call</TH><TH>Calls/ligação</TH><TH>Realizadas</TH><TH>No-show</TH><TH>Taxa no-show</TH><TH>Vendas</TH><TH>Conversão</TH><TH>Bruto</TH><TH>Líquido</TH></tr></thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => <tr key={r.id ?? "none"}>
                <TD left strong><span className="flex items-center gap-2.5"><StaffAvatar id={r.id} name={nameOf(r.id, "Sem SDR")} size={26} />{nameOf(r.id, "Sem SDR")}</span></TD>
                <TD><Mark mark={marks.talks[i]}>{r.talks}</Mark></TD><TD><Mark mark={marks.answer[i]}>{p1(r.answerRate)}</Mark></TD><TD>{r.phoneCalls}</TD><TD><Mark mark={marks.booked[i]}>{r.booked}</Mark></TD><TD>{p1(r.bookRate)}</TD><TD><Mark mark={marks.perCall[i]}>{p1(r.perPhoneCall)}</Mark></TD>
                <TD>{r.held}</TD><TD>{r.noShow}</TD><TD><Mark mark={marks.noShow[i]} lowIsGood>{p1(r.noShowRate)}</Mark></TD><TD><Mark mark={marks.sales[i]}>{r.sales}</Mark></TD><TD><Mark mark={marks.conv[i]}>{p1(r.conversion)}</Mark></TD><TD>{eur(r.grossCents)}</TD><TD>{eur(r.cashCents)}</TD>
              </tr>)}
              {!rows.length && <tr><td colSpan={14} className="px-5 py-8 text-center text-muted-foreground">Sem contactos nem calls marcadas neste período.</td></tr>}
              {rows.length > 0 && <tr className="bg-muted/40 font-semibold"><TD left>Total</TD><TD>{v.k.talks}</TD><TD>{p1(ratio(v.k.answered, v.k.talks))}</TD><TD>{v.k.phoneCalls}</TD><TD>{v.c.booked}</TD><TD>{p1(ratio(v.c.booked, v.k.answered))}</TD><TD>{p1(ratio(v.c.booked, v.k.phoneCalls))}</TD><TD>{v.c.held}</TD><TD>{v.c.noShow}</TD><TD>{p1(ratio(v.c.noShow, v.c.held + v.c.noShow))}</TD><TD>{v.m.sales}</TD><TD>{p1(ratio(v.m.sales, v.c.held))}</TD><TD /><TD /></tr>}
            </tbody></table></div>
        </Card>;
      })()}

      <Card title="Dia a dia" aside={<span className="text-xs text-muted-foreground">Por semana do mês, com o total de cada semana</span>}>
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-muted/40"><tr><TH left>Dia</TH><TH>Calls marcadas</TH><TH>Realizadas</TH><TH>No-show</TH><TH>Remarcações</TH><TH>Vendas</TH><TH>Caixa (líquido)</TH><TH>Faturamento (bruto)</TH></tr></thead>
          {v.weeks.map(w => <tbody key={w.key} className="divide-y divide-border border-t border-border">
            <tr className="bg-muted/20"><td colSpan={8} className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">{w.label}</td></tr>
            {w.days.map(r => <tr key={r.day}><TD left>{r.label}</TD><TD>{r.booked}</TD><TD>{r.held}</TD><TD>{r.noShow}</TD><TD>{r.rescheduled}</TD><TD strong={r.sales > 0}>{r.sales}</TD><TD>{eur(r.cashCents)}</TD><TD>{eur(r.grossCents)}</TD></tr>)}
            <tr className="bg-muted/40 font-semibold"><TD left>Total da semana</TD><TD>{w.total.booked}</TD><TD>{w.total.held}</TD><TD>{w.total.noShow}</TD><TD>{w.total.rescheduled}</TD><TD>{w.total.sales}</TD><TD>{eur(w.total.cashCents)}</TD><TD>{eur(w.total.grossCents)}</TD></tr>
          </tbody>)}
          {!v.weeks.length && <tbody><tr><td colSpan={8} className="px-5 py-8 text-center text-muted-foreground">Sem calls nem vendas neste período.</td></tr></tbody>}
        </table></div>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Ranking do período</h2>
        <div className={cn("grid gap-4", showClosers && showSdrs && "lg:grid-cols-2")}>
          {showClosers && <Card title="Closers" aside={<span className="text-xs text-muted-foreground">Por faturamento</span>}><Ranking rows={v.closers.filter(r => r.id).map(r => ({ id: r.id!, name: nameOf(r.id, ""), sub: `${r.sales} ${r.sales === 1 ? "venda" : "vendas"} · ${r.held} ${r.held === 1 ? "call" : "calls"}`, value: eur(r.grossCents) }))} /></Card>}
          {showSdrs && <Card title="SDRs" aside={<span className="text-xs text-muted-foreground">Por calls marcadas</span>}><Ranking rows={v.sdrs.filter(r => r.id).map(r => ({ id: r.id!, name: nameOf(r.id, ""), sub: `${r.talks} ${r.talks === 1 ? "conversa" : "conversas"} · ${r.sales} ${r.sales === 1 ? "venda" : "vendas"}`, value: `${r.booked} ${r.booked === 1 ? "call" : "calls"}` }))} /></Card>}
        </div>
      </section>

      {(() => {
        const daysAsc = v.weeks.flatMap(w => w.days).sort((x, y) => x.day.localeCompare(y.day));
        const tab = (on: boolean) => cn("rounded-lg px-2.5 py-1 text-xs font-medium", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");
        const allDays = days && Date.parse(days.to) - Date.parse(days.from) <= 31 * 864e5 ? (() => { const out: string[] = []; for (let t = Date.parse(`${days.from}T12:00:00Z`); t <= Date.parse(`${days.to}T12:00:00Z`); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; })() : [];
        const cell = (id: string | null, day: string) => grid === "booked" ? v.d.calls.filter(c => c.sdrId === id && lisbonDay(c.at) === day).length : new Set(v.d.contacts.filter(c => c.actorId === id && lisbonDay(c.at) === day).map(c => c.leadId)).size;
        const sdrIds = v.sdrs.filter(r => r.id && (grid === "booked" ? r.booked : r.talks) > 0).map(r => r.id!);
        return <>
          <Card title="Gráficos · dia a dia" aside={<div className="flex items-center gap-0.5 rounded-xl border border-border p-1"><button type="button" onClick={() => setChart("calls")} className={tab(chart === "calls")}>Calls</button><button type="button" onClick={() => setChart("sales")} className={tab(chart === "sales")}>Vendas</button></div>}>
            {chart === "calls"
              ? <Bars items={daysAsc.map(r => ({ label: r.label.split(", ")[1], a: r.booked, b: r.held }))} a="Calls marcadas" b="Calls realizadas" format={String} />
              : <Bars items={daysAsc.filter(r => r.grossCents || r.cashCents).map(r => ({ label: r.label.split(", ")[1], a: r.grossCents, b: r.cashCents }))} a="Faturamento (bruto)" b="Caixa (líquido)" format={eur} />}
          </Card>
          {showSdrs && allDays.length > 0 && sdrIds.length > 0 && <Card title="SDRs por dia" aside={<div className="flex items-center gap-0.5 rounded-xl border border-border p-1"><button type="button" onClick={() => setGrid("booked")} className={tab(grid === "booked")}>Calls marcadas</button><button type="button" onClick={() => setGrid("talks")} className={tab(grid === "talks")}>Leads chamados</button></div>}>
            <div className="overflow-x-auto border-t border-border"><table className="w-full text-xs">
              <thead className="bg-muted/40"><tr><TH left>SDR</TH>{allDays.map(dd => <th key={dd} className="px-1.5 py-2.5 text-center font-medium text-muted-foreground">{dd.slice(8)}/{dd.slice(5, 7)}</th>)}<TH>Total</TH></tr></thead>
              <tbody className="divide-y divide-border">{sdrIds.map(id => { const vals = allDays.map(dd => cell(id, dd)); return <tr key={id}><TD left strong>{first(nameOf(id, ""))}</TD>{vals.map((n, i) => <td key={i} className={cn("px-1.5 py-2.5 text-center tabular-nums", n ? "font-semibold" : "text-muted-foreground/50")}>{n || "·"}</td>)}<TD strong>{vals.reduce((t, n) => t + n, 0)}</TD></tr>; })}</tbody>
            </table></div>
          </Card>}
        </>;
      })()}

      <Card title="Origem dos leads">
        <div className="overflow-x-auto border-t border-border"><table className="w-full text-sm">
          <thead className="bg-muted/40"><tr><TH left>Origem</TH><TH>Leads</TH><TH>Com call</TH><TH>Vendas</TH><TH>Conversão</TH></tr></thead>
          <tbody className="divide-y divide-border">{q.data.campaigns.map(c => <tr key={c.campaign}><td className="max-w-80 break-words px-3 py-3 pl-5 font-medium">{c.campaign}</td><TD>{c.leads}</TD><TD>{c.calls}</TD><TD>{c.sales}</TD><TD>{p1(c.saleRate)}</TD></tr>)}
            {!q.data.campaigns.length && <tr><td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">Sem aplicações neste período.</td></tr>}</tbody>
        </table></div>
      </Card>

      <Card title="Motivos de perda">
        <div className="overflow-x-auto border-t border-border"><table className="w-full text-sm">
          <thead className="bg-muted/40"><tr><TH left>Motivo</TH><TH>Leads</TH></tr></thead>
          <tbody className="divide-y divide-border">{q.data.lostReasons.map(r => <tr key={r.reason}><TD left>{r.reason}</TD><TD>{r.count}</TD></tr>)}
            {!q.data.lostReasons.length && <tr><td colSpan={2} className="px-5 py-8 text-center text-muted-foreground">Sem leads perdidos neste período.</td></tr>}</tbody>
        </table></div>
      </Card>
    </>}
  </div>;
}

const MEDAL = ["bg-amber-500 text-white", "bg-slate-400 text-white", "bg-orange-700/80 text-white"];
function Ranking({ rows }: { rows: { id: string; name: string; sub: string; value: string }[] }) {
  if (!rows.length) return <p className="px-5 pb-6 text-sm text-muted-foreground">Sem dados neste período.</p>;
  return <ol className="space-y-2 px-5 pb-5">{rows.map((r, i) => <li key={r.id} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5", i === 0 ? "bg-primary/[0.08]" : "bg-muted/40")}>
    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", MEDAL[i] ?? "bg-muted text-muted-foreground")}>{i + 1}º</span>
    <StaffAvatar id={r.id} name={r.name} size={32} />
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.name}</span><span className="block truncate text-xs text-muted-foreground">{r.sub}</span></span>
    <span className="whitespace-nowrap text-[15px] font-bold tabular-nums">{r.value}</span>
  </li>)}</ol>;
}
