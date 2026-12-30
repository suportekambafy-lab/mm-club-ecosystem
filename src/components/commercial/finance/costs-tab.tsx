import { Fragment, useState } from "react";
import { Ban, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteCost, endCost, saveCost } from "@/lib/commercial/finance.functions";
import {
  COST_CATEGORIES,
  costActiveIn,
  costMonthlyEur,
  daysBetween,
  lastDayOfMonth,
  nextBilling,
  type FixedCost,
  type Rates,
} from "@/lib/commercial/finance-rules";
import { parseEuros } from "@/lib/commercial/register-sale-rules";
import { cn } from "@/lib/utils";
import {
  CARD,
  FIELD,
  Field,
  FormDialog,
  Pending,
  TD,
  TH,
  Tile,
  cash,
  dayLabel,
  monthLabel,
  todayKey,
  type FinanceMonth,
} from "./ui";
import { useFinanceAction } from "./use-finance-action";

/** Sem cotação (BCE em baixo) um custo em dólares não se converte: fica de fora da soma e diz-se. */
const inEur = (c: FixedCost, rates: Rates): number | null => {
  try {
    return costMonthlyEur(c, rates);
  } catch {
    return null;
  }
};
export function monthCosts(d: Pick<FinanceMonth, "costs" | "monthKey" | "rate">) {
  const active = d.costs
    .filter((c) => costActiveIn(c, d.monthKey))
    .map((c) => ({ ...c, eur: inEur(c, d.rate.rates) }));
  return {
    active,
    total: active.reduce((t, c) => t + (c.eur ?? 0), 0),
    missing: active.filter((c) => c.eur === null).length,
  };
}

const ICON =
  "grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground";

export function CostsTab({ d }: { d: FinanceMonth }) {
  const { busy, run } = useFinanceAction();
  const [editing, setEditing] = useState<FixedCost | "new" | null>(null);
  const [asking, setAsking] = useState<{ cost: FixedCost; what: "end" | "delete" } | null>(null);
  const { active, total, missing } = monthCosts(d);
  const groups = [...new Set(active.map((c) => c.category))]
    .map((name) => {
      const items = active.filter((c) => c.category === name);
      return { name, items, cents: items.reduce((t, c) => t + (c.eur ?? 0), 0) };
    })
    .sort((a, b) => b.cents - a.cents);
  const today = todayKey();
  const next =
    d.costs
      .flatMap((c) => {
        const day = nextBilling(c, today);
        return day ? [{ c, day }] : [];
      })
      .sort((a, b) => a.day.localeCompare(b.day))[0] ?? null;
  const inDays = next ? daysBetween(today, next.day) : 0;
  const month = monthLabel(d.monthKey);
  // Terminar conta até ao fim do mês que se está a ver, sem passar de hoje.
  const endDay = lastDayOfMonth(d.monthKey) < today ? lastDayOfMonth(d.monthKey) : today;

  async function confirm() {
    if (!asking) return;
    const { cost, what } = asking;
    await run(
      () =>
        what === "delete"
          ? deleteCost({ data: { id: cost.id } })
          : endCost({ data: { id: cost.id, endedOn: endDay } }),
      what === "delete" ? "Custo apagado." : "Custo terminado.",
    );
    setAsking(null);
  }

  return (
    <div className="space-y-5">
      {!d.costsReady && <Pending />}
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Tile
          label={`Custos fixos · ${month}`}
          value={cash(total)}
          hint={
            missing
              ? `Sem cotação para ${missing} ${missing === 1 ? "custo" : "custos"}: não entram na soma`
              : "Anuais contam 1/12 por mês"
          }
        />
        <Tile
          label="Por ano"
          value={cash(total * 12, "EUR", true)}
          hint={`${active.length} ${active.length === 1 ? "custo ativo" : "custos ativos"} neste mês`}
        />
        {next ? (
          <Tile
            label="Próxima cobrança"
            value={cash(next.c.amount_cents, next.c.currency)}
            hint={`${next.c.name} · ${dayLabel(next.day)} (${inDays === 0 ? "hoje" : inDays === 1 ? "amanhã" : `daqui a ${inDays} dias`})`}
          />
        ) : (
          <Tile
            label="Próxima cobrança"
            hint="Indique o dia da cobrança nos custos para ver aqui a próxima."
          />
        )}
      </div>
      {groups.length > 0 && (
        <section className={cn(CARD, "p-5")}>
          <h2 className="text-[15px] font-semibold">Onde vai o dinheiro</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {groups.map((g) => {
              const pct = total ? Math.round((g.cents / total) * 100) : 0;
              return (
                <li
                  key={g.name}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[200px_1fr_150px]"
                >
                  <span>{g.name}</span>
                  <div className="order-last col-span-2 h-2.5 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-right tabular-nums">
                    <b>{cash(g.cents)}</b>
                    <span className="text-muted-foreground"> · {pct}%</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className={cn(CARD, "overflow-hidden")}>
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Custos fixos do MM Club</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Ferramentas, plataformas, escritório e serviços que se pagam todos os meses ou todos
              os anos.
            </p>
          </div>
          {d.costsReady && (
            <Button className="shrink-0" onClick={() => setEditing("new")}>
              <Plus /> Adicionar custo
            </Button>
          )}
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className={cn(TH, "text-left")}>Custo</th>
                <th className={cn(TH, "text-right")}>Valor</th>
                <th className={cn(TH, "text-right")}>Por mês (€)</th>
                <th className={cn(TH, "text-left")}>Cobrança</th>
                <th className={cn(TH, "text-left")}>Pagamento</th>
                <th className={TH}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.name}>
                  <tr className="border-b border-border bg-muted/40">
                    <th
                      scope="rowgroup"
                      colSpan={2}
                      className="px-5 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground"
                    >
                      {g.name}
                    </th>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums text-muted-foreground">
                      {cash(g.cents)}
                    </td>
                    <td colSpan={3} />
                  </tr>
                  {g.items.map((c) => (
                    <tr key={c.id} className="border-b border-border">
                      <td className={cn(TD, "font-medium")}>
                        {c.name}
                        {c.ended_on && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            até {dayLabel(c.ended_on)}
                          </span>
                        )}
                      </td>
                      <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                        {cash(c.amount_cents, c.currency)}
                        <span className="text-muted-foreground">
                          /{c.period === "ano" ? "ano" : "mês"}
                        </span>
                      </td>
                      <td
                        className={cn(
                          TD,
                          "whitespace-nowrap text-right font-semibold tabular-nums",
                        )}
                      >
                        {c.eur === null ? "–" : cash(c.eur)}
                      </td>
                      <td className={TD}>
                        {c.billing_day ? (
                          `Dia ${c.billing_day}`
                        ) : (
                          <span className="text-muted-foreground">–</span>
                        )}
                      </td>
                      <td className={TD}>
                        {c.payment_method || <span className="text-muted-foreground">–</span>}
                      </td>
                      <td className={TD}>
                        {d.costsReady && (
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              className={ICON}
                              title="Editar"
                              aria-label={`Editar ${c.name}`}
                              onClick={() => setEditing(c)}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            {c.ended_on ? (
                              <button
                                type="button"
                                className={ICON}
                                disabled={busy}
                                title="Voltar a ativar"
                                aria-label={`Voltar a ativar ${c.name}`}
                                onClick={() =>
                                  run(
                                    () => endCost({ data: { id: c.id, endedOn: null } }),
                                    "Custo ativo outra vez.",
                                  )
                                }
                              >
                                <RotateCcw className="h-4 w-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={ICON}
                                title="Terminar"
                                aria-label={`Terminar ${c.name}`}
                                onClick={() => setAsking({ cost: c, what: "end" })}
                              >
                                <Ban className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              className={ICON}
                              title="Apagar"
                              aria-label={`Apagar ${c.name}`}
                              onClick={() => setAsking({ cost: c, what: "delete" })}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              {!active.length && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    Sem custos fixos neste mês.
                  </td>
                </tr>
              )}
            </tbody>
            {active.length > 0 && (
              <tfoot className="bg-muted/50 font-semibold">
                <tr>
                  <td className={TD} colSpan={2}>
                    Total do mês
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {cash(total)}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
      {editing && (
        <CostDialog
          cost={editing === "new" ? null : editing}
          monthKey={d.monthKey}
          onClose={() => setEditing(null)}
        />
      )}
      {asking && (
        <FormDialog
          busy={busy}
          onClose={() => setAsking(null)}
          onSubmit={confirm}
          submit={asking.what === "delete" ? "Apagar" : "Terminar"}
          title={
            asking.what === "delete"
              ? `Apagar ${asking.cost.name}?`
              : `Terminar ${asking.cost.name}?`
          }
          description={
            asking.what === "delete"
              ? "Sai das contas de todos os meses, incluindo os anteriores. Se só deixaste de pagar, usa Terminar."
              : `Conta até ${month.toLocaleLowerCase("pt")} e deixa de contar nos meses seguintes. O histórico fica.`
          }
        />
      )}
    </div>
  );
}

function CostDialog({
  cost,
  monthKey,
  onClose,
}: {
  cost: FixedCost | null;
  monthKey: string;
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [f, setF] = useState({
    name: cost?.name ?? "",
    category: cost?.category ?? (COST_CATEGORIES[0] as string),
    amount: cost ? String(cost.amount_cents / 100).replace(".", ",") : "",
    currency: cost?.currency ?? "EUR",
    period: cost?.period ?? "mes",
    billingDay: cost?.billing_day ? String(cost.billing_day) : "",
    paymentMethod: cost?.payment_method ?? "",
    startsOn: cost ? (cost.starts_on ?? "") : `${monthKey}-01`,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((v) => ({ ...v, [k]: e.target.value }));
  async function save() {
    const cents = parseEuros(f.amount.replace(/R?\$/g, ""));
    if (cents === null) return void toast.error("Indica um valor válido.");
    const billingDay = f.billingDay.trim() ? Number(f.billingDay) : null;
    if (
      billingDay !== null &&
      !(Number.isInteger(billingDay) && billingDay >= 1 && billingDay <= 31)
    )
      return void toast.error("O dia da cobrança vai de 1 a 31.");
    const data = {
      id: cost?.id,
      name: f.name,
      amountCents: cents,
      currency: f.currency as "EUR" | "BRL" | "USD",
      period: f.period as "mes" | "ano",
      category: f.category,
      billingDay,
      paymentMethod: f.paymentMethod,
      startsOn: f.startsOn || null,
    };
    if (await run(() => saveCost({ data }), "Custo guardado.")) onClose();
  }
  const categories = [...new Set<string>([...COST_CATEGORIES, f.category])];
  return (
    <FormDialog
      title={cost ? "Editar custo" : "Adicionar custo"}
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Nome">
        <input
          className={FIELD}
          required
          maxLength={120}
          placeholder="Ex.: Canva"
          value={f.name}
          onChange={set("name")}
        />
      </Field>
      <Field label="Categoria">
        <select className={FIELD} value={f.category} onChange={set("category")}>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Valor">
          <input
            className={FIELD}
            required
            inputMode="decimal"
            placeholder="12,00"
            value={f.amount}
            onChange={set("amount")}
          />
        </Field>
        <Field label="Moeda">
          <select className={FIELD} value={f.currency} onChange={set("currency")}>
            <option value="EUR">€</option>
            <option value="BRL">R$</option>
            <option value="USD">US$</option>
          </select>
        </Field>
        <Field label="Paga-se">
          <select className={FIELD} value={f.period} onChange={set("period")}>
            <option value="mes">Por mês</option>
            <option value="ano">Por ano</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dia da cobrança">
          <input
            className={FIELD}
            inputMode="numeric"
            placeholder="1 a 31"
            value={f.billingDay}
            onChange={set("billingDay")}
          />
        </Field>
        <Field label="Início">
          <input className={FIELD} type="date" value={f.startsOn} onChange={set("startsOn")} />
        </Field>
      </div>
      <Field label="Pagamento (opcional)">
        <input
          className={FIELD}
          maxLength={120}
          placeholder="Ex.: Cartão da empresa"
          value={f.paymentMethod}
          onChange={set("paymentMethod")}
        />
      </Field>
    </FormDialog>
  );
}
