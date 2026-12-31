/** Financeiro de cada colaborador (pedido do Victor, 22/12/2026): os seus pagamentos e como quer receber. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, Lock, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shiftMonth, lastDayOfMonth } from "@/lib/commercial/finance-rules";
import { myFinance } from "@/lib/commercial/payout.functions";
import { kindLabel } from "@/lib/commercial/sale-detail-rules";
import { cn } from "@/lib/utils";
import { PayoutBox, PayoutDialog, ReceiptLink } from "./payout";
import {
  CARD,
  GREEN,
  ORANGE,
  Stepper,
  Tile,
  cash,
  cashByCurrency,
  dayLabel,
  dayOf,
  monthLabel,
  todayKey,
} from "./ui";

const FIRST_MONTH = "2024-01";
const LINK =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary";

export function MyFinancePage() {
  const nowKey = todayKey().slice(0, 7);
  const [monthKey, setMonthKey] = useState(nowKey);
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const q = useQuery({
    queryKey: ["commercial-finance", "mine", monthKey],
    queryFn: () => myFinance({ data: { monthKey } }),
    refetchInterval: 600_000,
  });
  const d = q.data;
  const row = d?.row ?? null;
  const month = monthLabel(monthKey);

  async function exportPdf() {
    setExporting(true);
    try {
      const fresh = (await q.refetch({ throwOnError: true })).data;
      if (!fresh?.row) return;
      const { downloadFinancePdf } = await import("@/lib/commercial/finance-pdf");
      await downloadFinancePdf(
        {
          monthKey: fresh.monthKey,
          rate: fresh.rate,
          rows: [fresh.row],
          bonuses: fresh.bonuses,
          team: [],
          costs: [],
          inflow: {
            grossCents: 0,
            sales: 0,
            netCents: 0,
            recurringCents: 0,
            overdueCents: 0,
            upcomingCents: 0,
          },
        },
        fresh.row.id,
        fresh.sales,
      );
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
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Financeiro</h1>
          <p className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            Só tu e os sócios veem isto. Os pagamentos são no último dia de cada mês.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-11 rounded-xl"
            disabled={!row || exporting}
            onClick={exportPdf}
          >
            <FileDown /> {exporting ? "A criar…" : "Exportar PDF"}
          </Button>
          <Stepper
            unit="Mês"
            label={month}
            onPrev={() => setMonthKey(shiftMonth(monthKey, -1))}
            onNext={() => setMonthKey(shiftMonth(monthKey, 1))}
            prevDisabled={monthKey <= FIRST_MONTH}
            nextDisabled={monthKey >= nowKey}
          />
        </div>
      </section>

      {q.isPending && (
        <p role="status" className={cn(CARD, "p-8 text-center text-sm text-muted-foreground")}>
          A carregar…
        </p>
      )}
      {q.isError && !d && (
        <div className={cn(CARD, "p-8 text-center text-sm")}>
          <p>Não foi possível carregar o teu Financeiro.</p>
          <Button variant="outline" className="mt-3" onClick={() => q.refetch()}>
            Tentar outra vez
          </Button>
        </div>
      )}
      {d && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label={row?.paidAt ? "Recebido" : "A receber"}
              value={cash(row?.totalCents ?? 0)}
              tone={row?.paidAt ? GREEN : undefined}
              hint={
                row?.paidAt
                  ? `Pago a ${dayOf(row.paidAt)}`
                  : `Previsto para ${dayLabel(lastDayOfMonth(monthKey))}`
              }
            />
            <Tile
              label="Fixo"
              value={row?.fixed ? cash(row.fixed.cents, row.fixed.currency) : "–"}
            />
            <Tile
              label="Comissões"
              value={cashByCurrency(row?.commissions ?? {})}
              hint={`${row?.commissionCount ?? 0} ${row?.commissionCount === 1 ? "pagamento" : "pagamentos"}`}
            />
            <Tile
              label={row?.scaleCents ? "Escala e bónus" : "Bónus e ajustes"}
              value={cash((row?.scaleCents ?? 0) + (row?.bonusCents ?? 0))}
              hint={d.bonuses
                .map((b) => b.note)
                .filter(Boolean)
                .join(" · ")}
            />
          </section>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className={cn(CARD, "order-2 overflow-hidden lg:order-1")}>
              <h2 className="p-5 pb-3 text-base font-semibold">
                Comissões de {month.toLocaleLowerCase("pt")}
              </h2>
              {row?.entries.length ? (
                <ul className="divide-y divide-border border-t border-border text-sm">
                  {row.entries.map((e) => {
                    const sale = d.sales[e.key];
                    return (
                      <li
                        key={e.key}
                        className="flex items-start justify-between gap-3 px-5 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{e.label}</p>
                          <p className="text-xs leading-5 text-muted-foreground">
                            {dayOf(e.at)} · {e.detail}
                            {e.percentBp !== null &&
                              ` · ${(e.percentBp / 100).toLocaleString("pt-PT")}% de ${cash(e.baseCents)}`}
                          </p>
                          {sale && (
                            <p className="text-xs leading-5 text-muted-foreground">
                              {kindLabel(sale)}
                              {sale.contractCents !== null &&
                                ` · venda de ${cash(sale.contractCents)}`}
                              {sale.method && ` · ${sale.method}`}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-medium tabular-nums">
                          {cash(e.cents, e.currency)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="border-t border-border p-5 text-sm text-muted-foreground">
                  Ainda não tens comissões neste mês.
                </p>
              )}
            </section>

            <div className="order-1 space-y-5 lg:order-2">
              <section className={cn(CARD, "space-y-3 p-5")}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Como recebes</h2>
                  {d.payoutsReady && d.payout && (
                    <button type="button" className={LINK} onClick={() => setEditing(true)}>
                      <Pencil className="h-3 w-3" /> Alterar
                    </button>
                  )}
                </div>
                {!d.payoutsReady ? (
                  <p className="text-sm text-muted-foreground">Disponível em breve.</p>
                ) : d.payout ? (
                  <PayoutBox payout={d.payout} />
                ) : (
                  <>
                    <p className={cn("text-sm", ORANGE)}>
                      Falta dizeres para onde te devemos pagar.
                    </p>
                    <Button className="w-full" onClick={() => setEditing(true)}>
                      Adicionar os meus dados
                    </Button>
                  </>
                )}
              </section>
              <section className={cn(CARD, "p-5")}>
                <h2 className="text-base font-semibold">Pagamentos recebidos</h2>
                {d.payments.length ? (
                  <ul className="mt-2 divide-y divide-border text-sm">
                    {d.payments.map((p) => (
                      <li
                        key={p.monthKey}
                        className="flex items-center justify-between gap-3 py-3 last:pb-0"
                      >
                        <div>
                          <p className="font-medium">{monthLabel(p.monthKey)}</p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {cash(p.totalCents)} · pago a {dayOf(p.paidAt)}
                          </p>
                        </div>
                        {p.receipt?.url ? (
                          <ReceiptLink url={p.receipt.url} className={LINK} />
                        ) : (
                          <span className="text-xs text-muted-foreground">Sem comprovativo</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Ainda não há pagamentos.</p>
                )}
              </section>
            </div>
          </div>
        </>
      )}
      {editing && d && <PayoutDialog payout={d.payout} onClose={() => setEditing(false)} />}
    </div>
  );
}
