import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { monthlyGoalOptions } from "@/lib/commercial/queries";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { activeGoalTier } from "@/lib/commercial/goal-rules";

/** Pílula da meta do mês no topo do Comercial (só o super admin vê a faturação). */
export function GoalPill() {
  const { data } = useQuery({ ...monthlyGoalOptions, retry: 1 });
  if (!data || data.goalCents <= 0) return null;
  // Mesma meta em jogo do cartão do Início (1.ª, 2.ª ou 3.ª).
  const tier = activeGoalTier(data.revenueCents, data.tiers ?? []);
  const goalCents = tier.goalCents || data.goalCents;
  const percent = Math.min(100, Math.floor((data.revenueCents / goalCents) * 100));
  const nth = (data.tiers?.length ?? 0) > 1 ? `${tier.index + 1}ª meta de ` : "Meta de ";
  const month = new Intl.DateTimeFormat("pt-PT", { month: "long", timeZone: "Europe/Lisbon" }).format(new Date());
  return <Link to="/comercial" aria-label={`${nth}${month}: ${percent}%`} className="hidden items-center gap-3 rounded-full border border-border bg-card px-4 py-1.5 text-xs transition-colors hover:bg-muted/50 lg:flex">
    <span className="text-muted-foreground">{nth}{month}</span>
    <span className="font-semibold tabular-nums">{formatSaleAmount(data.revenueCents)} <span className="font-normal text-muted-foreground">/ {formatSaleAmount(goalCents)}</span></span>
    <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} /></span>
    <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold tabular-nums text-primary">{percent}%</span>
  </Link>;
}
