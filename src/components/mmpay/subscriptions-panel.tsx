import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Repeat } from "lucide-react";
import { cancelMmpaySubscription, chargeMmpaySubscriptionNow, createManualMmpaySubscription, deleteMmpaySubscription, listMmpaySubscriptionCharges, listMmpaySubscriptions, markMmpaySubscriptionChargePaid } from "@/lib/mmpay.functions";
import { intervalLabel, manualSubscriptionPlan, type BillingInterval } from "@/lib/mmpay/subscription-rules";
import { formatMoney } from "@/lib/billing/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Pendente", cls: "bg-muted text-muted-foreground" },
  active: { label: "Ativa", cls: "bg-primary/15 text-primary" },
  past_due: { label: "Em atraso", cls: "bg-destructive/15 text-destructive" },
  cancelled: { label: "Cancelada", cls: "bg-muted text-muted-foreground" },
  completed: { label: "Concluída", cls: "bg-secondary text-secondary-foreground" },
};
const date = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" }) : "—");

const FIELD = "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary";
const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const EMPTY_FORM = { name: "", email: "", phone: "", product: "", amount: "", interval: "month" as BillingInterval, cycles: "", paid: "1", start: "" };

/**
 * Botão "Adicionar assinatura" (super admin): regista à mão um plano antigo ou pago por fora.
 * Não tem cartão guardado, por isso o MMpay nunca o cobra; as prestações marcam-se como pagas à mão.
 */
export function AddSubscriptionButton() {
  const qc = useQueryClient();
  const subs = useQuery({ queryKey: ["mmpay-subs"], queryFn: () => listMmpaySubscriptions() });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY_FORM);
  const set = <K extends keyof typeof EMPTY_FORM>(k: K, v: (typeof EMPTY_FORM)[K]) => setF(prev => ({ ...prev, [k]: v }));
  const products = [...new Set((subs.data ?? []).map(s => s.product_title))].slice(0, 30);

  const amountCents = Math.round(Number(f.amount.trim().replace(",", ".")) * 100);
  const totalCycles = f.cycles.trim() ? Number(f.cycles) : null;
  const paidCycles = f.paid.trim() ? Number(f.paid) : 0;
  const start = f.start || todayKey();
  const problem =
    f.name.trim().length < 2 ? "Escreve o nome do cliente."
    : !/^\S+@\S+\.\S+$/.test(f.email.trim()) ? "Escreve o email do cliente."
    : f.product.trim().length < 2 ? "Escreve o produto."
    : !Number.isFinite(amountCents) || amountCents < 100 ? "O valor de cada prestação tem de ser pelo menos 1 €."
    : totalCycles != null && (!Number.isInteger(totalCycles) || totalCycles < 1 || totalCycles > 600) ? "O número de prestações tem de ser entre 1 e 600."
    : !Number.isInteger(paidCycles) || paidCycles < 0 || paidCycles > 600 ? "Prestações já pagas: escreve um número."
    : totalCycles != null && paidCycles > totalCycles ? "As prestações pagas não podem ser mais do que o total."
    : null;
  const plan = problem ? null : manualSubscriptionPlan({ startedAt: new Date(`${start}T12:00:00.000Z`), interval: f.interval, intervalCount: 1, totalCycles, paidCycles, amountCents, now: new Date() });
  const day = (d: Date | null) => (d ? d.toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" }) : "—");

  const create = useMutation({
    mutationFn: () => createManualMmpaySubscription({ data: { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() || null, productTitle: f.product.trim(), amountCents, interval: f.interval, totalCycles, paidCycles, startDate: start } }),
    onSuccess: () => {
      toast.success("Assinatura adicionada.");
      setF(EMPTY_FORM); setOpen(false);
      for (const k of ["mmpay-subs", "commercial-sales-list", "commercial-monthly-goal", "commercial-revenue-range", "commercial-students", "commercial-finance"]) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return <>
    <Button onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Adicionar assinatura</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar assinatura</DialogTitle>
          <DialogDescription>Para planos antigos ou pagos por fora do MMpay. Fica sem cartão guardado: o MMpay não cobra sozinho, cada prestação é marcada como paga à mão.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3 text-sm" onSubmit={e => { e.preventDefault(); if (!problem && !create.isPending) create.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Nome do cliente</span><input className={FIELD} value={f.name} onChange={e => set("name", e.target.value)} maxLength={120} autoComplete="off" /></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Email</span><input className={FIELD} type="email" value={f.email} onChange={e => set("email", e.target.value)} maxLength={200} autoComplete="off" /></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Telefone (opcional)</span><input className={FIELD} value={f.phone} onChange={e => set("phone", e.target.value)} maxLength={30} autoComplete="off" /></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Produto</span><input className={FIELD} list="manual-sub-products" value={f.product} onChange={e => set("product", e.target.value)} maxLength={120} autoComplete="off" /><datalist id="manual-sub-products">{products.map(p => <option key={p} value={p} />)}</datalist></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Valor de cada prestação (€)</span><input className={FIELD} inputMode="decimal" placeholder="ex.: 350" value={f.amount} onChange={e => set("amount", e.target.value)} /></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Periodicidade</span>
              <select className={FIELD} value={f.interval} onChange={e => set("interval", e.target.value as BillingInterval)}><option value="month">Por mês</option><option value="week">Por semana</option><option value="year">Por ano</option></select></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Número de prestações</span><input className={FIELD} inputMode="numeric" placeholder="vazio = sem fim definido" value={f.cycles} onChange={e => set("cycles", e.target.value.replace(/\D/g, ""))} /></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Prestações já pagas</span><input className={FIELD} inputMode="numeric" value={f.paid} onChange={e => set("paid", e.target.value.replace(/\D/g, ""))} /></label>
            <label className="space-y-1 sm:col-span-2"><span className="text-xs text-muted-foreground">Data da primeira prestação</span><input className={FIELD} type="date" value={start} max="2099-12-31" onChange={e => set("start", e.target.value)} /></label>
          </div>
          <div className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px]">
            {problem ? <p className="text-muted-foreground">{problem}</p> : plan && <>
              <p className="font-medium">{plan.totalAmountCents != null ? `${formatMoney(plan.totalAmountCents, "EUR")} em ${totalCycles}x de ${formatMoney(amountCents, "EUR")}` : `${formatMoney(amountCents, "EUR")} ${intervalLabel(f.interval, 1)}, sem fim definido`} · {plan.paidDates.length} {plan.paidDates.length === 1 ? "paga" : "pagas"}</p>
              <p className="mt-1 text-muted-foreground">
                {plan.status === "completed" ? "Fica como Concluída: está tudo pago."
                  : plan.status === "past_due" ? `Fica Em atraso: a prestação ${plan.paidDates.length + 1} vencia a ${day(plan.nextDueAt)}. Marca-a como paga quando o cliente pagar.`
                  : `Fica Ativa: a prestação ${plan.paidDates.length + 1} vence a ${day(plan.nextDueAt)}.`}
                {plan.leftCents ? ` Falta receber ${formatMoney(plan.leftCents, "EUR")}.` : ""}
              </p>
              {plan.paidDates.length > 0 && <p className="mt-1 text-muted-foreground">Pagas registadas a: {plan.paidDates.slice(0, 6).map(d => day(d)).join(", ")}{plan.paidDates.length > 6 ? "…" : ""}.</p>}
            </>}
          </div>
          <p className="text-xs text-muted-foreground">Não adiciones aqui um plano que o MMpay já cobra sozinho nem pagamentos que já estão em Pagamentos: ficavam contados duas vezes nas contas.</p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Fechar</Button>
            <Button type="submit" disabled={Boolean(problem) || create.isPending}>{create.isPending ? "A guardar…" : "Adicionar assinatura"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}

/** `canManage` (só o super admin, em Recorrentes) mostra "marcar como paga" e "apagar". */
export function MmpaySubscriptions({ canManage = false }: { canManage?: boolean } = {}) {
  const qc = useQueryClient();
  const subs = useQuery({ queryKey: ["mmpay-subs"], queryFn: () => listMmpaySubscriptions() });
  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const open = subs.data?.find((s) => s.id === openId) ?? null;
  const charges = useQuery({
    queryKey: ["mmpay-sub-charges", openId],
    queryFn: () => listMmpaySubscriptionCharges({ data: { id: openId! } }),
    enabled: Boolean(openId),
  });
  const [customAmount, setCustomAmount] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const chargeNow = useMutation({
    mutationFn: () => {
      const v = customAmount.trim().replace(",", ".");
      const cents = v ? Math.round(Number(v) * 100) : null;
      if (cents !== null && (!Number.isFinite(cents) || cents < 100)) throw new Error("O valor manual tem de ser pelo menos 1 €.");
      return chargeMmpaySubscriptionNow({ data: { id: openId!, amountCents: cents } });
    },
    onSuccess: () => {
      toast.success("Cobrança feita com sucesso.");
      setCustomAmount("");
      void qc.invalidateQueries({ queryKey: ["mmpay-subs"] });
      void qc.invalidateQueries({ queryKey: ["mmpay-sub-charges", openId] });
    },
    onError: (e: Error) => {
      toast.error(e.message);
      void qc.invalidateQueries({ queryKey: ["mmpay-sub-charges", openId] });
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["mmpay-subs"] });
    void qc.invalidateQueries({ queryKey: ["mmpay-sub-charges", openId] });
    for (const k of ["commercial-sales-list", "commercial-monthly-goal", "commercial-revenue-range", "commercial-students", "commercial-finance"]) void qc.invalidateQueries({ queryKey: [k] });
  };
  // Prestação paga fora do MMpay (transferência, dinheiro): fica registada como paga, sem cobrar o cartão.
  const markPaid = useMutation({
    mutationFn: () => {
      const v = paidAmount.trim().replace(",", ".");
      const cents = v ? Math.round(Number(v) * 100) : null;
      if (cents != null && (!Number.isFinite(cents) || cents < 100)) throw new Error("Valor inválido.");
      return markMmpaySubscriptionChargePaid({ data: { id: openId!, amountCents: cents } });
    },
    onSuccess: (r) => { toast.success(`Prestação ${r.cycle} marcada como paga.`); setPaidAmount(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => deleteMmpaySubscription({ data: { id: openId! } }),
    onSuccess: () => { toast.success("Assinatura apagada."); setOpenId(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const cancel = useMutation({
    mutationFn: () => cancelMmpaySubscription({ data: { id: openId!, reason: reason.trim() || null } }),
    onSuccess: () => {
      toast.success("Assinatura cancelada. Não haverá mais cobranças.");
      setReason("");
      void qc.invalidateQueries({ queryKey: ["mmpay-subs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section aria-label="Assinaturas">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-xl font-semibold">Assinaturas</h2>
        <span className="text-sm text-muted-foreground">{subs.data?.length ?? 0}</span>
      </div>
      {subs.isLoading ? (
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-1" />
      ) : !subs.data?.length ? (
        <div className="border-y border-border py-12 text-center text-sm text-muted-foreground">
          <Repeat className="mx-auto mb-3 h-6 w-6" />
          Ainda não há assinaturas. Aparecem aqui depois do primeiro pagamento.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface-1">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                {["Cliente", "Produto", "Valor", "Periodicidade", "Próxima", "Cobranças", "Duração", "Estado"].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {subs.data.map((s) => (
                <tr key={s.id} onClick={() => setOpenId(s.id)} className="cursor-pointer border-t border-border hover:bg-muted/40">
                  <td className="px-4 py-3"><p className="font-medium">{s.customer_name ?? "—"}</p><p className="text-xs text-muted-foreground">{s.customer_email}</p></td>
                  <td className="px-4 py-3">{s.product_title}</td>
                  <td className="px-4 py-3">
                    {s.total_amount_cents && s.total_cycles ? (
                      <>
                        <p>{formatMoney(s.total_amount_cents, s.currency)}</p>
                        <p className="text-xs text-muted-foreground">{s.total_cycles}x de {formatMoney(s.amount_cents, s.currency)}</p>
                      </>
                    ) : (
                      formatMoney(s.amount_cents, s.currency)
                    )}
                  </td>
                  <td className="px-4 py-3">{intervalLabel(s.billing_interval as BillingInterval, s.billing_interval_count)}</td>
                  <td className="px-4 py-3">{date(s.next_charge_at)}</td>
                  <td className="px-4 py-3">{s.charges_count}{s.total_cycles ? ` / ${s.total_cycles}` : ""}</td>
                  <td className="px-4 py-3">{s.total_cycles ? `${s.total_cycles} cobranças` : "Indeterminada"}</td>
                  <td className="px-4 py-3"><span className={cn("rounded-full px-2.5 py-1 text-xs", STATUS[s.status]?.cls)}>{STATUS[s.status]?.label ?? s.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{open?.product_title}</DialogTitle></DialogHeader>
          {open ? (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-2 gap-3 text-muted-foreground">
                <p>Cliente: <span className="text-foreground">{open.customer_name ?? "—"} · {open.customer_email}{open.customer_phone ? ` · ${open.customer_phone}` : ""}</span></p>
                <p>Início: <span className="text-foreground">{date(open.started_at)}</span></p>
                {open.manual ? <p className="col-span-2 rounded-lg bg-muted/60 px-3 py-2 text-xs">Adicionada à mão · sem cartão guardado. O MMpay não cobra esta assinatura: marca cada prestação como paga quando o cliente pagar.</p> : null}
                <p>Última cobrança: <span className="text-foreground">{date(open.last_charge_at)}</span></p>
                <p>{open.manual && open.status === "past_due" ? "Vencia a" : "Próxima"}: <span className="text-foreground">{date(open.next_charge_at)}</span></p>
                {open.completed_at ? <p>Concluída: <span className="text-foreground">{date(open.completed_at)}</span></p> : null}
                {open.cancelled_at ? <p>Cancelada: <span className="text-foreground">{date(open.cancelled_at)}{open.cancel_reason ? ` — ${open.cancel_reason}` : ""}</span></p> : null}
              </div>
              <div>
                <h3 className="mb-2 font-semibold">Histórico de cobranças</h3>
                {charges.isLoading ? <div className="h-16 animate-pulse rounded-xl bg-muted" /> : (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {(charges.data ?? []).map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                        <span>Cobrança {c.cycle_number}{c.attempt > 1 ? ` (tentativa ${c.attempt})` : ""} · {date(c.finished_at ?? c.created_at)}</span>
                        <span className="flex items-center gap-2">
                          {formatMoney(c.amount_cents, "EUR")}
                          <span className={cn("rounded-full px-2 py-0.5 text-xs", c.status === "paid" ? "bg-primary/15 text-primary" : c.status === "failed" ? "bg-destructive/15 text-destructive" : "bg-muted")}>
                            {c.status === "paid" ? ((c.cycle_number > 1 || open.manual) && !c.viva_transaction_id ? "Paga · marcada à mão" : "Paga") : c.status === "failed" ? "Falhou" : "Em curso"}
                          </span>
                        </span>
                        {c.error ? <p className="w-full text-xs text-destructive">{c.error}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {!open.manual && ["active", "past_due"].includes(open.status) && (!open.total_cycles || open.charges_count < open.total_cycles) ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <h3 className="font-semibold">Cobrar agora (antecipar)</h3>
                  <p className="text-xs text-muted-foreground">
                    Cobra já a prestação {open.charges_count + 1} no cartão do cliente. Deixa o valor vazio para cobrar o valor previsto, ou escreve um valor manual. As datas seguintes mantêm-se.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input value={customAmount} onChange={(e) => setCustomAmount(e.target.value)} inputMode="decimal" placeholder="Valor manual em € (opcional)"
                      className="min-w-0 flex-1 rounded-xl border border-border bg-background px-4 py-2.5 outline-none focus:border-primary" />
                    <Button disabled={chargeNow.isPending} onClick={() => {
                      const label = customAmount.trim() ? `${customAmount.trim()} €` : "o valor previsto";
                      if (window.confirm(`Cobrar agora ${label} a ${open.customer_name ?? open.customer_email}?`)) chargeNow.mutate();
                    }}>
                      {chargeNow.isPending ? "A cobrar…" : "Cobrar agora"}
                    </Button>
                  </div>
                </div>
              ) : null}
              {canManage && ["active", "past_due"].includes(open.status) && (!open.total_cycles || open.charges_count < open.total_cycles) ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <h3 className="font-semibold">Marcar prestação como paga</h3>
                  <p className="text-xs text-muted-foreground">
                    Para quando o cliente pagou a prestação {open.charges_count + 1} por fora (transferência, dinheiro). Fica registada como paga{open.manual ? "" : " e o cartão não é cobrado por ela"}. Deixa o valor vazio para usar o valor previsto.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} inputMode="decimal" placeholder="Valor recebido em € (opcional)"
                      className="min-w-0 flex-1 rounded-xl border border-border bg-background px-4 py-2.5 outline-none focus:border-primary" />
                    <Button variant="outline" disabled={markPaid.isPending} onClick={() => {
                      if (window.confirm(`Marcar a prestação ${open.charges_count + 1} de ${open.customer_name ?? open.customer_email} como já paga?${open.manual ? "" : " O cartão não será cobrado por esta prestação."}`)) markPaid.mutate();
                    }}>
                      {markPaid.isPending ? "A guardar…" : `Marcar prestação ${open.charges_count + 1} como paga`}
                    </Button>
                  </div>
                </div>
              ) : null}
              {canManage && ["completed", "cancelled"].includes(open.status) ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">Apagar tira esta assinatura e o histórico de cobranças da lista e das contas. Usa para limpar testes; não dá para desfazer.</p>
                  <Button variant="destructive" disabled={remove.isPending} onClick={() => {
                    if (window.confirm(`Apagar a assinatura "${open.product_title}" de ${open.customer_name ?? open.customer_email} e todo o histórico de cobranças? Não dá para desfazer.`)) remove.mutate();
                  }}>
                    {remove.isPending ? "A apagar…" : "Apagar assinatura"}
                  </Button>
                </div>
              ) : null}
              {["pending", "active", "past_due"].includes(open.status) ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Motivo do cancelamento (opcional)"
                    className="w-full rounded-xl border border-border bg-background px-4 py-2.5 outline-none focus:border-primary" />
                  <Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
                    {cancel.isPending ? "A cancelar…" : "Cancelar assinatura"}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
