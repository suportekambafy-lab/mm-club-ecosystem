import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { activeGoalTier } from "@/lib/commercial/goal-rules";

/**
 * Cartão da meta do mês no formato do painel de referência (modelo EDA):
 * faturado de meta, percentagem, barra e as quatro caixas de ritmo.
 * Só apresenta: os valores vêm do mesmo cálculo que já alimenta "Meta do mês" no painel.
 * A meta conta o faturamento bruto (valor contratado das vendas do mês e prestações de vendas anteriores). `paid` (só no Comercial) mostra por
 * baixo quanto já entrou no mês e quanto disso veio de prestações.
 */
export function MetaHero({ revenueCents, goalCents: baseGoalCents, sales, tiers, paid }: { revenueCents: number; goalCents: number; sales?: number | null; tiers?: number[]; paid?: { paidCents: number; installmentsCents: number; installments: number } }) {
  // Com degraus (1.ª, 2.ª, 3.ª meta), a conta faz-se contra a meta em jogo: a primeira ainda por bater.
  const tier = tiers?.length ? activeGoalTier(revenueCents, tiers) : null;
  const goalCents = tier ? tier.goalCents : baseGoalCents;
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate();
  const left = Math.max(goalCents - revenueCents, 0);
  const pace = revenueCents - Math.round(goalCents * (now.getDate() / daysInMonth));
  // Mesma conta da pílula do topo: percentagem inteira, arredondada para baixo.
  const percent = goalCents > 0 ? Math.floor((revenueCents / goalCents) * 100) : 0;
  const month = new Intl.DateTimeFormat("pt-PT", { month: "long" }).format(now);
  const hasGoal = goalCents > 0;
  const boxes: { label: string; value: string; tone?: string }[] = [
    { label: "Faltam", value: hasGoal ? formatSaleAmount(left) : "—" },
    { label: "Por dia até ao fim", value: hasGoal ? formatSaleAmount(daysLeft > 0 ? Math.round(left / daysLeft) : left) : "—" },
    { label: "Ritmo ideal", value: hasGoal ? `${pace < 0 ? "-" : "+"}${formatSaleAmount(Math.abs(pace))}` : "—", tone: hasGoal ? (pace < 0 ? "text-red-300" : "text-primary") : undefined },
    { label: "Vendas no mês", value: sales == null ? "…" : String(sales) },
  ];
  return <section aria-label="Meta do mês" className="rounded-3xl bg-[linear-gradient(135deg,#0b1626_0%,#101f33_60%,#152a44_100%)] p-6 text-white sm:p-7">
    <p className="text-sm text-white/55">Meta de {month}</p>
    {tiers && tiers.length > 1 && <ul className="mt-3 flex flex-wrap gap-2" aria-label="Metas do mês">
      {tiers.map((t, i) => <li key={t} className={`rounded-full border px-3 py-1 text-xs tabular-nums ${i === tier?.index ? "border-primary bg-primary/15 font-semibold text-white" : revenueCents >= t ? "border-white/15 text-white/70 line-through decoration-white/40" : "border-white/15 text-white/55"}`}>{i + 1}ª {formatSaleAmount(t)}</li>)}
    </ul>}
    <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
      <p className="text-4xl font-bold leading-none tabular-nums sm:text-5xl">{formatSaleAmount(revenueCents)}{hasGoal && <span className="ml-2 text-base font-medium text-white/45">de {formatSaleAmount(goalCents)}</span>}</p>
      <p className="text-4xl font-bold leading-none tabular-nums text-primary sm:text-5xl">{percent}%</p>
    </div>
    {paid && <p className="mt-2 text-xs text-white/55">Faturamento bruto: valor contratado das vendas do mês e prestações de meses anteriores pagas agora. Já entrou este mês: {formatSaleAmount(paid.paidCents)}{paid.installments > 0 ? `, com ${formatSaleAmount(paid.installmentsCents)} de ${paid.installments} ${paid.installments === 1 ? "prestação paga" : "prestações pagas"}` : ""}.</p>}
    <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.min(percent, 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Meta do mês">
      <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.min(percent, 100)}%` }} />
    </div>
    <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {boxes.map(b => <div key={b.label} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
        <dt className="text-xs text-white/50">{b.label}</dt>
        <dd className={`mt-1 text-lg font-semibold tabular-nums ${b.tone ?? ""}`}>{b.value}</dd>
      </div>)}
    </dl>
  </section>;
}
