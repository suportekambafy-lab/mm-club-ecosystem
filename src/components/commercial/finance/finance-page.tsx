import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarCheck, FileDown, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { financeMonth, financeSaleDetails, financeYear } from "@/lib/commercial/finance.functions";
import {
  daysBetween,
  lastDayOfMonth,
  monthCosts,
  shiftMonth,
} from "@/lib/commercial/finance-rules";
import { cn } from "@/lib/utils";
import {
  CARD,
  GREEN,
  LABEL,
  ORANGE,
  Segments,
  Stepper,
  Tile,
  addTo,
  cash,
  cashByCurrency,
  monthLabel,
  todayKey,
  type FinanceMonth,
} from "./ui";
import { TeamTab, rateText } from "./team-tab";
import { CostsTab } from "./costs-tab";
import { YearTab } from "./year-tab";

type Tab = "resumo" | "comissoes" | "custos" | "anual";
const TABS = [
  ["resumo", "Resumo"],
  ["comissoes", "Fixos e comissões"],
  ["custos", "Custos fixos"],
  ["anual", "Visão anual"],
] as const;
const FIRST_MONTH = "2024-01";

export function FinancePage({ isFounder }: { isFounder: boolean }) {
  const nowKey = todayKey().slice(0, 7);
  const [tab, setTab] = useState<Tab>("resumo");
  const [exporting, setExporting] = useState(false);
  const [monthKey, setMonthKey] = useState(nowKey);
  const [year, setYear] = useState(Number(nowKey.slice(0, 4)));
  const month = useQuery({
    queryKey: ["commercial-finance", "month", monthKey],
    queryFn: () => financeMonth({ data: { monthKey } }),
    refetchInterval: 120_000,
  });
  const annual = useQuery({
    queryKey: ["commercial-finance", "year", year],
    queryFn: () => financeYear({ data: { year } }),
    enabled: tab === "anual",
    refetchInterval: 120_000,
    placeholderData: keepPreviousData,
  });
  const d = month.data;
  const q = tab === "anual" ? annual : month;
  // O ano anterior fica à vista enquanto o novo carrega, mas nunca com o título errado.
  const y = annual.data?.year === year ? annual.data : undefined;

  async function exportPdf(personId?: string) {
    setExporting(true);
    try {
      // Contas acabadas de fazer, e não as que estavam no ecrã.
      const fresh = (await month.refetch({ throwOnError: true })).data;
      if (!fresh) return;
      const entries = fresh.rows.find((r) => r.id === personId)?.entries ?? [];
      const [{ downloadFinancePdf }, sales] = await Promise.all([
        import("@/lib/commercial/finance-pdf"),
        entries.length ? financeSaleDetails({ data: { keys: entries.map((e) => e.key) } }) : {},
      ]);
      await downloadFinancePdf(fresh, personId, sales);
    } catch {
      toast.error("Não foi possível criar o PDF. Tenta outra vez.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="commercial-enter space-y-6">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Financeiro da equipa</h1>
          <p className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            Só os fundadores veem esta página. A equipa recebe no último dia de cada mês.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-11 rounded-xl" disabled={!d || exporting}>
                <FileDown /> {exporting ? "A criar…" : "Exportar PDF"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-60 overflow-y-auto">
              <DropdownMenuItem onSelect={() => exportPdf()}>
                Toda a equipa e custos
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Só uma pessoa</DropdownMenuLabel>
              {d?.rows.map((r) => (
                <DropdownMenuItem key={r.id} onSelect={() => exportPdf(r.id)}>
                  <span className="truncate">{r.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Stepper
            unit="Mês"
            label={monthLabel(monthKey)}
            onPrev={() => setMonthKey(shiftMonth(monthKey, -1))}
            onNext={() => setMonthKey(shiftMonth(monthKey, 1))}
            prevDisabled={monthKey <= FIRST_MONTH}
            nextDisabled={monthKey >= nowKey}
          />
        </div>
      </section>
      <div className="flex">
        <Segments label="Financeiro" items={TABS} value={tab} onChange={setTab} />
      </div>
      {q.isError && (
        <p role="alert" className={cn(CARD, "p-5 text-sm text-destructive")}>
          {q.error instanceof Error ? q.error.message : "Não foi possível carregar o Financeiro."}
        </p>
      )}
      {tab !== "anual" && !d && !month.isError && (
        <p className="p-8 text-center text-sm text-muted-foreground">A carregar…</p>
      )}
      {tab === "resumo" && d && <Summary d={d} />}
      {tab === "comissoes" && d && (
        <TeamTab d={d} isFounder={isFounder} exporting={exporting} onExport={exportPdf} />
      )}
      {tab === "custos" && d && <CostsTab d={d} />}
      {tab === "anual" && !annual.isError && (
        <YearTab y={y} year={year} nowKey={nowKey} onYear={setYear} />
      )}
    </div>
  );
}

function Summary({ d }: { d: FinanceMonth }) {
  const month = monthLabel(d.monthKey);
  const { inflow } = d;
  const total = d.rows.reduce((t, r) => t + r.totalCents, 0);
  const paidRows = d.rows.filter((r) => r.paidAt);
  const paid = paidRows.reduce((t, r) => t + r.totalCents, 0);
  // Quem não tem nada a receber não conta como estando por pagar.
  const unpaid = d.rows.filter((r) => !r.paidAt && r.totalCents).length;
  const fixed: Record<string, number> = {},
    commissions: Record<string, number> = {};
  for (const r of d.rows) {
    if (r.fixed) addTo(fixed, r.fixed.currency, r.fixed.cents);
    for (const [c, v] of Object.entries(r.commissions)) addTo(commissions, c, v);
    addTo(commissions, "EUR", r.scaleCents + r.bonusCents);
  }
  const hasBrl = Boolean(fixed.BRL || commissions.BRL);
  const payDay = lastDayOfMonth(d.monthKey);
  const left = daysBetween(todayKey(), payDay);
  const when = new Date(`${payDay}T12:00:00Z`).toLocaleDateString("pt-PT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const costs = monthCosts(d);
  const cashIn = inflow.netCents + inflow.recurringCents;
  const cell = "min-w-0 p-5";
  return (
    <div className="space-y-7">
      <section className="space-y-3">
        <h2 className={LABEL}>O que entrou · {month}</h2>
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
          <Tile
            label="Bruto do mês"
            value={cash(inflow.grossCents, "EUR", inflow.grossCents % 100 === 0)}
            hint={`${inflow.sales} ${inflow.sales === 1 ? "venda fechada" : "vendas fechadas"} no mês (valor contratado) e parcelas de meses anteriores`}
          />
          <Tile
            label="Líquido do mês"
            tone={GREEN}
            value={cash(inflow.netCents)}
            hint="Dinheiro das vendas que entrou no mês (sem Recorrentes)"
          />
          <Tile
            label="Recorrentes do mês"
            value={cash(inflow.recurringCents)}
            hint="Parcelas pagas em Recorrentes. Não entram no líquido"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <Tile
            label="Em atraso"
            tone={ORANGE}
            value={cash(inflow.overdueCents)}
            hint="Parcelas vencidas por pagar (hoje)"
          />
          <Tile
            label="A receber"
            tone="text-primary"
            value={cash(inflow.upcomingCents)}
            hint="Parcelas por vencer"
          />
        </div>
      </section>
      <section className="space-y-3">
        <h2 className={LABEL}>Gasto com o time · {month}</h2>
        <div
          className={cn(
            CARD,
            "grid divide-y divide-border lg:grid-cols-4 lg:divide-x lg:divide-y-0",
          )}
        >
          <div className={cell}>
            <p className={cn(LABEL, "flex items-center gap-2")}>
              <CalendarCheck className="h-4 w-4" />
              Dia de pagamento
            </p>
            <p className="mt-2.5 text-xl font-semibold">{when[0].toUpperCase() + when.slice(1)}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {left > 1
                ? `Daqui a ${left} dias`
                : left === 1
                  ? "Amanhã"
                  : left === 0
                    ? "Hoje"
                    : "Já passou"}
            </p>
          </div>
          <div className={cell}>
            <p className={LABEL}>Total a pagar</p>
            <p className="mt-2.5 text-2xl font-bold tabular-nums">{cash(total)}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {d.rows.length} a receber · fixos {cashByCurrency(fixed)} · comissões{" "}
              {cashByCurrency(commissions)}
            </p>
            {hasBrl && <p className="text-[13px] text-muted-foreground">Reais a {rateText(d)}</p>}
          </div>
          <div className={cell}>
            <p className={LABEL}>Já pago</p>
            <p className={cn("mt-2.5 text-2xl font-bold tabular-nums", GREEN)}>{cash(paid)}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-[oklch(0.62_0.14_150)]"
                style={{ width: `${total > 0 ? Math.min(100, (paid / total) * 100) : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {paidRows.length} de {d.rows.length} pagos
            </p>
          </div>
          <div className={cell}>
            <p className={LABEL}>Falta pagar</p>
            <p className={cn("mt-2.5 text-2xl font-bold tabular-nums", total - paid > 0 && ORANGE)}>
              {cash(total - paid)}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {!unpaid ? "Está tudo pago" : unpaid === 1 ? "1 pessoa" : `${unpaid} pessoas`}
            </p>
          </div>
        </div>
      </section>
      <section className="space-y-3">
        <h2 className={LABEL}>O que sobra · {month}</h2>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <Tile
            label="Custos fixos"
            value={cash(costs.total)}
            hint={`${costs.active.length} ${costs.active.length === 1 ? "custo ativo" : "custos ativos"} neste mês`}
          />
          <Tile
            label="Resultado"
            value={cash(cashIn - total - costs.total)}
            hint="Líquido + Recorrentes − time − custos fixos"
          />
        </div>
      </section>
    </div>
  );
}
