import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { webinarMonthTotals } from "@/lib/commercial/webinar.functions";
import { monthlyWindow } from "@/lib/commercial/goal-rules";
import { monthlyGoalOptions } from "@/lib/commercial/queries";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { MetaHero } from "@/components/commercial/meta-hero";

/** Faturamento do mês de TODAS as vendas (Comercial + Webinar) e a meta do mês, para o banner e a pílula do /webinar. */
export function useWebinarMonth() {
  const w = monthlyWindow(new Date());
  const month = useQuery({ queryKey: ["webinar-month-totals", w.startIso, w.endIso], queryFn: () => webinarMonthTotals({ data: { fromIso: w.startIso, toIso: w.endIso } }), refetchInterval: 60_000, retry: 1 });
  const goal = useQuery({ ...monthlyGoalOptions, retry: 1 });
  return { revenueCents: month.data?.totalCents ?? null, sales: month.data?.sales ?? null, goalCents: goal.data?.goalCents ?? 0 };
}

/** Banner do topo do Início do /webinar: o mesmo do Comercial, com o faturamento de todas as vendas. */
export function WebinarMetaHero() {
  const m = useWebinarMonth();
  if (m.revenueCents == null) return <section aria-label="Meta do mês" className="h-[236px] animate-pulse rounded-3xl bg-[linear-gradient(135deg,#0b1626_0%,#101f33_60%,#152a44_100%)]" />;
  return <MetaHero revenueCents={m.revenueCents} goalCents={m.goalCents} sales={m.sales} />;
}

/** Pílula do cabeçalho do /webinar, como a do Comercial, com o faturamento de todas as vendas. */
export function WebinarPill() {
  const m = useWebinarMonth();
  if (m.revenueCents == null || m.goalCents <= 0) return null;
  const percent = Math.floor((m.revenueCents / m.goalCents) * 100);
  const month = new Intl.DateTimeFormat("pt-PT", { month: "long", timeZone: "Europe/Lisbon" }).format(new Date());
  return <Link to="/webinar" aria-label={`Meta de ${month}: ${percent}%`} className="hidden items-center gap-3 rounded-full border border-border bg-card px-4 py-1.5 text-xs transition-colors hover:bg-muted/50 lg:flex">
    <span className="text-muted-foreground">Meta de {month}</span>
    <span className="font-semibold tabular-nums">{formatSaleAmount(m.revenueCents)} <span className="font-normal text-muted-foreground">/ {formatSaleAmount(m.goalCents)}</span></span>
    <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(percent, 100)}%` }} /></span>
    <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold tabular-nums text-primary">{percent}%</span>
  </Link>;
}
