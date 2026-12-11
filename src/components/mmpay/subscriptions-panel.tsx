import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Repeat } from "lucide-react";
import { cancelMmpaySubscription, chargeMmpaySubscriptionNow, deleteMmpaySubscription, listMmpaySubscriptionCharges, listMmpaySubscriptions, markMmpaySubscriptionChargePaid } from "@/lib/mmpay.functions";
import { intervalLabel, type BillingInterval } from "@/lib/mmpay/subscription-rules";
import { formatMoney } from "@/lib/billing/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Pendente", cls: "bg-muted text-muted-foreground" },
  active: { label: "Ativa", cls: "bg-primary/15 text-primary" },
  past_due: { label: "Em atraso", cls: "bg-destructive/15 text-destructive" },
  cancelled: { label: "Cancelada", cls: "bg-muted text-muted-foreground" },
  completed: { label: "Concluída", cls: "bg-secondary text-secondary-foreground" },
};
const date = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" }) : "—");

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
                <p>Última cobrança: <span className="text-foreground">{date(open.last_charge_at)}</span></p>
                <p>Próxima: <span className="text-foreground">{date(open.next_charge_at)}</span></p>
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
                            {c.status === "paid" ? (c.cycle_number > 1 && !c.viva_transaction_id ? "Paga · marcada à mão" : "Paga") : c.status === "failed" ? "Falhou" : "Em curso"}
                          </span>
                        </span>
                        {c.error ? <p className="w-full text-xs text-destructive">{c.error}</p> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {["active", "past_due"].includes(open.status) && (!open.total_cycles || open.charges_count < open.total_cycles) ? (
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
                    Para quando o cliente pagou a prestação {open.charges_count + 1} por fora (transferência, dinheiro). Fica registada como paga e o cartão não é cobrado por ela. Deixa o valor vazio para usar o valor previsto.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} inputMode="decimal" placeholder="Valor recebido em € (opcional)"
                      className="min-w-0 flex-1 rounded-xl border border-border bg-background px-4 py-2.5 outline-none focus:border-primary" />
                    <Button variant="outline" disabled={markPaid.isPending} onClick={() => {
                      if (window.confirm(`Marcar a prestação ${open.charges_count + 1} de ${open.customer_name ?? open.customer_email} como já paga? O cartão não será cobrado por esta prestação.`)) markPaid.mutate();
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
