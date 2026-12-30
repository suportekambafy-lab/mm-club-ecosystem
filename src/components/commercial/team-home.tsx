import { Link } from "@tanstack/react-router";
import { MyDayClose } from "@/components/commercial/day-close";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, Kanban } from "lucide-react";
import { commercialApplicationsOptions, mySalesOptions } from "@/lib/commercial/queries";
import { DailyTeamGoals } from "@/components/commercial/dashboard-panels";
import { UpcomingCalls } from "@/components/commercial/scheduled-calls";
import { Button } from "@/components/ui/button";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { formatMoney } from "@/lib/commercial/commission-rules";
import { nextAction, pipelineStage, type LeadProposal, type PipelineLead } from "@/lib/commercial/pipeline-rules";
import { cn } from "@/lib/utils";

const lisbonDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

/**
 * Painel de SDR e Closer: só os números da própria pessoa (pedido do victor, 09/12/2026).
 * Faturação da empresa, ranking e vendas dos colegas ficam só no painel do super admin.
 */
export function TeamHome({ displayName, userId }: { displayName?: string | null; userId: string }) {
  const { data } = useSuspenseQuery(commercialApplicationsOptions);
  const { data: { sales } } = useSuspenseQuery(mySalesOptions);
  const leads = data.leads as unknown as (PipelineLead & Record<string, unknown>)[];
  const proposals = ((data as { proposals?: Record<string, LeadProposal> }).proposals ?? {});
  const isSdr = ((data as { myRoles?: string[] }).myRoles ?? []).includes("sdr");

  const month = lisbonDay(new Date()).slice(0, 7);
  const inMonth = (iso?: unknown) => typeof iso === "string" && lisbonDay(new Date(iso)).slice(0, 7) === month;
  const monthSales = sales.filter(s => inMonth(s.sale_closed_at));
  const revenue = monthSales.reduce((t, s) => t + (s.sale_amount_cents ?? 0), 0);
  const commission = new Map<string, number>();
  for (const s of monthSales) if (s.commission_cents != null) commission.set(s.commission_currency ?? "EUR", (commission.get(s.commission_currency ?? "EUR") ?? 0) + s.commission_cents);
  const commissionText = [...commission].map(([c, v]) => formatMoney(v, c)).join(" + ") || formatMoney(0, "EUR");
  const calls = leads.filter(l => inMonth(l.call_booked_at) && (isSdr ? l.call_scheduled_by === userId : l.responsavel_id === userId)).length;
  const newLeads = leads.filter(l => inMonth(l.created_at) && l.status !== "incompleto").length;

  const kpis = [
    { label: "As minhas vendas · este mês", value: String(monthSales.length), hint: formatSaleAmount(revenue) },
    { label: "A minha comissão · este mês", value: commissionText },
    { label: isSdr ? "Calls que marquei · este mês" : "Calls comigo · este mês", value: String(calls) },
    { label: isSdr ? "Leads novos · este mês" : "Leads meus · este mês", value: String(newLeads) },
  ];

  const now = Date.now();
  const today = lisbonDay(new Date());
  const tasks = leads
    .map(l => ({ lead: l, stage: pipelineStage(l), action: nextAction(l, proposals[l.id], now) }))
    .filter(t => t.stage && t.stage !== "fechou" && t.stage !== "perdido" && (t.action.late || (t.lead.call_scheduled_at && lisbonDay(new Date(t.lead.call_scheduled_at as string)) === today)))
    .sort((a, b) => Number(b.action.late) - Number(a.action.late))
    .slice(0, 7);
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", hour12: false }));
  const greeting = hour < 12 ? "Bom dia" : hour < 20 ? "Boa tarde" : "Boa noite";
  const firstName = String(displayName ?? "").split(" ")[0];

  return <div className="commercial-enter space-y-5">
    <MyDayClose userId={userId} />
    <section>
      <h1 className="text-xl font-semibold sm:text-2xl">{greeting}{firstName ? `, ${firstName}` : ""}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{tasks.length ? `Tens ${tasks.length} ${tasks.length === 1 ? "tarefa" : "tarefas"} em destaque.` : "Está tudo em dia."}</p>
    </section>

    <section aria-label="Os meus números" className="commercial-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
      {kpis.map(k => <div key={k.label} className="crm-numbox crm-card p-3.5 sm:p-4">
        <p className="truncate text-xs text-muted-foreground">{k.label}</p>
        <p className="crm-num mt-2 font-semibold">{k.value}</p>
        {k.hint && <p className="mt-1 text-xs text-muted-foreground">{k.hint}</p>}
      </div>)}
    </section>

    <div className="grid gap-4 xl:grid-cols-2">
      <section className="crm-card p-4 sm:p-5" aria-label="Tarefas em destaque">
        <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Tarefas em destaque</h2><Link to="/comercial/aplicacoes" className="text-xs text-primary hover:underline">Abrir pipeline</Link></div>
        <ul className="mt-2">
          {tasks.map(({ lead, action }) => <li key={lead.id}><Link to="/comercial/aplicacoes" search={{ lead: lead.id }} className="flex items-center gap-3 border-b border-border/60 py-2.5 text-sm last:border-0 hover:bg-muted/40">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", action.late ? "bg-[oklch(0.58_0.16_40)]" : "bg-primary")} />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{lead.nome || "Lead"}</span><span className={cn("block truncate text-xs", action.late ? "text-[oklch(0.5_0.15_40)]" : "text-muted-foreground")}>{action.label}</span></span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link></li>)}
          {!tasks.length && <li className="py-8 text-center text-sm text-muted-foreground">Sem tarefas atrasadas nem calls hoje.</li>}
        </ul>
      </section>
      <div className="crm-card px-5 pt-5"><UpcomingCalls /></div>
    </div>

    <DailyTeamGoals />
    <div className="grid gap-3 sm:grid-cols-2">
      <Button asChild variant="outline" className="w-full justify-between"><Link to="/comercial/aplicacoes"><span className="flex items-center gap-2"><Kanban className="h-4 w-4" />Ir para o pipeline</span><ArrowRight className="h-4 w-4" /></Link></Button>
      <Button asChild variant="outline" className="w-full justify-between"><Link to="/comercial/vendas"><span>Ver as minhas vendas</span><ArrowRight className="h-4 w-4" /></Link></Button>
    </div>
  </div>;
}
