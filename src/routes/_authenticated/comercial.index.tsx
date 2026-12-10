import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { commercialApplicationsOptions, dailyTeamGoalsOptions, monthlyGoalOptions, mySalesOptions } from "@/lib/commercial/queries";
import { CommercialSalesDialog } from "@/components/commercial/commercial-sales-dialog";
import { TeamHome } from "@/components/commercial/team-home";
import { DailyTeamGoals, RevenuePeriods, SalesByChannel } from "@/components/commercial/dashboard-panels";
import { UpcomingCalls } from "@/components/commercial/scheduled-calls";
import { Button } from "@/components/ui/button";
import { HomeSkeleton } from "@/components/ui/page-skeleton";
import { Suspense, useMemo, useState } from "react";
import { dayWindow } from "@/lib/commercial/goal-rules";
import { revenueDaily, salesByChannel } from "@/lib/commercial/goal.functions";
import { deltaPercent, leadFunnel, previousRange } from "@/lib/commercial/dashboard-rules";
import { initials, nextAction, pipelineStage, type LeadProposal, type PipelineLead } from "@/lib/commercial/pipeline-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { DayBars } from "@/components/commercial/day-bars";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { cn } from "@/lib/utils";
import { ArrowRight, ArrowUpRight, CalendarDays, Kanban, Receipt } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/comercial/")({
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(commercialApplicationsOptions);
    void context.queryClient.prefetchQuery(dailyTeamGoalsOptions);
    // Faturação da empresa só para o super admin; a equipa vê as suas vendas.
    if ((context as { isAdmin?: boolean }).isAdmin) void context.queryClient.prefetchQuery(monthlyGoalOptions);
    else void context.queryClient.prefetchQuery(mySalesOptions);
  },
  head: () => ({ meta: [{ title: "Painel — Comercial MM Club" }, { name: "description", content: "Painel da equipa comercial MM Club: faturamento, funil, tarefas e ranking." }, { property: "og:title", content: "Painel — Comercial MM Club" }, { property: "og:description", content: "Faturamento, funil, tarefas e equipa comercial num só lugar." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  // Mostra o esqueleto logo e carrega os dados por trás, em vez de prender a página anterior.
  component: () => <Suspense fallback={<HomeSkeleton />}><HomeByRole /></Suspense>,
  pendingComponent: HomeSkeleton,
});

type Period = "today" | "yesterday" | "7" | "30" | "month" | "lastMonth" | "90" | "year" | "lastYear" | "custom";
const PERIODS: [Period, string][] = [["today", "Hoje"], ["yesterday", "Ontem"], ["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["month", "Este mês"], ["lastMonth", "Mês passado"], ["90", "Últimos 90 dias"], ["year", "Este ano"], ["lastYear", "Ano passado"], ["custom", "Personalizado"]];
const lisbonDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

function HomeByRole() {
  const { isAdmin, displayName, userId } = Route.useRouteContext() as { isAdmin?: boolean; displayName?: string | null; userId: string };
  return isAdmin ? <CommercialHome /> : <TeamHome displayName={displayName} userId={userId} />;
}

function CommercialHome() {
  const { displayName } = Route.useRouteContext() as { displayName?: string | null };
  const { data } = useSuspenseQuery(commercialApplicationsOptions);
  const { data: goal } = useSuspenseQuery(monthlyGoalOptions);
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [salesOpen, setSalesOpen] = useState(false);
  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const label = periodLabel(period, from, to);
  const revenue = useQuery({ queryKey: ["commercial-revenue-daily", range?.fromIso, range?.toIso], queryFn: () => revenueDaily({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  const sellers = useQuery({ queryKey: ["commercial-sales-by-channel", range?.fromIso, range?.toIso], queryFn: () => salesByChannel({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });

  const allLeads = data.leads as unknown as (PipelineLead & Record<string, unknown>)[];
  const proposals = ((data as { proposals?: Record<string, LeadProposal> }).proposals ?? {});
  const inRange = (iso?: string | null, r = range) => Boolean(iso && r && iso >= r.fromIso && iso < r.toIso);
  const prev = range ? previousRange(range) : null;
  const leads = allLeads.filter(l => inRange(l.created_at) && l.status !== "incompleto");
  const prevLeads = allLeads.filter(l => inRange(l.created_at, prev) && l.status !== "incompleto");
  const funnel = leadFunnel(leads as never);
  const callsBooked = allLeads.filter(l => inRange(l.call_booked_at as string | null)).length;
  const prevCalls = allLeads.filter(l => inRange(l.call_booked_at as string | null, prev)).length;
  const held = funnel[3].n, won = funnel[4].n;
  const closeRate = held ? Math.round((won / held) * 100) : null;
  const r = revenue.data;
  const avgTicket = r && r.sales ? Math.round(r.totalCents / r.sales) : null;
  const prevAvg = r && r.previous.sales ? Math.round(r.previous.totalCents / r.previous.sales) : null;
  const leadsPerDay = useMemo(() => {
    if (!r) return [];
    const m = new Map(r.days.map(d => [d.day, 0]));
    for (const l of leads) { const k = lisbonDay(new Date(l.created_at)); if (m.has(k)) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.values()];
  }, [r, leads]);
  const money = (c?: number | null) => revenue.isError ? "Erro" : c == null ? "…" : formatSaleAmount(c);

  const kpis = [
    { label: `Faturamento do Comercial · ${label}`, value: money(r?.totalCents), delta: r ? deltaPercent(r.totalCents, r.previous.totalCents) : null, spark: r?.days.map(d => d.cents) },
    { label: "Novos leads", value: String(leads.length), delta: deltaPercent(leads.length, prevLeads.length), spark: leadsPerDay },
    { label: "Calls marcadas", value: String(callsBooked), delta: deltaPercent(callsBooked, prevCalls) },
    { label: "Taxa de fecho", value: closeRate == null ? "—" : `${closeRate}%`, hint: "fechos ÷ calls feitas" },
    { label: "Ticket médio", value: avgTicket == null ? (r ? "—" : "…") : formatSaleAmount(avgTicket), delta: avgTicket && prevAvg ? deltaPercent(avgTicket, prevAvg) : null },
  ];

  const now = Date.now();
  const today = lisbonDay(new Date());
  const tasks = allLeads
    .map(l => ({ lead: l, stage: pipelineStage(l), action: nextAction(l, proposals[l.id], now) }))
    .filter(t => t.stage && t.stage !== "fechou" && t.stage !== "perdido" && (t.action.late || (t.lead.call_scheduled_at && lisbonDay(new Date(t.lead.call_scheduled_at as string)) === today)))
    .sort((a, b) => Number(b.action.late) - Number(a.action.late) || (a.lead.classificacao === "A" ? -1 : 0) - (b.lead.classificacao === "A" ? -1 : 0))
    .slice(0, 7);
  const ranking = (sellers.data?.sellers ?? []).filter(s => s.id).sort((a, b) => b.cents - a.cents).slice(0, 5);
  const topCents = Math.max(1, ...ranking.map(s => s.cents));
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", hour12: false }));
  const greeting = hour < 12 ? "Bom dia" : hour < 20 ? "Boa tarde" : "Boa noite";
  const firstName = String(displayName ?? "").split(" ")[0];
  const maxDay = Math.max(1, ...(r?.days.map(d => d.cents) ?? [1]));

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{greeting}{firstName ? `, ${firstName}` : ""}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tasks.length ? `Tens ${tasks.length} ${tasks.length === 1 ? "tarefa" : "tarefas"} em destaque.` : "Está tudo em dia."}</p>
      </div>
      <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" aria-label="Filtrar período">
        <Select value={period} onValueChange={v => setPeriod(v as Period)}>
          <SelectTrigger aria-label="Período" className="h-8 w-[170px] shrink-0 rounded-lg text-xs"><CalendarDays className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" /><SelectValue /></SelectTrigger>
          <SelectContent>{PERIODS.map(([k, l]) => <SelectItem key={k} value={k} className="text-xs">{l}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="h-8 shrink-0 rounded-lg text-xs" disabled={!range} onClick={() => setSalesOpen(true)}><Receipt className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />Ver vendas</Button>
        {period === "custom" && <span className="flex shrink-0 items-center gap-2 text-xs"><input type="date" aria-label="Desde" value={from} onChange={e => setFrom(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" />até<input type="date" aria-label="Até" value={to} onChange={e => setTo(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" /></span>}
      </div>
    </section>

    <section aria-label="Indicadores" className="commercial-stagger grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
      {kpis.map(k => <div key={k.label} className="crm-numbox crm-card p-3.5 sm:p-4">
        <p className="truncate text-xs text-muted-foreground">{k.label}</p>
        <p className="crm-num mt-2 font-semibold">{range ? k.value : "—"}</p>
        <div className="mt-2 flex h-6 items-center justify-between gap-2">
          {k.delta != null ? <span className={cn("text-xs font-semibold", k.delta >= 0 ? "text-primary" : "text-[oklch(0.55_0.16_40)]")}>{k.delta >= 0 ? "▲" : "▼"} {Math.abs(k.delta)}% <span className="hidden font-normal text-muted-foreground sm:inline">vs anterior</span></span> : <span className="text-xs text-muted-foreground">{k.hint ?? ""}</span>}
          {k.spark && k.spark.length > 1 && <Sparkline values={k.spark} />}
        </div>
      </div>)}
    </section>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <section className="crm-card p-4 sm:p-5" aria-label="Funil de vendas">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Funil de vendas</h2><span className="text-xs text-muted-foreground">{funnel[0].n ? `Conversão total ${((won / funnel[0].n) * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%` : label}</span></div>
          <ol className="mt-4 space-y-2.5">
            {funnel.map((s, i) => { const pct = funnel[0].n ? (s.n / funnel[0].n) * 100 : 0; const step = i && funnel[i - 1].n ? Math.round((s.n / funnel[i - 1].n) * 100) : null; return <li key={s.label} className="grid grid-cols-[84px_minmax(0,1fr)_36px_34px] items-center gap-2 text-xs sm:grid-cols-[110px_minmax(0,1fr)_48px_44px] sm:gap-3 sm:text-sm">
              <span className="truncate">{s.label}</span>
              <span className="h-6 overflow-hidden rounded-md bg-muted"><span className="block h-full rounded-md bg-primary transition-[width] duration-700" style={{ width: `${Math.max(pct, s.n ? 2 : 0)}%`, opacity: 0.4 + pct / 170 }} /></span>
              <span className="text-right font-semibold tabular-nums">{s.n}</span>
              <span className="text-right text-xs text-muted-foreground">{step != null ? `${step}%` : ""}</span>
            </li>; })}
          </ol>
        </section>

        <section className="crm-card p-4 sm:p-5" aria-label="Faturamento por dia">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-semibold">Faturamento por dia · {label}</h2><span className="text-xs text-muted-foreground">Meta do mês: {formatSaleAmount(goal.revenueCents)} de {formatSaleAmount(goal.goalCents)} · {goal.percent}%</span></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={goal.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Meta do mês"><div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${goal.percent}%` }} /></div>
          <GoalPace revenueCents={goal.revenueCents} goalCents={goal.goalCents} sales={goal.sales} />
          <DayBars className="mt-4 h-40 border-b border-border" days={r?.days ?? []} max={maxDay} format={formatSaleAmount} barClass={(_, i, on) => on ? "bg-primary" : i === (r?.days.length ?? 0) - 1 ? "bg-primary" : "bg-primary/35"}>
            {!r && <p className="m-auto text-xs text-muted-foreground">{revenue.isError ? "Não foi possível carregar." : range ? "A carregar…" : "Escolhe as datas."}</p>}
          </DayBars>
          {r && r.days.length > 1 && <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{shortDay(r.days[0].day)}</span><span>{shortDay(r.days[r.days.length - 1].day)}</span></div>}
        </section>
      </div>

      <div className="min-w-0 space-y-4">
        <section className="crm-card p-4 sm:p-5" aria-label="Tarefas em destaque">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Tarefas em destaque</h2><Link to="/comercial/aplicacoes" className="text-xs text-primary hover:underline">Abrir pipeline</Link></div>
          <ul className="mt-2">
            {tasks.map(({ lead, action }) => <li key={lead.id}><Link to="/comercial/aplicacoes" search={{ lead: lead.id }} className="flex items-center gap-3 border-b border-border/60 py-2.5 text-sm last:border-0 hover:bg-muted/40">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", action.late ? "bg-[oklch(0.58_0.16_40)]" : "bg-primary")} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{lead.nome || "Lead"}{lead.classificacao ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">Perfil {lead.classificacao}</span> : null}</span><span className={cn("block truncate text-xs", action.late ? "text-[oklch(0.5_0.15_40)]" : "text-muted-foreground")}>{action.label}</span></span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link></li>)}
            {!tasks.length && <li className="py-8 text-center text-sm text-muted-foreground">Sem tarefas atrasadas nem calls hoje.</li>}
          </ul>
        </section>

        <section className="crm-card p-4 sm:p-5" aria-label="Ranking da equipa">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Ranking de closers</h2><span className="text-xs text-muted-foreground">{label}</span></div>
          <ol className="mt-3 space-y-3">
            {ranking.map((s, i) => <li key={s.id} className="grid grid-cols-[18px_32px_minmax(0,1fr)_auto] items-center gap-2.5 text-sm">
              <span className="font-semibold text-muted-foreground">{i + 1}</span>
              <StaffAvatar id={s.id} name={s.name} size={32} />
              <span className="min-w-0"><span className="block truncate font-medium">{s.name}</span><span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-primary" style={{ width: `${(s.cents / topCents) * 100}%` }} /></span></span>
              <span className="text-right font-semibold tabular-nums">{formatSaleAmount(s.cents)}<span className="block text-[11px] font-normal text-muted-foreground">{s.count} {s.count === 1 ? "venda" : "vendas"}</span></span>
            </li>)}
            {sellers.data && !ranking.length && <li className="py-4 text-sm text-muted-foreground">Ainda sem vendas de closer neste período.</li>}
            {!sellers.data && range && <li className="py-4 text-sm text-muted-foreground">{sellers.isError ? "Não foi possível carregar." : "A carregar…"}</li>}
          </ol>
        </section>
      </div>
    </div>

    <SalesByChannel range={range} label={label} />
    <CommercialSalesDialog range={range} label={label} open={salesOpen} onOpenChange={setSalesOpen} />
    <DailyTeamGoals />
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="crm-card px-5 pt-5"><UpcomingCalls /></div>
      <div className="space-y-3">
        <h2 className="text-[15px] font-semibold">Faturamento por fonte</h2>
        <RevenuePeriods range={range} label={label} pickDates={period === "custom" && !range} />
        <Button asChild variant="outline" className="w-full justify-between"><Link to="/comercial/aplicacoes"><span className="flex items-center gap-2"><Kanban className="h-4 w-4" />Ir para o pipeline</span><ArrowRight className="h-4 w-4" /></Link></Button>
      </div>
    </div>
  </div>;
}

/** Ritmo da meta do mês numa linha: quanto falta, quanto é preciso por dia e a distância ao ritmo ideal. */
function GoalPace({ revenueCents, goalCents, sales }: { revenueCents: number; goalCents: number; sales: number }) {
  if (goalCents <= 0) return null;
  const [y, m, d] = lisbonDay(new Date()).split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const left = Math.max(goalCents - revenueCents, 0);
  const daysLeft = daysInMonth - d;
  const pace = revenueCents - Math.round(goalCents * (d / daysInMonth));
  const items: [string, string, string?][] = [
    ["Faltam", formatSaleAmount(left)],
    ["Por dia até ao fim", formatSaleAmount(daysLeft > 0 ? Math.round(left / daysLeft) : left)],
    ["Ritmo ideal", `${pace < 0 ? "-" : "+"}${formatSaleAmount(Math.abs(pace))}`, pace < 0 ? "text-[oklch(0.5_0.15_40)]" : "text-primary"],
    ["Vendas do mês", String(sales)],
  ];
  return <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
    {items.map(([k, v, tone]) => <div key={k} className="flex items-baseline gap-1.5"><dt>{k}</dt><dd className={cn("font-semibold tabular-nums text-foreground", tone)}>{v}</dd></div>)}
  </dl>;
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values); const w = 72, h = 22;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(" ");
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0 text-primary"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
const shortDay = (ymd: string) => { const [, m, d] = ymd.split("-"); return `${d}/${m}`; };

function periodLabel(p: Period, from: string, to: string) {
  if (p === "custom") return from || to ? `${from || "…"} → ${to || "…"}` : "escolhe as datas";
  return (PERIODS.find(([k]) => k === p)?.[1] ?? "").toLowerCase();
}

function periodRange(p: Period, from: string, to: string): { fromIso: string; toIso: string } | null {
  const now = new Date(); const day = (d: Date) => dayWindow(d);
  const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
  if (p === "today") { const w = day(now); return { fromIso: w.startIso, toIso: w.endIso }; }
  if (p === "yesterday") { const w = day(new Date(at(lisbonDay(now)).getTime() - 864e5)); return { fromIso: w.startIso, toIso: w.endIso }; }
  const today = lisbonDay(now); const [y, m] = today.split("-").map(Number);
  const ymd = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd, 12)).toISOString().slice(0, 10);
  const span = (a: string, b: string) => ({ fromIso: day(at(a)).startIso, toIso: day(at(b)).endIso });
  if (p === "lastMonth") return span(ymd(y, m - 1, 1), ymd(y, m, 0));
  if (p === "year") return span(`${y}-01-01`, today);
  if (p === "lastYear") return span(`${y - 1}-01-01`, `${y - 1}-12-31`);
  if (p === "month") { const first = `${lisbonDay(now).slice(0, 8)}01`; return { fromIso: day(at(first)).startIso, toIso: day(now).endIso }; }
  if (p === "custom") { if (!from || !to || from > to) return null; return { fromIso: day(at(from)).startIso, toIso: day(at(to)).endIso }; }
  return { fromIso: day(new Date(now.getTime() - (Number(p) - 1) * 864e5)).startIso, toIso: day(now).endIso };
}
