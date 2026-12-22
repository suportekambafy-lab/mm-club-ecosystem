import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { describeRule, parsePercent, type CommissionRule } from "@/lib/commercial/commission-rules";
import { listCommissions, saveCommission } from "@/lib/commercial/commission.functions";
import {
  deleteBonus,
  deleteSalary,
  markTeamPaid,
  saveBonus,
  saveSalary,
  unmarkTeamPaid,
} from "@/lib/commercial/finance.functions";
import { SCALE_BANDS } from "@/lib/commercial/finance-rules";
import { parseEuros } from "@/lib/commercial/register-sale-rules";
import { cn } from "@/lib/utils";
import {
  CARD,
  FIELD,
  Field,
  FormDialog,
  LABEL,
  Pending,
  Segments,
  TD,
  TH,
  addTo,
  cash,
  cashByCurrency,
  dayLabel,
  dayOf,
  monthLabel,
  type FinanceMonth,
} from "./ui";
import { useFinanceAction } from "./use-finance-action";

type Row = FinanceMonth["rows"][number];
type Person = FinanceMonth["team"][number];
const ICON =
  "grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground";

export const rateText = (d: FinanceMonth) =>
  `1 € = ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(d.rate.rates.BRL)} (${d.rate.date ? `cotação de ${dayLabel(d.rate.date).slice(0, 5)}, BCE` : "câmbio definido em Equipa"})`;

/** "R$ 2.000 ≈ 329,57 € + 545,28 €": o que é em reais, e o resto em euros. */
function split(r: Row): string | null {
  const brl = (r.fixed?.currency === "BRL" ? r.fixed.cents : 0) + (r.commissions.BRL ?? 0);
  if (!brl) return null;
  const eur = r.totalCents - Math.round(brl / r.rate);
  return `${cash(brl, "BRL")} ≈ ${cash(r.totalCents - eur)}${eur ? ` + ${cash(eur)}` : ""}`;
}

export function TeamTab({ d, isFounder }: { d: FinanceMonth; isFounder: boolean }) {
  const { busy, run } = useFinanceAction();
  const [bonusFor, setBonusFor] = useState<string | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [confirm, setConfirm] = useState<Row | null>(null);
  const month = monthLabel(d.monthKey);
  const paid = d.rows.filter((r) => r.paidAt).length;
  const sums = d.rows.reduce(
    (t, r) => {
      if (r.fixed) addTo(t.fixed, r.fixed.currency, r.fixed.cents);
      for (const [c, v] of Object.entries(r.commissions)) addTo(t.commissions, c, v);
      t.scale += r.scaleCents;
      t.bonus += r.bonusCents;
      t.total += r.totalCents;
      return t;
    },
    {
      fixed: {} as Record<string, number>,
      commissions: {} as Record<string, number>,
      scale: 0,
      bonus: 0,
      total: 0,
    },
  );
  const allByCurrency = { ...sums.commissions };
  for (const [c, v] of Object.entries(sums.fixed)) addTo(allByCurrency, c, v);
  addTo(allByCurrency, "EUR", sums.scale + sums.bonus);

  async function confirmPaid() {
    if (!confirm) return;
    const undo = Boolean(confirm.paidAt);
    const data = { monthKey: d.monthKey, userId: confirm.id };
    await run(
      () =>
        undo
          ? unmarkTeamPaid({ data })
          : markTeamPaid({ data: { ...data, expectedCents: confirm.totalCents } }),
      undo ? "Pagamento anulado." : `${confirm.name} ficou como pago.`,
    );
    setConfirm(null);
  }

  return (
    <div className="space-y-5">
      {!d.teamReady && <Pending />}
      <section className={cn(CARD, "overflow-hidden")}>
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">
              Fixos e comissões · {month.toLocaleLowerCase("pt")}
            </h2>
            <p className="mt-1 max-w-4xl text-[13px] leading-6 text-muted-foreground">
              O total a pagar é fixo + comissões + escala + bónus. O que é em reais entra no total
              em euros a {rateText(d)}; no pagamento vale a cotação desse dia. Toque nas comissões
              para ver de onde vem cada uma. Escala = prémio do gestor sobre o caixa do time.
            </p>
          </div>
          {d.teamReady && (
            <Button className="shrink-0" onClick={() => setBonusFor("")}>
              <Plus /> Adicionar bónus
            </Button>
          )}
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className={cn(TH, "text-left")}>Pessoa</th>
                {["Fixo", "Comissões", "Escala", "Bónus", "Total a pagar"].map((h) => (
                  <th key={h} className={cn(TH, "text-right")}>
                    {h}
                  </th>
                ))}
                <th className={TH}>
                  <span className="sr-only">Pagamento</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.id} className="border-b border-border">
                  <td className={TD}>
                    <div className="flex items-center gap-3">
                      <StaffAvatar id={r.id} name={r.name} size={36} />
                      <div className="min-w-0">
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-muted-foreground">{r.role}</p>
                      </div>
                    </div>
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right font-medium tabular-nums")}>
                    {r.fixed ? (
                      cash(r.fixed.cents, r.fixed.currency)
                    ) : (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right")}>
                    {r.commissionCount || r.entries.length ? (
                      <button
                        type="button"
                        onClick={() => setDetail(r)}
                        className="rounded-lg text-right hover:underline"
                      >
                        <span className="block font-medium tabular-nums text-primary">
                          {cashByCurrency(r.commissions)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {r.commissionCount} {r.commissionCount === 1 ? "pagamento" : "pagamentos"}
                        </span>
                      </button>
                    ) : (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {r.scaleCents ? (
                      cash(r.scaleCents)
                    ) : (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    <div className="flex items-center justify-end gap-2">
                      {r.bonusCents !== 0 && <span>{cash(r.bonusCents)}</span>}
                      {d.teamReady && !r.paidAt && (
                        <button
                          type="button"
                          onClick={() => setBonusFor(r.id)}
                          aria-label={`Adicionar bónus a ${r.name}`}
                          title="Adicionar bónus"
                          className="grid h-7 w-7 place-items-center rounded-full border border-border text-muted-foreground hover:border-primary hover:text-primary"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right")}>
                    <p className="text-base font-semibold tabular-nums">{cash(r.totalCents)}</p>
                    {split(r) && (
                      <p className="text-xs tabular-nums text-muted-foreground">{split(r)}</p>
                    )}
                    {r.changedCents !== 0 && (
                      <p className="text-xs text-destructive">
                        As contas mudaram {r.changedCents > 0 ? "+" : ""}
                        {cash(r.changedCents)} depois do pagamento
                      </p>
                    )}
                  </td>
                  <td className={cn(TD, "text-right")}>
                    {r.paidAt ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirm(r)}
                        title="Anular este pagamento"
                        className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-[oklch(0.95_0.05_160)] px-3.5 text-[13px] font-medium text-[oklch(0.4_0.11_160)]"
                      >
                        <Check className="h-4 w-4" />
                        Pago a {dayOf(r.paidAt)}
                      </button>
                    ) : (
                      <Button
                        variant="outline"
                        className="h-10 rounded-xl"
                        disabled={busy || !d.teamReady || !r.totalCents}
                        onClick={() => setConfirm(r)}
                      >
                        <Check /> Marcar como pago
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!d.rows.length && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    Ainda não há ninguém na equipa. As pessoas adicionam-se em Equipa.
                  </td>
                </tr>
              )}
            </tbody>
            {d.rows.length > 0 && (
              <tfoot className="bg-muted/50 font-semibold">
                <tr>
                  <td className={TD}>Total</td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {cashByCurrency(sums.fixed)}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {cashByCurrency(sums.commissions)}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {cash(sums.scale)}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {cash(sums.bonus)}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                    {cash(sums.total)}
                    {allByCurrency.BRL ? (
                      <p className="text-xs font-normal text-muted-foreground">
                        {cashByCurrency(allByCurrency)}
                      </p>
                    ) : null}
                  </td>
                  <td
                    className={cn(TD, "text-right text-[13px] font-normal text-muted-foreground")}
                  >
                    {paid} de {d.rows.length} pagos
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <section className={cn(CARD, "p-5")}>
        <h2 className={LABEL}>Escala do gestor</h2>
        {d.scales.map((s) => (
          <p key={s.id} className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
            {d.scales.length > 1 && <b>{s.name}</b>}
            <span>
              Base (caixa do time no mês): <b className="tabular-nums">{cash(s.baseCents)}</b>
            </span>
            <span>
              Faixa: <b>{s.percent}%</b>
            </span>
            <span>
              Valor: <b className="tabular-nums">{cash(s.cents)}</b>
            </span>
          </p>
        ))}
        {!d.scales.length && (
          <p className="mt-3 text-sm">Ninguém tem o cargo de Gestor comercial. Dá-se em Equipa.</p>
        )}
        <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
          Caixa do time = pagamentos e parcelas de Recorrentes do mês, sem as vendas do próprio
          gestor nem as dos fundadores. Faixas: abaixo de{" "}
          {cash(SCALE_BANDS[0].fromCents, "EUR", true)} = 0%
          {SCALE_BANDS.map((b) => ` · ${cash(b.fromCents, "EUR", true)} = ${b.percent}%`).join("")}
        </p>
      </section>

      <Setup d={d} isFounder={isFounder} onBonus={() => setBonusFor("")} />
      <p className="text-[13px] text-muted-foreground">
        Fundadores não aparecem aqui (não recebem fixo nem comissão por esta via).
      </p>

      {bonusFor !== null && (
        <BonusDialog d={d} person={bonusFor} onClose={() => setBonusFor(null)} />
      )}
      {detail && (
        <Dialog open onOpenChange={(o) => !o && setDetail(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Comissões de {detail.name}</DialogTitle>
              <DialogDescription>
                {month} · {cashByCurrency(detail.commissions)}
              </DialogDescription>
            </DialogHeader>
            <ul className="divide-y divide-border text-sm">
              {detail.entries.map((e) => (
                <li key={e.key} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{e.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {dayOf(e.at)} · {e.detail} · como {e.role === "sdr" ? "SDR" : "closer"}
                    </p>
                  </div>
                  <span className="shrink-0 font-medium tabular-nums">
                    {cash(e.cents, e.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </DialogContent>
        </Dialog>
      )}
      {confirm && (
        <FormDialog
          busy={busy}
          onClose={() => setConfirm(null)}
          onSubmit={confirmPaid}
          submit={confirm.paidAt ? "Anular pagamento" : "Marcar como pago"}
          title={
            confirm.paidAt
              ? `Anular o pagamento de ${confirm.name}?`
              : `Marcar ${confirm.name} como pago?`
          }
          description={
            confirm.paidAt
              ? "Volta a ficar por pagar, com as contas e a cotação de hoje."
              : `${cash(confirm.totalCents)} de ${month.toLocaleLowerCase("pt")}. Fica gravado com a cotação de hoje. Isto só regista: não faz nenhuma transferência.`
          }
        />
      )}
    </div>
  );
}

function BonusDialog({
  d,
  person,
  onClose,
}: {
  d: FinanceMonth;
  person: string;
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [userId, setUserId] = useState(person);
  const [kind, setKind] = useState<"bonus" | "desconto">("bonus");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  async function save() {
    const cents = parseEuros(amount);
    if (!userId) return void toast.error("Escolhe a pessoa.");
    if (cents === null) return void toast.error("Indica um valor válido.");
    if (
      await run(
        () =>
          saveBonus({
            data: {
              userId,
              monthKey: d.monthKey,
              amountCents: kind === "bonus" ? cents : -cents,
              note,
            },
          }),
        kind === "bonus" ? "Bónus guardado." : "Ajuste guardado.",
      )
    )
      onClose();
  }
  return (
    <FormDialog
      title="Adicionar bónus"
      description={`Conta em ${monthLabel(d.monthKey).toLocaleLowerCase("pt")}.`}
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Pessoa">
        <PersonSelect
          people={d.team.filter((p) => !d.rows.find((r) => r.id === p.id)?.paidAt)}
          value={userId}
          onChange={setUserId}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo">
          <select
            className={FIELD}
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="bonus">Bónus</option>
            <option value="desconto">Desconto</option>
          </select>
        </Field>
        <Field label="Valor (€)">
          <input
            className={FIELD}
            required
            inputMode="decimal"
            placeholder="100,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Motivo (opcional)">
        <input
          className={FIELD}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function PersonSelect({
  people,
  value,
  onChange,
}: {
  people: Person[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <select className={FIELD} required value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        Escolher…
      </option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} ({p.role})
        </option>
      ))}
    </select>
  );
}

type SetupTab = "fixos" | "bonus" | "taxas";
const SETUP = [
  ["fixos", "Fixos"],
  ["bonus", "Bónus e ajustes"],
  ["taxas", "Taxas de comissão"],
] as const;

function Setup({
  d,
  isFounder,
  onBonus,
}: {
  d: FinanceMonth;
  isFounder: boolean;
  onBonus: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [tab, setTab] = useState<SetupTab>("fixos");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{
    title: string;
    description: string;
    action: () => Promise<unknown>;
    done: string;
  } | null>(null);
  const name = (id: string) =>
    d.team.find((p) => p.id === id)?.name ?? d.rows.find((r) => r.id === id)?.name ?? "Membro";
  const salaries = [...d.salaries].sort(
    (a, b) =>
      name(a.user_id).localeCompare(name(b.user_id), "pt") ||
      b.starts_on.localeCompare(a.starts_on),
  );
  const hints: Record<SetupTab, string> = {
    fixos: "Cada fixo vale a partir do início indicado. Um novo fixo fecha o anterior.",
    bonus: `Bónus e descontos de ${monthLabel(d.monthKey).toLocaleLowerCase("pt")}, em euros.`,
    taxas: isFounder
      ? "Percentagem ou valor por venda de cada pessoa. Mudar recalcula as vendas deste mês; os meses anteriores ficam como estavam."
      : "Percentagem ou valor por venda de cada pessoa. Só o fundador as altera.",
  };
  return (
    <section className={cn(CARD, "p-5")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-base font-semibold">Configuração</h2>
        <Segments label="Configuração" items={SETUP} value={tab} onChange={setTab} />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-[13px] text-muted-foreground">{hints[tab]}</p>
        {tab !== "taxas" && d.teamReady && (
          <Button
            variant="ghost"
            className="bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
            onClick={() => (tab === "fixos" ? setAdding(true) : onBonus())}
          >
            <Plus /> {tab === "fixos" ? "Novo fixo" : "Adicionar bónus"}
          </Button>
        )}
      </div>
      {tab === "taxas" ? (
        <Rates team={d.team} isFounder={isFounder} />
      ) : (
        <ul className="mt-2 divide-y divide-border text-sm">
          {tab === "fixos" &&
            salaries.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{name(s.user_id)}</p>
                  <p className="text-[13px] text-muted-foreground">
                    desde {dayLabel(s.starts_on)}
                    {s.ends_on ? ` até ${dayLabel(s.ends_on)}` : ""}
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <p>
                    <b className="tabular-nums">{cash(s.amount_cents, s.currency)}</b>
                    <span className="text-muted-foreground">/mês</span>
                  </p>
                  <button
                    type="button"
                    className={ICON}
                    aria-label={`Apagar o fixo de ${name(s.user_id)}`}
                    onClick={() =>
                      setRemoving({
                        title: `Apagar o fixo de ${name(s.user_id)}?`,
                        description: "Deixa de contar em todos os meses que ainda não foram pagos.",
                        action: () => deleteSalary({ data: { id: s.id } }),
                        done: "Fixo apagado.",
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          {tab === "bonus" &&
            d.bonuses.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{name(b.user_id)}</p>
                  <p className="text-[13px] text-muted-foreground">
                    {b.amount_cents > 0 ? "Bónus" : "Desconto"}
                    {b.note ? ` · ${b.note}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <b className="tabular-nums">{cash(b.amount_cents)}</b>
                  <button
                    type="button"
                    className={ICON}
                    aria-label={`Apagar o bónus de ${name(b.user_id)}`}
                    onClick={() =>
                      setRemoving({
                        title: `Apagar ${b.amount_cents > 0 ? "o bónus" : "o desconto"} de ${name(b.user_id)}?`,
                        description: `${cash(b.amount_cents)} em ${monthLabel(b.month_key).toLocaleLowerCase("pt")}.`,
                        action: () => deleteBonus({ data: { id: b.id } }),
                        done: "Apagado.",
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          {((tab === "fixos" && !salaries.length) || (tab === "bonus" && !d.bonuses.length)) && (
            <li className="py-6 text-center text-muted-foreground">
              {tab === "fixos"
                ? "Ainda não há fixos definidos."
                : "Sem bónus nem ajustes neste mês."}
            </li>
          )}
        </ul>
      )}
      {adding && <SalaryDialog d={d} onClose={() => setAdding(false)} />}
      {removing && (
        <FormDialog
          title={removing.title}
          description={removing.description}
          submit="Apagar"
          busy={busy}
          onClose={() => setRemoving(null)}
          onSubmit={async () => {
            await run(removing.action, removing.done);
            setRemoving(null);
          }}
        />
      )}
    </section>
  );
}

function SalaryDialog({ d, onClose }: { d: FinanceMonth; onClose: () => void }) {
  const { busy, run } = useFinanceAction();
  const [userId, setUserId] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<"BRL" | "EUR">("BRL");
  const [startsOn, setStartsOn] = useState(`${d.monthKey}-01`);
  const [note, setNote] = useState("");
  async function save() {
    const cents = parseEuros(amount.replace(/R\$/g, ""));
    if (!userId) return void toast.error("Escolhe a pessoa.");
    if (cents === null) return void toast.error("Indica um valor válido.");
    if (
      await run(
        () => saveSalary({ data: { userId, amountCents: cents, currency, startsOn, note } }),
        "Fixo guardado.",
      )
    )
      onClose();
  }
  return (
    <FormDialog
      title="Novo fixo"
      description="Um novo fixo fecha o anterior da mesma pessoa."
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Pessoa">
        <PersonSelect people={d.team} value={userId} onChange={setUserId} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor por mês">
          <input
            className={FIELD}
            required
            inputMode="decimal"
            placeholder="1.500"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Moeda">
          <select
            className={FIELD}
            value={currency}
            onChange={(e) => setCurrency(e.target.value as typeof currency)}
          >
            <option value="BRL">Real (R$)</option>
            <option value="EUR">Euro (€)</option>
          </select>
        </Field>
      </div>
      <Field label="Início">
        <input
          className={FIELD}
          required
          type="date"
          value={startsOn}
          onChange={(e) => setStartsOn(e.target.value)}
        />
      </Field>
      <Field label="Nota (opcional)">
        <input
          className={FIELD}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function Rates({ team, isFounder }: { team: Person[]; isFounder: boolean }) {
  const qc = useQueryClient();
  // A mesma lista (e a mesma cache) da página Equipa.
  const q = useQuery({ queryKey: ["commercial-commissions"], queryFn: () => listCommissions() });
  const [editing, setEditing] = useState<Person | null>(null);
  if (!q.data)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {q.isError ? "Não foi possível carregar as taxas." : "A carregar…"}
      </p>
    );
  return (
    <>
      <ul className="mt-2 divide-y divide-border text-sm">
        {team.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="font-medium">{p.name}</p>
              <p className="text-[13px] text-muted-foreground">{p.role}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-right font-medium">
                {describeRule(q.data.rules[p.id] ?? null)}
              </span>
              {isFounder && (
                <button
                  type="button"
                  className={ICON}
                  aria-label={`Alterar a comissão de ${p.name}`}
                  onClick={() => setEditing(p)}
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {editing && (
        <RateDialog
          person={editing}
          rule={q.data.rules[editing.id] ?? null}
          onClose={() => setEditing(null)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["commercial-commissions"] })}
        />
      )}
    </>
  );
}

function RateDialog({
  person,
  rule,
  onClose,
  onSaved,
}: {
  person: Person;
  rule: CommissionRule | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [kind, setKind] = useState<CommissionRule["kind"]>(rule?.kind ?? "percent");
  const [currency, setCurrency] = useState<CommissionRule["currency"]>(rule?.currency ?? "EUR");
  const [value, setValue] = useState(
    rule
      ? String(((rule.kind === "percent" ? rule.percentBp : rule.fixedCents) ?? 0) / 100).replace(
          ".",
          ",",
        )
      : "",
  );
  async function save() {
    const percentBp = kind === "percent" ? parsePercent(value) : null;
    const fixedCents = kind === "fixed" ? parseEuros(value.replace(/R\$/g, "")) : null;
    if (!value.trim() || (kind === "percent" ? percentBp : fixedCents) === null)
      return void toast.error(
        kind === "percent" ? "Indica uma percentagem entre 0 e 100." : "Indica um valor válido.",
      );
    if (
      await run(
        () =>
          saveCommission({ data: { userId: person.id, kind, percentBp, fixedCents, currency } }),
        "Comissão guardada.",
      )
    ) {
      onSaved();
      onClose();
    }
  }
  return (
    <FormDialog
      title={`Comissão de ${person.name}`}
      description="As vendas deste mês são recalculadas; as dos meses anteriores ficam como estavam."
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Tipo">
        <select
          className={FIELD}
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="percent">Percentagem da venda</option>
          <option value="fixed">Valor fixo por venda</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={kind === "percent" ? "Percentagem (%)" : "Valor por venda"}>
          <input
            className={FIELD}
            required
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <Field label="Moeda em que recebe">
          <select
            className={FIELD}
            value={currency}
            onChange={(e) => setCurrency(e.target.value as typeof currency)}
          >
            <option value="EUR">Euro (€)</option>
            <option value="BRL">Real (R$)</option>
          </select>
        </Field>
      </div>
    </FormDialog>
  );
}
