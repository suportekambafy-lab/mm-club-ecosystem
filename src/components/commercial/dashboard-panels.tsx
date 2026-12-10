import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { revenueInRange, salesByChannel } from "@/lib/commercial/goal.functions";
import { dailyTeamGoalsOptions, monthlyGoalOptions } from "@/lib/commercial/queries";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { CalendarCheck, Handshake, Headset, Link2, PhoneCall, UserRound } from "lucide-react";
import { StaffAvatar } from "@/components/commercial/staff-avatar";

export function RevenuePeriods({ range, label, pickDates }: { range?: { fromIso: string; toIso: string } | null; label?: string; pickDates?: boolean }) {
  const { data } = useSuspenseQuery(monthlyGoalOptions);
  const p = data.periods;
  const q = useQuery({ queryKey: ["commercial-revenue-range", range?.fromIso, range?.toIso], queryFn: () => revenueInRange({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  const r = q.data;
  const show = (c: number | undefined) => pickDates ? "—" : q.isError ? "Erro" : r ? formatSaleAmount(c ?? 0) : "…";
  const cards: (readonly [string, string])[] = range || pickDates
    ? [[`Comercial · ${label ?? ""}`, show(r?.totalCents)], ["Closers (link do lead)", show(r?.closerCents)], ["Fechos à mão", show(r?.manualCents)], ["Recuperação", show(r?.recoveryCents)]]
    : [["Faturamento hoje", formatSaleAmount(p.todayCents)], ["Últimos 7 dias", formatSaleAmount(p.last7DaysCents)], ["Este mês", formatSaleAmount(p.monthCents)], ["Último mês", formatSaleAmount(p.lastMonthCents)]];
  return <div className="crm-grid-wrap"><section aria-label="Faturamento" className="commercial-stagger crm-grid-stats">
    {cards.map(([l, v]) => <div key={l} className="crm-numbox card-soft bg-card p-4 sm:p-5"><p className="line-clamp-2 text-xs text-muted-foreground">{l}</p><p className="crm-num mt-3 font-semibold">{v}</p></div>)}
  </section>
  {r && <p className="mt-2 text-xs text-muted-foreground">Fora do Comercial: diretas (links e lives) {formatSaleAmount(r.outside.directCents)} · suporte {formatSaleAmount(r.outside.supportCents)} · prestações {formatSaleAmount(r.outside.installmentsCents)}</p>}
  </div>;
}

function Row({ id, name, done, target }: { id: string; name: string; done: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
  return <li className="py-3">
    <div className="flex items-center justify-between gap-3 text-sm"><span className="flex min-w-0 items-center gap-2.5"><StaffAvatar id={id} name={name} size={30} /><span className="truncate">{name}</span></span><span className="tabular-nums text-muted-foreground">{done} / {target}</span></div>
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Meta diária de ${name}`}><div className="h-full rounded-full bg-gradient-to-r from-primary to-commercial-success transition-[width] duration-700" style={{ width: `${pct}%` }} /></div>
  </li>;
}

export function DailyTeamGoals() {
  const { data } = useSuspenseQuery(dailyTeamGoalsOptions);
  const blocks = [
    { title: "SDR · calls marcadas hoje", icon: CalendarCheck, people: data.sdrs, target: data.goals.sdrDailyCalls },
    { title: "Closer · fechos hoje", icon: Handshake, people: data.closers, target: data.goals.closerDailyCloses },
  ];
  return <section aria-label="Metas diárias" className="grid gap-4 md:grid-cols-2">
    {blocks.map(({ title, icon: Icon, people, target }) => <div key={title} className="card-soft bg-card p-5">
      <div className="mb-2 flex items-center justify-between gap-3"><p className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-primary" />{title}</p><span className="text-xs text-muted-foreground">Meta: {target}/dia</span></div>
      <ul className="divide-y divide-border">{people.map(p => <Row key={p.id} id={p.id} name={p.name} done={p.done} target={target} />)}{!people.length && <li className="py-3 text-sm text-muted-foreground">Sem membros nesta função.</li>}</ul>
    </div>)}
  </section>;
}


/** Vendas diretas vs. de closer no período escolhido, e quanto vendeu cada closer. */
export function SalesByChannel({ range, label }: { range?: { fromIso: string; toIso: string } | null; label?: string }) {
  const q = useQuery({ queryKey: ["commercial-sales-by-channel", range?.fromIso, range?.toIso], queryFn: () => salesByChannel({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000, retry: 2 });
  if (!range) return null;
  const r = q.data;
  const value = (cents?: number) => q.isError ? "Erro" : r ? formatSaleAmount(cents ?? 0) : "…";
  const sub = (count?: number) => r ? `${count ?? 0} ${count === 1 ? "venda" : "vendas"}` : "";
  const support = r?.support;
  const supportSub = support ? [sub(support.count), support.ai.count ? `${support.ai.count} pela IA` : "", ...support.agents.slice(0, 2).map(a => `${a.name.split(/\s+/)[0]} ${a.count}`)].filter(Boolean).join(" · ") : "";
  return <section aria-label="Vendas por canal" className="grid gap-4 md:grid-cols-2 2xl:grid-cols-5">
    <div className="crm-numbox card-soft bg-card p-5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Link2 className="h-4 w-4" />Vendas diretas · {label ?? ""}</p>
      <p className="crm-num mt-3 font-semibold">{value(r?.direct.cents)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub(r?.direct.count)} · links e lives, fora do Comercial</p>
    </div>
    <div className="crm-numbox card-soft bg-card p-5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Handshake className="h-4 w-4" />Vendas de closer · {label ?? ""}</p>
      <p className="crm-num mt-3 font-semibold">{value(r?.closer.cents)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub(r?.closer.count)}{r && r.closer.manual.count > 0 ? ` · ${r.closer.manual.count} registada${r.closer.manual.count === 1 ? "" : "s"} à mão` : ""}</p>
    </div>
    <div className="crm-numbox card-soft bg-card p-5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><PhoneCall className="h-4 w-4" />Recuperação · {label ?? ""}</p>
      <p className="crm-num mt-3 font-semibold">{value(r?.recovery.cents)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub(r?.recovery.count)} · contactados antes de pagar</p>
    </div>
    <div className="crm-numbox card-soft bg-card p-5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Headset className="h-4 w-4" />Vendas do suporte · {label ?? ""}</p>
      <p className="crm-num mt-3 font-semibold">{value(support?.cents)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{supportSub ? `${supportSub} · ` : ""}links enviados no chat</p>
    </div>
    <div className="card-soft bg-card p-5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><UserRound className="h-4 w-4" />Por closer</p>
      <ul className="mt-2 divide-y divide-border text-sm">
        {(r?.sellers ?? []).map(s => <li key={s.id ?? "none"} className="flex items-center justify-between gap-3 py-2"><span className="flex min-w-0 items-center gap-2"><StaffAvatar id={s.id} name={s.name} size={24} /><span className="truncate">{s.name}</span></span><span className="tabular-nums text-muted-foreground">{s.count} · {formatSaleAmount(s.cents)}</span></li>)}
        {r && !r.sellers.length && <li className="py-2 text-muted-foreground">Ainda sem vendas de closer.</li>}
      </ul>
    </div>
  </section>;
}
