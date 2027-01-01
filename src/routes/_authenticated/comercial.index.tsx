import { createFileRoute, Link } from "@tanstack/react-router";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";
import { Tiles } from "@/components/commercial/sales-board";
import { daysToRange, periodDays } from "@/lib/commercial/sales-view-rules";
import { callTotals } from "@/lib/commercial/performance-rules";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { commercialApplicationsOptions, dailyTeamGoalsOptions, monthlyGoalOptions, mySalesOptions } from "@/lib/commercial/queries";
import { CommercialSalesDialog } from "@/components/commercial/commercial-sales-dialog";
import { MetaHero } from "@/components/commercial/meta-hero";
import { listCommercialSales } from "@/lib/commercial/commercial-sales.functions";
import { TeamHome } from "@/components/commercial/team-home";
import { DailyTeamGoals, RevenuePeriods, SalesByChannel } from "@/components/commercial/dashboard-panels";
import { UpcomingCalls } from "@/components/commercial/scheduled-calls";
import { Button } from "@/components/ui/button";
import { HomeSkeleton } from "@/components/ui/page-skeleton";
import { Suspense, useMemo, useState } from "react";
import { dayWindow } from "@/lib/commercial/goal-rules";
import { revenueDaily, revenueInRange, salesByChannel } from "@/lib/commercial/goal.functions";
import { leadFunnel } from "@/lib/commercial/dashboard-rules";
import { initials, nextAction, pipelineStage, type LeadProposal, type PipelineLead } from "@/lib/commercial/pipeline-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { DayBars } from "@/components/commercial/day-bars";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { cn } from "@/lib/utils";
import { ArrowRight, ArrowUpRight, Kanban, Receipt } from "lucide-react";

export const Route = createFileRoute("/_authenticated/comercial/")({
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(commercialApplicationsOptions);
    void context.queryClient.prefetchQuery(dailyTeamGoalsOptions);
    // Faturação da empresa só para o super admin; a equipa vê as suas vendas.
    if ((context as { isAdmin?: boolean }).isAdmin) void context.queryClient.prefetchQuery(monthlyGoalOptions);
    else void context.queryClient.prefetchQuery(mySalesOptions);
  },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Painel da equipa comercial MM Club: faturamento, funil, tarefas e ranking." }, { property: "og:title", content: "Comercial MM Club" }, { property: "og:description", content: "Faturamento, funil, tarefas e equipa comercial num só lugar." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  // Mostra o esqueleto logo e carrega os dados por trás, em vez de prender a página anterior.
  component: () => <Suspense fallback={<HomeSkeleton />}><HomeByRole /></Suspense>,
  pendingComponent: HomeSkeleton,
});

type Period = "today" | "week" | "lastWeek" | "month" | "lastMonth" | "30" | "custom";
const PERIODS: [Period, string][] = [["today", "Hoje"], ["week", "Esta semana"], ["lastWeek", "Semana passada"], ["month", "Este mês"], ["lastMonth", "Mês passado"], ["30", "Últimos 30 dias"], ["custom", "Personalizado"]];
const lisbonDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

function HomeByRole() {
  const session = Route.useRouteContext() as SessionAccess & { displayName?: string | null; userId: string };
  const access = useAccess(session);
  if (access.full) return <CommercialHome />;
  // Suporte sem cargo comercial: um painel só de consulta. Quem também é SDR ou closer fica com o painel da equipa.
  if (access.support && !access.team) return <SupportHome displayName={session.displayName} />;
  return <TeamHome displayName={session.displayName} userId={session.userId} />;
}

/** Início do suporte: as vendas do Comercial deste mês e os atalhos para o que pode consultar. */
function SupportHome({ displayName }: { displayName?: string | null }) {
  const range = useMemo(() => { const d = periodDays("month"); return daysToRange(d.from, d.to)!; }, []);
  const q = useQuery({ queryKey: ["commercial-sales-list", range.fromIso, range.toIso], queryFn: () => listCommercialSales({ data: range }), refetchInterval: 120_000 });
  const sales = (q.data?.sales ?? []).filter(s => s.counts);
  const contract = sales.reduce((t, s) => t + s.grossCents, 0);
  const gross = contract + (q.data?.renewalsCents ?? 0);
  const received = sales.reduce((t, s) => t + Math.min(s.cents, s.grossCents), 0);
  // Líquido do mês: entradas das vendas do mês e prestações pagas nele, como no Início completo.
  const net = sales.reduce((t, s) => t + (s.firstCents ?? s.cents), 0) + (q.data?.installmentsCents ?? 0);
  const v = (text: string) => (q.isError ? "Erro" : q.data ? text : "…");
  return <div className="commercial-enter space-y-6">
    <section><p className="text-sm text-muted-foreground">Olá{displayName ? `, ${displayName.split(" ")[0]}` : ""}</p><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Início</h1><p className="mt-1 text-sm text-muted-foreground">As vendas do Comercial deste mês. Em Vendas, Alunos e Recorrentes consultas quem comprou e o que falta pagar.</p></section>
    <Tiles items={[
      ["Faturamento bruto", v(formatSaleAmount(gross)), "valor total das vendas deste mês"],
      ["Faturamento líquido", v(formatSaleAmount(net)), "o que entrou este mês, com as prestações"],
      ["Por receber", v(formatSaleAmount(contract - received)), "prestações destas vendas"],
      ["Vendas", v(String(sales.length)), "neste mês"],
    ]} />
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Últimas vendas</h2>
      <ul className="divide-y divide-border">
        {sales.slice(0, 8).map(s => <li key={`${s.kind}:${s.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span className="min-w-0"><span className="block truncate font-medium">{s.buyer || s.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{[new Date(s.at).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", timeZone: "Europe/Lisbon" }), s.product].filter(Boolean).join(" · ")}</span></span><span className="shrink-0 font-semibold tabular-nums">{formatSaleAmount(s.grossCents)}</span></li>)}
        {!sales.length && <li className="px-5 py-8 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar as vendas." : q.isLoading ? "A carregar…" : "Ainda sem vendas neste mês."}</li>}
      </ul>
    </section>
    <div className="flex flex-wrap gap-2">{[["/comercial/vendas", "Vendas"], ["/comercial/alunos", "Alunos"], ["/comercial/recorrentes", "Recorrentes"]].map(([to, l]) => <Button key={to} asChild variant="outline"><Link to={to}>{l}</Link></Button>)}</div>
  </div>;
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
  const split = useQuery({ queryKey: ["commercial-revenue-range", range?.fromIso, range?.toIso], queryFn: () => revenueInRange({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  const sellers = useQuery({ queryKey: ["commercial-sales-by-channel", range?.fromIso, range?.toIso], queryFn: () => salesByChannel({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  const list = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listCommercialSales({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });

  const allLeads = data.leads as unknown as (PipelineLead & Record<string, unknown>)[];
  const proposals = ((data as { proposals?: Record<string, LeadProposal> }).proposals ?? {});
  const inRange = (iso?: string | null) => Boolean(iso && range && iso >= range.fromIso && iso < range.toIso);
  const leads = allLeads.filter(l => inRange(l.created_at) && l.status !== "incompleto");
  const funnel = leadFunnel(leads as never);
  const won = funnel[4].n;
  const contacted = funnel[1].n;
  const callsBooked = allLeads.filter(l => inRange(l.call_booked_at as string | null)).length;
  // Resultado das calls pela data da call.
  const callsAt = allLeads.filter(l => inRange(l.call_scheduled_at as string | null));
  // Mesma regra dos Números da equipa: um lead que fechou venda conta como call realizada.
  const calls = callTotals(callsAt as never);
  const held = calls.held;
  const missed = calls.noShow;
  const workDays = range ? workingDays(range) : 0;
  const r = revenue.data;
  const v = split.data;
  const money = (c?: number | null) => split.isError ? "Erro" : c == null ? "…" : formatSaleAmount(c);
  const pct = (a: number, b: number) => b ? `${((a / b) * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%` : "—";

  const tiles: { label: string; value: string; hint: string; tone?: "soft" | "solid" }[] = [
    { label: "Faturamento bruto", value: money(v?.totalCents), hint: "Valor total das vendas fechadas", tone: "soft" },
    // Pelo mês pago (Victor, 16/12/2026): entradas das vendas do período e prestações pagas nele, mesmo de vendas antigas.
    { label: "Faturamento líquido", value: money(v?.paidCents), hint: v && v.installments ? `Inclui ${formatSaleAmount(v.installmentsCents)} de ${v.installments} ${v.installments === 1 ? "prestação paga" : "prestações pagas"}` : "Entradas das vendas e prestações pagas no período", tone: "solid" },
    { label: "Vendas fechadas", value: v ? String(v.sales) : split.isError ? "Erro" : "…", hint: "Só vendas do Comercial" },
    { label: "Ticket médio", value: v ? (v.sales ? formatSaleAmount(Math.round(v.contractCents / v.sales)) : "—") : split.isError ? "Erro" : "…", hint: "Valor contratado ÷ vendas" },
    { label: "Calls marcadas", value: String(calls.calls), hint: `Pela data da call · ${calls.pending} sem resultado · ${calls.upcoming} por acontecer` },
    { label: "Calls realizadas", value: String(held), hint: "O lead apareceu" },
    { label: "Realizadas por dia", value: workDays ? (held / workDays).toLocaleString("pt-PT", { maximumFractionDigits: 1 }) : "—", hint: `Média em ${workDays} ${workDays === 1 ? "dia" : "dias"} (seg. a sáb.)` },
    { label: "Taxa de marcação", value: pct(callsBooked, contacted), hint: `${callsBooked} calls marcadas no período ÷ ${contacted} leads contactados` },
    { label: "Comparecimento", value: pct(held, held + missed), hint: "Realizadas ÷ (realizadas + faltas)" },
    { label: "No-show", value: pct(missed, held + missed), hint: `${missed} ${missed === 1 ? "falta" : "faltas"}` },
    { label: "Conversão", value: v ? pct(v.sales, held) : "…", hint: "Vendas ÷ calls realizadas" },
  ];
  // Organizado por tema (pedido do victor, 10/12 20:01): Vendas (4), Calls (3), Taxas (4), sem buracos nas linhas.
  const tileGroups = [
    { title: "Vendas", cols: "grid-cols-2 lg:grid-cols-4", items: tiles.slice(0, 4) },
    { title: "Calls", cols: "grid-cols-3", items: tiles.slice(4, 7) },
    { title: "Taxas", cols: "grid-cols-2 lg:grid-cols-4", items: [tiles[7], tiles[8], tiles[9], tiles[10]] },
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
  const firstName = String(displayName ?? "").split(" ")[0];
  const maxDay = Math.max(1, ...(r?.days.map(d => d.cents) ?? [1]));
  const latest = (list.data?.sales ?? []).filter(x => x.counts).slice(0, 6);

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
      <div>
        <p className="text-sm text-muted-foreground">Olá{firstName ? `, ${firstName}` : ""}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[28px]">Visão geral</h1>
      </div>
      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        <div role="tablist" aria-label="Período" className="flex shrink-0 items-center gap-0.5 rounded-xl border border-border bg-card p-1">
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => setPeriod(k)} className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", period === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
        </div>
        <Button variant="outline" size="sm" className="h-[38px] shrink-0 rounded-xl text-xs" disabled={!range} onClick={() => setSalesOpen(true)}><Receipt className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />Ver vendas</Button>
      </div>
    </section>
    {period === "custom" && <div className="flex items-center gap-2 text-xs"><input type="date" aria-label="Desde" value={from} onChange={e => setFrom(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" />até<input type="date" aria-label="Até" value={to} onChange={e => setTo(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2" /></div>}

    <MetaHero revenueCents={goal.revenueCents} goalCents={goal.goalCents} sales={goal.sales} tiers={goal.tiers} paid={{ paidCents: goal.paidCents, installmentsCents: goal.installmentsCents, installments: goal.installments }} />

    <section aria-label="Números da operação">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Números da operação</h2>
      <div className="space-y-4">
        {tileGroups.map(g => <div key={g.title}>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">{g.title}</p>
          <div className={cn("commercial-stagger grid gap-2.5 sm:gap-3", g.cols)}>
            {g.items.map(t => <div key={t.label} className={cn("min-w-0 rounded-2xl border p-3 sm:p-5", t.tone === "solid" ? "border-primary bg-primary text-primary-foreground" : t.tone === "soft" ? "border-primary/40 bg-primary/[0.07]" : "border-border bg-card")}>
              <p className={cn("truncate text-[10px] font-medium uppercase tracking-[0.08em] sm:text-[11px]", t.tone === "solid" ? "text-primary-foreground/80" : t.tone === "soft" ? "text-primary" : "text-muted-foreground")}>{t.label}</p>
              <p className={cn("mt-1.5 truncate text-xl font-bold tabular-nums sm:mt-2 sm:text-2xl", t.tone === "soft" && "text-primary")}>{range ? t.value : "—"}</p>
              <p className={cn("mt-1 truncate text-[11px] sm:mt-1.5 sm:text-xs", t.tone === "solid" ? "text-primary-foreground/80" : "text-muted-foreground")}>{t.hint}</p>
            </div>)}
          </div>
        </div>)}
      </div>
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

        <section className="crm-card p-4 sm:p-5" aria-label="Faturamento líquido por dia">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-[15px] font-semibold">Faturamento líquido por dia · {label}</h2><span className="text-xs text-muted-foreground">{r ? `${formatSaleAmount(r.totalCents)} · ${r.sales} ${r.sales === 1 ? "venda" : "vendas"}${r.installments ? ` · ${r.installments} ${r.installments === 1 ? "prestação" : "prestações"}` : ""}` : ""}</span></div>
          <DayBars className="mt-4 h-40 border-b border-border" days={r?.days ?? []} max={maxDay} format={formatSaleAmount} unit={["entrada", "entradas"]} barClass={(_, i, on) => on ? "bg-primary" : i === (r?.days.length ?? 0) - 1 ? "bg-primary" : "bg-primary/35"}>
            {!r && <p className="m-auto text-xs text-muted-foreground">{revenue.isError ? "Não foi possível carregar." : range ? "A carregar…" : "Escolhe as datas."}</p>}
          </DayBars>
          {r && r.days.length > 1 && <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{shortDay(r.days[0].day)}</span><span>{shortDay(r.days[r.days.length - 1].day)}</span></div>}
        </section>

        <section className="crm-card p-4 sm:p-5" aria-label="Últimas vendas">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Últimas vendas</h2><button type="button" onClick={() => setSalesOpen(true)} className="text-xs text-primary hover:underline">Ver todas</button></div>
          <ul className="mt-2">
            {latest.map(x => <li key={`${x.kind}:${x.id}`} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 py-2.5 text-sm last:border-0">
              <span className="min-w-0"><span className="block truncate font-medium">{x.buyer || x.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{shortDay(lisbonDay(new Date(x.at)))}{x.seller ? ` · ${x.seller}` : ""}</span></span>
              <span className="truncate text-xs text-muted-foreground">{x.product ?? "Fecho à mão"}</span>
              <span className="text-right font-semibold tabular-nums">{formatSaleAmount(x.grossCents)}{x.cents < x.grossCents && <span className="block text-[11px] font-normal text-muted-foreground">entrou {formatSaleAmount(x.cents)}</span>}</span>
            </li>)}
            {list.data && !latest.length && <li className="py-6 text-center text-sm text-muted-foreground">Ainda sem vendas do Comercial neste período.</li>}
            {!list.data && range && <li className="py-6 text-center text-sm text-muted-foreground">{list.isError ? "Não foi possível carregar." : "A carregar…"}</li>}
          </ul>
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

/** Dias úteis (seg. a sáb., Lisboa) do intervalo que já passaram, contando hoje. */
function workingDays(range: { fromIso: string; toIso: string }) {
  const end = Math.min(Date.parse(range.toIso), Date.now());
  let n = 0;
  for (let t = Date.parse(range.fromIso); t < end; t += 864e5) {
    if (new Date(t + 432e5).toLocaleDateString("en-US", { timeZone: "Europe/Lisbon", weekday: "short" }) !== "Sun") n++;
  }
  return n;
}
const shortDay = (ymd: string) => { const [, m, d] = ymd.split("-"); return `${d}/${m}`; };

function periodLabel(p: Period, from: string, to: string) {
  if (p === "custom") return from || to ? `${from || "…"} → ${to || "…"}` : "escolhe as datas";
  return (PERIODS.find(([k]) => k === p)?.[1] ?? "").toLowerCase();
}

/** Mesmos dias da página Vendas: semana de segunda a domingo e mês inteiro, para as calls e as vendas baterem entre páginas. */
function periodRange(p: Period, from: string, to: string): { fromIso: string; toIso: string } | null {
  if (p === "custom") return daysToRange(from, to);
  const days = periodDays(p);
  return daysToRange(days.from, days.to);
}
