import { summarizeYear } from "@/lib/commercial/finance-rules";
import { cn } from "@/lib/utils";
import {
  CARD,
  GREEN,
  ORANGE,
  Stepper,
  TD,
  TH,
  Tile,
  cash,
  monthOnly,
  type FinanceYear,
} from "./ui";

/** Topo do eixo: 1, 2, 2,5 ou 5 × potência de 10 acima do máximo, com 3 a 5 linhas. */
function axis(maxCents: number): number[] {
  const max = Math.max(maxCents / 100, 100);
  const raw = max / 3,
    pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * pow).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
const tick = (v: number) =>
  v >= 1000 ? `${(v / 1000).toLocaleString("pt-PT")} mil` : v.toLocaleString("pt-PT");

export function YearTab({
  y,
  year,
  nowKey,
  onYear,
}: {
  y: FinanceYear | undefined;
  year: number;
  nowKey: string;
  onYear: (year: number) => void;
}) {
  const s = y ? summarizeYear(y.months, nowKey) : null;
  const ticks = y ? axis(Math.max(...y.months.flatMap((m) => [m.grossCents, m.netCents + m.recurringCents]))) : [];
  const top = ticks[ticks.length - 1] ?? 1;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Visão anual {year}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Faturamento mês a mês para comparar a evolução. Atualiza sozinho com as vendas e
            pagamentos do CRM.
          </p>
        </div>
        <Stepper
          unit="Ano"
          label={String(year)}
          onPrev={() => onYear(year - 1)}
          onNext={() => onYear(year + 1)}
          prevDisabled={year <= 2024}
          nextDisabled={year >= Number(nowKey.slice(0, 4))}
        />
      </div>
      {!y || !s ? (
        <p className="p-8 text-center text-sm text-muted-foreground">A carregar…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
            <Tile
              label="Bruto do ano"
              value={cash(s.grossCents, "EUR", true)}
              tone="text-primary"
              hint="Valor total das vendas fechadas"
            />
            <Tile
              label="Líquido do ano"
              value={cash(s.netCents)}
              tone={GREEN}
              hint={`${s.netPercent}% do bruto já entrou`}
            />
            <Tile
              label="Média mensal (bruto)"
              value={cash(s.averageCents, "EUR", true)}
              hint={`${s.closedMonths} ${s.closedMonths === 1 ? "mês fechado" : "meses fechados"} · meta batida em ${s.goalsHit}`}
            />
            <Tile
              label="Melhor mês (bruto)"
              value={s.best ? cash(s.best.grossCents, "EUR", true) : "–"}
              tone={ORANGE}
              hint={s.best ? monthOnly(s.best.monthKey) : "Ainda sem vendas"}
            />
          </div>
          <figure className={cn(CARD, "p-5")}>
            <figcaption className="flex gap-6 text-[13px]">
              <span className="flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded-[3px] bg-primary" />
                Bruto
              </span>
              <span className="flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded-[3px] bg-[oklch(0.62_0.14_150)]" />
                Líquido
              </span>
            </figcaption>
            <div aria-hidden className="mt-6 flex h-64 gap-3 sm:h-80">
              <div className="relative w-12 shrink-0 text-right text-xs text-muted-foreground">
                {ticks.map((t) => (
                  <span
                    key={t}
                    className="absolute right-0 translate-y-1/2"
                    style={{ bottom: `${(t / top) * 100}%` }}
                  >
                    {tick(t)}
                  </span>
                ))}
              </div>
              <div className="relative flex flex-1 items-end">
                {ticks.map((t) => (
                  <span
                    key={t}
                    className="absolute inset-x-0 border-t border-border"
                    style={{ bottom: `${(t / top) * 100}%` }}
                  />
                ))}
                {y.months.map((m) => (
                  <div
                    key={m.monthKey}
                    title={`${monthOnly(m.monthKey)}: bruto ${cash(m.grossCents)}, líquido ${cash(m.netCents + m.recurringCents)}`}
                    className={cn(
                      "relative flex h-full flex-1 items-end justify-center gap-0.5 sm:gap-1",
                      m.monthKey === nowKey && "opacity-55",
                    )}
                  >
                    {(
                      [
                        [m.grossCents, "bg-primary"],
                        [m.netCents + m.recurringCents, "bg-[oklch(0.62_0.14_150)]"],
                      ] as const
                    ).map(([v, c]) => (
                      <span
                        key={c}
                        className={cn("w-[34%] max-w-7 rounded-t-[4px]", c)}
                        style={{ height: `${(v / 100 / top) * 100}%` }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div aria-hidden className="mt-2 flex pl-15 text-center text-xs text-muted-foreground">
              {y.months.map((m) => (
                <span key={m.monthKey} className="flex-1">
                  <span className="sm:hidden">{monthOnly(m.monthKey)[0]}</span>
                  <span className="hidden sm:inline">{monthOnly(m.monthKey, "short")}</span>
                </span>
              ))}
            </div>
          </figure>
          <section className={cn(CARD, "overflow-x-auto")}>
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className={cn(TH, "text-left")}>Mês</th>
                  {["Vendas", "Bruto", "Líquido", "Dos quais parcelas"].map((h) => (
                    <th key={h} className={cn(TH, "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {y.months.map((m) => (
                  <tr
                    key={m.monthKey}
                    className={cn(
                      "border-b border-border",
                      m.monthKey > nowKey && "text-muted-foreground",
                    )}
                  >
                    <td className={cn(TD, "font-medium")}>{monthOnly(m.monthKey)}</td>
                    <td className={cn(TD, "text-right tabular-nums")}>{m.sales}</td>
                    {[m.grossCents, m.netCents + m.recurringCents, m.recurringCents].map((v, i) => (
                      <td key={i} className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                        {cash(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted/50 font-semibold">
                <tr>
                  <td className={TD}>Total {year}</td>
                  <td className={cn(TD, "text-right tabular-nums")}>
                    {y.months.reduce((t, m) => t + m.sales, 0)}
                  </td>
                  {[
                    s.grossCents,
                    s.netCents,
                    y.months.reduce((t, m) => t + m.recurringCents, 0),
                  ].map((v, i) => (
                    <td key={i} className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                      {cash(v)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
