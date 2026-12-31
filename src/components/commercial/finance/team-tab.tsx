import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Mail, Pencil, Plus, Trash2, FileDown } from "lucide-react";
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
import { EDA_ID, weekendBp } from "@/lib/commercial/commission-terms";
import {
  deleteCommissionPeriod,
  listCommissions,
  saveCommission,
} from "@/lib/commercial/commission.functions";
import {
  deleteBonus,
  deleteSalary,
  markTeamPaid,
  saveBonus,
  saveCommissionOverride,
  saveSalary,
  saveTotalCommission,
  unmarkTeamPaid,
} from "@/lib/commercial/finance.functions";
import { PAYOUT_INFO } from "@/lib/commercial/payout-rules";
import { SCALE_BANDS, lastDayOfMonth, shiftMonth } from "@/lib/commercial/finance-rules";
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
import {
  EmailDialog,
  PayoutBox,
  PayoutDialog,
  ReceiptDialog,
  ReceiptInput,
  ReceiptLink,
  sendEmailTo,
  sendReceipt,
} from "./payout";
import { useFinanceAction } from "./use-finance-action";

type Row = FinanceMonth["rows"][number];
type Person = FinanceMonth["team"][number];
type Entry = Row["entries"][number];
const PILL =
  "inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary";
/** 1050 -> "10,5%" */
const percentText = (bp: number) =>
  `${(bp / 100).toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%`;
/** Ajustar o que vale agora: sugere o dia em que começou, se foi neste mês, para não mexer nos dias de antes. */
const suggestedStart = (monthKey: string, starts: string[]) =>
  [`${monthKey}-01`, ...starts.filter((x) => x <= lastDayOfMonth(monthKey))].sort().at(-1)!;
const ruleText = (r: CommissionRule | null) =>
  !r
    ? "Definir %"
    : r.kind === "percent"
      ? percentText(r.percentBp ?? 0)
      : `${cash(r.fixedCents ?? 0, r.currency)}/venda`;
/** O que a pessoa ganha: a taxa das vendas dela, ou a percentagem sobre tudo o que é pago no Comercial. */
const rowRule = (r: Row) => {
  if (r.totalBp !== null) return `${percentText(r.totalBp)} do Comercial`;
  const weekend =
    r.rule?.kind === "percent"
      ? weekendBp(r.role.includes("SDR") ? "sdr" : "closer", r.rule.percentBp)
      : null;
  return `${ruleText(r.rule)}${weekend === null ? "" : ` · fim de semana ${percentText(weekend)}`}`;
};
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

export function TeamTab({
  d,
  isFounder,
  exporting,
  onExport,
}: {
  d: FinanceMonth;
  isFounder: boolean;
  exporting: boolean;
  onExport: (personId: string) => void;
}) {
  const { busy, run } = useFinanceAction();
  const [bonusFor, setBonusFor] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [salaryFor, setSalaryFor] = useState<Row | null>(null);
  const [rateFor, setRateFor] = useState<Row | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  // Lê-se dos dados atuais, para a lista mudar logo depois de se ajustar uma venda.
  const detail = d.rows.find((r) => r.id === detailId) ?? null;
  const [confirm, setConfirm] = useState<Row | null>(null);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptFor, setReceiptFor] = useState<Row | null>(null);
  const [payoutFor, setPayoutFor] = useState<Row | null>(null);
  const [emailTo, setEmailTo] = useState<Row[] | null>(null);
  // Pagos antes de haver email, ou em que ele falhou.
  const withoutEmail = d.rows.filter((r) => r.paidAt && r.id !== EDA_ID && !d.emails[r.id]);
  const month = monthLabel(d.monthKey);
  const paid = d.rows.filter((r) => r.paidAt).length;
  const leftCents = d.rows.reduce((t, r) => t + (r.paidAt ? 0 : r.totalCents), 0);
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
  // A escala só aparece quando alguém recebe por ela neste mês.
  const withScale = d.scales.length > 0 || sums.scale !== 0;
  const allByCurrency = { ...sums.commissions };
  for (const [c, v] of Object.entries(sums.fixed)) addTo(allByCurrency, c, v);
  addTo(allByCurrency, "EUR", sums.scale + sums.bonus);

  async function confirmPaid() {
    if (!confirm) return;
    const undo = Boolean(confirm.paidAt);
    const data = { monthKey: d.monthKey, userId: confirm.id };
    const done = await run(
      () =>
        undo
          ? unmarkTeamPaid({ data })
          : markTeamPaid({ data: { ...data, expectedCents: confirm.totalCents } }),
      undo ? "Pagamento anulado." : `${confirm.name} ficou como pago.`,
    );
    // Se só o comprovativo falhar, o pagamento fica marcado e junta-se depois, na linha da pessoa.
    const stored =
      done && !undo && receipt
        ? await run(() => sendReceipt(receipt, data), "Comprovativo guardado.")
        : done;
    closeConfirm();
    // O email só segue depois do comprovativo. Se este falhar, segue quando for junto na linha da pessoa.
    if (stored && !undo && confirm.id !== EDA_ID)
      await run(() => sendEmailTo(confirm, d.monthKey), `Email enviado a ${confirm.name}.`);
  }
  function closeConfirm() {
    setConfirm(null);
    setReceipt(null);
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
              O total a pagar é fixo + comissões + {withScale && "escala + "}bónus. O que é em reais
              entra no total em euros a {rateText(d)}; no pagamento vale a cotação desse dia. Toque
              nas comissões para ver de onde vem cada uma.
              {withScale && " Escala = prémio do gestor sobre o caixa do time."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {withoutEmail.length > 0 && (
              <Button variant="outline" disabled={busy} onClick={() => setEmailTo(withoutEmail)}>
                <Mail /> Enviar email aos já pagos ({withoutEmail.length})
              </Button>
            )}
            {d.teamReady && (
              <Button onClick={() => setBonusFor("")}>
                <Plus /> Adicionar bónus
              </Button>
            )}
          </div>
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className={cn(TH, "text-left")}>Pessoa</th>
                {[
                  "Fixo",
                  "Comissões",
                  ...(withScale ? ["Escala"] : []),
                  "Bónus",
                  "Total a pagar",
                ].map((h) => (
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
                        <button
                          type="button"
                          className={cn(PILL, "mt-1")}
                          disabled={exporting}
                          aria-label={`Exportar o PDF de ${r.name}`}
                          onClick={() => onExport(r.id)}
                        >
                          <FileDown className="h-3 w-3" /> PDF
                        </button>
                        {d.payoutsReady && d.team.some((p) => p.id === r.id) && r.id !== EDA_ID && (
                          <button
                            type="button"
                            className={cn(PILL, "ml-1.5 mt-1")}
                            aria-label={`Dados bancários de ${r.name}`}
                            onClick={() => setPayoutFor(r)}
                          >
                            {d.payouts[r.id] ? (
                              <Pencil className="h-3 w-3" />
                            ) : (
                              <Plus className="h-3 w-3" />
                            )}{" "}
                            Dados bancários
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right font-medium tabular-nums")}>
                    <p>
                      {r.fixed ? (
                        cash(r.fixed.cents, r.fixed.currency)
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </p>
                    {d.teamReady && !r.paidAt && (
                      <button
                        type="button"
                        className={cn(PILL, "mt-1")}
                        aria-label={`Ajustar o fixo de ${r.name}`}
                        onClick={() => setSalaryFor(r)}
                      >
                        <Pencil className="h-3 w-3" /> Ajustar
                      </button>
                    )}
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-right")}>
                    <div className="flex flex-col items-end">
                      {r.commissionCount || r.entries.length || r.movedOut.length ? (
                        <button
                          type="button"
                          onClick={() => setDetailId(r.id)}
                          className="rounded-lg text-right hover:underline"
                        >
                          <span className="block font-medium tabular-nums text-primary">
                            {cashByCurrency(r.commissions)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {r.commissionCount}{" "}
                            {r.commissionCount === 1 ? "pagamento" : "pagamentos"}
                          </span>
                        </button>
                      ) : (
                        <span className="block text-muted-foreground">–</span>
                      )}
                      {isFounder ? (
                        <button
                          type="button"
                          className={cn(PILL, "mt-1")}
                          aria-label={`Ajustar a comissão de ${r.name}`}
                          onClick={() => setRateFor(r)}
                        >
                          <Pencil className="h-3 w-3" /> {rowRule(r)}
                        </button>
                      ) : (
                        (r.rule || r.totalBp !== null) && (
                          <span className="block text-xs text-muted-foreground">{rowRule(r)}</span>
                        )
                      )}
                    </div>
                  </td>
                  {withScale && (
                    <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                      {r.scaleCents ? (
                        cash(r.scaleCents)
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                  )}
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
                    {d.payoutsReady && r.paidAt && (
                      <div className="mt-1.5 flex justify-end gap-1.5">
                        {d.receipts[r.id]?.url && (
                          <ReceiptLink url={d.receipts[r.id].url!} className={PILL} />
                        )}
                        <button
                          type="button"
                          className={PILL}
                          disabled={busy}
                          onClick={() => setReceiptFor(r)}
                        >
                          {d.receipts[r.id] ? "Trocar" : "Adicionar comprovativo"}
                        </button>
                      </div>
                    )}
                    {r.paidAt && r.id !== EDA_ID && (
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          className={PILL}
                          disabled={busy}
                          title={d.emails[r.id] ? "Enviar outra vez" : undefined}
                          onClick={() => setEmailTo([r])}
                        >
                          <Mail className="h-3 w-3" />
                          {d.emails[r.id]
                            ? `Email enviado a ${dayOf(d.emails[r.id].sentAt)}${d.emails[r.id].current ? "" : ", sem este comprovativo"}`
                            : "Enviar email"}
                        </button>
                      </div>
                    )}
                    {d.payoutsReady && !r.paidAt && r.id !== EDA_ID && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {d.payouts[r.id]
                          ? PAYOUT_INFO[d.payouts[r.id].method].label
                          : "Sem dados para pagar"}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
              {!d.rows.length && (
                <tr>
                  <td colSpan={withScale ? 7 : 6} className="p-8 text-center text-muted-foreground">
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
                  {withScale && (
                    <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>
                      {cash(sums.scale)}
                    </td>
                  )}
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
                    <p>
                      {paid} de {d.rows.length} pagos
                    </p>
                    <p className="whitespace-nowrap font-semibold tabular-nums text-foreground">
                      Falta pagar {cash(leftCents)}
                    </p>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {withScale && (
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
          <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
            Caixa do time = pagamentos e parcelas de Recorrentes do mês, sem as vendas do próprio
            gestor nem as dos fundadores. Faixas: abaixo de{" "}
            {cash(SCALE_BANDS[0].fromCents, "EUR", true)} = 0%
            {SCALE_BANDS.map((b) => ` · ${cash(b.fromCents, "EUR", true)} = ${b.percent}%`).join(
              "",
            )}
          </p>
        </section>
      )}

      <Setup d={d} isFounder={isFounder} onBonus={() => setBonusFor("")} />
      <p className="text-[13px] text-muted-foreground">
        Os sócios e a EDA só aparecem aqui se tiverem comissão sobre tudo o que é pago no Comercial.
      </p>

      {bonusFor !== null && (
        <BonusDialog d={d} person={bonusFor} onClose={() => setBonusFor(null)} />
      )}
      {detail && (
        <Dialog open onOpenChange={(o) => !o && !entry && setDetailId(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Comissões de {detail.name}</DialogTitle>
              <DialogDescription>
                {month} · {cashByCurrency(detail.commissions)}
                {isFounder && d.ratesReady && !detail.paidAt
                  ? ". Toca no lápis para mudar a percentagem de uma venda ou o mês em que se paga."
                  : ""}
              </DialogDescription>
            </DialogHeader>
            <ul className="divide-y divide-border text-sm">
              {[...detail.entries, ...detail.movedOut].map((e) => (
                <li key={e.key} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{e.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {dayOf(e.at)} · {e.detail}
                      {e.role === "total" ? "" : ` · como ${e.role === "sdr" ? "SDR" : "closer"}`}
                      {e.percentBp !== null &&
                        ` · ${percentText(e.percentBp)} de ${cash(e.baseCents)}`}
                    </p>
                    {e.payMonth !== e.sourceMonth && (
                      <p className="text-xs font-medium text-primary">
                        {e.payMonth === d.monthKey
                          ? `Venda de ${monthLabel(e.sourceMonth).toLocaleLowerCase("pt")}, paga neste mês`
                          : `Não conta aqui: paga-se em ${monthLabel(e.payMonth).toLocaleLowerCase("pt")}`}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={cn(
                        "font-medium tabular-nums",
                        e.payMonth !== d.monthKey && "text-muted-foreground line-through",
                      )}
                    >
                      {cash(e.cents, e.currency)}
                    </span>
                    {isFounder && d.ratesReady && !detail.paidAt && (
                      <button
                        type="button"
                        className={ICON}
                        aria-label={`Ajustar a comissão da venda de ${e.label}`}
                        onClick={() => setEntry(e)}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </DialogContent>
        </Dialog>
      )}
      {payoutFor && (
        <PayoutDialog
          person={payoutFor}
          payout={d.payouts[payoutFor.id] ?? null}
          onClose={() => setPayoutFor(null)}
        />
      )}
      {emailTo && <EmailDialog d={d} people={emailTo} onClose={() => setEmailTo(null)} />}
      {receiptFor && (
        <ReceiptDialog
          person={receiptFor}
          monthKey={d.monthKey}
          replacing={Boolean(d.receipts[receiptFor.id])}
          onClose={() => setReceiptFor(null)}
        />
      )}
      {entry && <EntryDialog entry={entry} onClose={() => setEntry(null)} />}
      {salaryFor && <SalaryDialog d={d} row={salaryFor} onClose={() => setSalaryFor(null)} />}
      {rateFor && (
        <RateDialog d={d} person={rateFor} rule={rateFor.rule} onClose={() => setRateFor(null)} />
      )}
      {confirm && (
        <FormDialog
          busy={busy}
          onClose={closeConfirm}
          onSubmit={confirmPaid}
          submit={confirm.paidAt ? "Anular pagamento" : "Marcar como pago"}
          title={
            confirm.paidAt
              ? `Anular o pagamento de ${confirm.name}?`
              : `Marcar ${confirm.name} como pago?`
          }
          description={
            confirm.paidAt
              ? `Volta a ficar por pagar, com as contas e a cotação de hoje.${d.emails[confirm.id] ? ` O email que ${confirm.name} já recebeu não se apaga.` : ""}`
              : `${cash(confirm.totalCents)} de ${month.toLocaleLowerCase("pt")}. Fica gravado com a cotação de hoje. Isto só regista: não faz nenhuma transferência.`
          }
        >
          {d.payoutsReady && !confirm.paidAt && (
            <>
              {d.payouts[confirm.id] ? (
                <PayoutBox payout={d.payouts[confirm.id]} amount={cash(confirm.totalCents)} />
              ) : (
                confirm.id !== EDA_ID && (
                  <p className="rounded-xl bg-muted px-3.5 py-3 text-sm">
                    Ainda não há dados bancários de {confirm.name}. Preenche-os no botão “Dados
                    bancários”, junto ao nome.
                  </p>
                )
              )}
              <ReceiptInput file={receipt} onChange={setReceipt} />
              {confirm.id !== EDA_ID && (
                <p className="flex gap-2 text-[13px] leading-5 text-muted-foreground">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {confirm.name} recebe logo um email com o total,{" "}
                    {receipt ? "o comprovativo" : "o comprovativo (se o escolheres aqui)"} e o PDF
                    das vendas.
                  </span>
                </p>
              )}
            </>
          )}
        </FormDialog>
      )}
    </div>
  );
}

/** Ajuste de uma só venda: a percentagem e o mês em que se paga. */
function EntryDialog({ entry: e, onClose }: { entry: Entry; onClose: () => void }) {
  const { busy, run } = useFinanceAction();
  const [percent, setPercent] = useState(
    e.percentBp === null ? "" : String(e.percentBp / 100).replace(".", ","),
  );
  const [payMonth, setPayMonth] = useState(e.payMonth);
  const months = [...new Set([e.sourceMonth, shiftMonth(e.sourceMonth, 1), e.payMonth])].sort();
  const base = { entryKey: e.key, userId: e.personId, sourceMonth: e.sourceMonth };
  async function save() {
    const typed = percent.trim() ? parsePercent(percent) : null;
    if (percent.trim() && typed === null)
      return void toast.error("Indica uma percentagem entre 0 e 100.");
    // Sem mexer na percentagem de uma venda normal, ela continua a seguir a taxa da pessoa.
    const percentBp = !e.adjusted && typed === e.percentBp ? null : typed;
    if (
      await run(
        () => saveCommissionOverride({ data: { ...base, payMonth, percentBp } }),
        "Venda ajustada.",
      )
    )
      onClose();
  }
  return (
    <FormDialog
      title={`Venda de ${e.label}`}
      description={`${dayOf(e.at)} · ${cash(e.baseCents)}. Muda só esta venda.`}
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Percentagem (%)">
          <input
            className={FIELD}
            inputMode="decimal"
            placeholder="Taxa normal"
            value={percent}
            onChange={(ev) => setPercent(ev.target.value)}
          />
        </Field>
        <Field label="Pagar em">
          <select
            className={FIELD}
            value={payMonth}
            onChange={(ev) => setPayMonth(ev.target.value)}
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {e.adjusted && (
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          disabled={busy}
          onClick={async () => {
            if (
              await run(
                () =>
                  saveCommissionOverride({
                    data: { ...base, payMonth: e.sourceMonth, percentBp: null },
                  }),
                "Venda de volta ao normal.",
              )
            )
              onClose();
          }}
        >
          Voltar à taxa e ao mês normais
        </Button>
      )}
    </FormDialog>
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
      ? "Percentagem ou valor por venda de cada pessoa. Conta a taxa que valia no dia de cada venda. Pagamentos de sábado e domingo: closer de 7% passa a 10% e SDR de 5% passa a 7%."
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
        <Rates d={d} isFounder={isFounder} />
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

function SalaryDialog({
  d,
  row,
  onClose,
}: {
  d: FinanceMonth;
  /** Pessoa cujo fixo se ajusta; sem ela, escolhe-se na lista. */
  row?: Row;
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [userId, setUserId] = useState(row?.id ?? "");
  const [amount, setAmount] = useState(
    row?.fixed ? String(row.fixed.cents / 100).replace(".", ",") : "",
  );
  const [currency, setCurrency] = useState<"BRL" | "EUR">(
    row?.fixed?.currency === "EUR" ? "EUR" : "BRL",
  );
  const [startsOn, setStartsOn] = useState(() =>
    suggestedStart(
      d.monthKey,
      d.salaries.filter((x) => x.user_id === row?.id).map((x) => x.starts_on),
    ),
  );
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
      title={row ? `Ajustar o fixo de ${row.name}` : "Novo fixo"}
      description={
        row
          ? "Vale a partir do dia indicado. Os meses anteriores ficam como estavam."
          : "Um novo fixo fecha o anterior da mesma pessoa."
      }
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      {!row && (
        <Field label="Pessoa">
          <PersonSelect people={d.team} value={userId} onChange={setUserId} />
        </Field>
      )}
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

function Rates({ d, isFounder }: { d: FinanceMonth; isFounder: boolean }) {
  const { busy, run } = useFinanceAction();
  const [removing, setRemoving] = useState<{ person: Person; startsOn: string } | null>(null);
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
        {[...d.team, ...d.partners].map((p) => {
          const totals = d.totals
            .filter((x) => x.userId === p.id)
            .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
          const total = d.rows.find((r) => r.id === p.id)?.totalBp ?? null;
          const periods = d.periods
            .filter((x) => x.userId === p.id)
            .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
          return (
            <li key={p.id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="font-medium">{p.name}</p>
                <p className="text-[13px] text-muted-foreground">{p.role}</p>
                {totals.map((x) => (
                  <p key={`total-${x.startsOn}`} className="text-[13px]">
                    {x.percentBp === null
                      ? "Só as vendas próprias"
                      : `${percentText(x.percentBp)} de tudo o que é pago no Comercial`}{" "}
                    desde {dayLabel(x.startsOn)}
                  </p>
                ))}
                {periods.map((x) => (
                  <p key={x.startsOn} className="flex items-center gap-1 text-[13px]">
                    {describeRule(x.rule)} desde {dayLabel(x.startsOn)}
                    {isFounder && periods.length > 1 && (
                      <button
                        type="button"
                        className="grid h-7 w-7 place-items-center text-muted-foreground hover:text-foreground"
                        aria-label={`Apagar a taxa de ${p.name} desde ${dayLabel(x.startsOn)}`}
                        onClick={() => setRemoving({ person: p, startsOn: x.startsOn })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </p>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-right font-medium">
                  {total === null
                    ? describeRule(q.data.rules[p.id] ?? null)
                    : `${percentText(total)} do Comercial`}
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
          );
        })}
      </ul>
      {editing && (
        <RateDialog
          d={d}
          person={editing}
          rule={q.data.rules[editing.id] ?? null}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <FormDialog
          title={`Apagar a taxa de ${removing.person.name}?`}
          description={`A que começa a ${dayLabel(removing.startsOn)}. As vendas desde esse dia passam a contar com a taxa anterior.`}
          submit="Apagar"
          busy={busy}
          onClose={() => setRemoving(null)}
          onSubmit={async () => {
            await run(
              () =>
                deleteCommissionPeriod({
                  data: { userId: removing.person.id, startsOn: removing.startsOn },
                }),
              "Taxa apagada.",
            );
            setRemoving(null);
          }}
        />
      )}
    </>
  );
}

function RateDialog({
  d,
  person,
  rule,
  onClose,
}: {
  d: FinanceMonth;
  person: Pick<Person, "id" | "name">;
  rule: CommissionRule | null;
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const partner = d.partners.some((p) => p.id === person.id);
  const totals = d.totals.filter((x) => x.userId === person.id);
  const total = d.rows.find((r) => r.id === person.id)?.totalBp ?? null;
  // "total" = sobre tudo o que é pago no Comercial; "own" = só nas vendas da pessoa.
  const [scope, setScope] = useState<"own" | "total">(partner || total !== null ? "total" : "own");
  const [totalValue, setTotalValue] = useState(
    total === null ? "" : String(total / 100).replace(".", ","),
  );
  const [totalStart, setTotalStart] = useState(() =>
    suggestedStart(
      d.monthKey,
      totals.map((x) => x.startsOn),
    ),
  );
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
  const [startsOn, setStartsOn] = useState(() =>
    suggestedStart(
      d.monthKey,
      d.periods.filter((x) => x.userId === person.id).map((x) => x.startsOn),
    ),
  );
  async function saveTotal() {
    const percentBp = parsePercent(totalValue);
    if (!totalValue.trim() || percentBp === null)
      return void toast.error("Indica uma percentagem entre 0 e 100.");
    if (
      await run(
        () => saveTotalCommission({ data: { userId: person.id, percentBp, startsOn: totalStart } }),
        "Comissão guardada.",
      )
    )
      onClose();
  }
  async function save() {
    if (scope === "total") return saveTotal();
    const percentBp = kind === "percent" ? parsePercent(value) : null;
    const fixedCents = kind === "fixed" ? parseEuros(value.replace(/R\$/g, "")) : null;
    if (!value.trim() || (kind === "percent" ? percentBp : fixedCents) === null)
      return void toast.error(
        kind === "percent" ? "Indica uma percentagem entre 0 e 100." : "Indica um valor válido.",
      );
    if (
      await run(async () => {
        // Deixa de contar o total do Comercial a partir do mesmo dia.
        if (total !== null)
          await saveTotalCommission({ data: { userId: person.id, percentBp: null, startsOn } });
        return saveCommission({
          data: {
            userId: person.id,
            kind,
            percentBp,
            fixedCents,
            currency,
            ...(d.ratesReady ? { startsOn } : {}),
          },
        });
      }, "Comissão guardada.")
    )
      onClose();
  }
  return (
    <FormDialog
      title={`Comissão de ${person.name}`}
      description={
        scope === "total" || d.ratesReady
          ? "Conta nas vendas a partir do dia indicado. As de antes ficam com a taxa que tinham."
          : "As vendas deste mês são recalculadas; as dos meses anteriores ficam como estavam."
      }
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      {d.totalsReady && !partner && (
        <Field label="Sobre">
          <select
            className={FIELD}
            value={scope}
            onChange={(e) => setScope(e.target.value as typeof scope)}
          >
            <option value="own">As vendas desta pessoa</option>
            <option value="total">Tudo o que é pago no Comercial</option>
          </select>
        </Field>
      )}
      {scope === "total" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Percentagem (%)">
              <input
                className={FIELD}
                required
                inputMode="decimal"
                value={totalValue}
                onChange={(e) => setTotalValue(e.target.value)}
              />
            </Field>
            <Field label="A partir de">
              <input
                className={FIELD}
                required
                type="date"
                value={totalStart}
                onChange={(e) => setTotalStart(e.target.value)}
              />
            </Field>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Vendas, sinais e parcelas de toda a equipa, em euros. As vendas próprias já estão
            incluídas e não somam outra vez.
          </p>
        </>
      ) : (
        <>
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
          {d.ratesReady && (
            <Field label="A partir de">
              <input
                className={FIELD}
                required
                type="date"
                value={startsOn}
                onChange={(e) => setStartsOn(e.target.value)}
              />
            </Field>
          )}
        </>
      )}
    </FormDialog>
  );
}
