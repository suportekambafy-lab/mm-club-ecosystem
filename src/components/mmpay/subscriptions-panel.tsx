import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, CreditCard, MessageCircle, Plus, Repeat, Search } from "lucide-react";
import { cancelMmpaySubscription, changeMmpaySubscriptionPlan, createMmpayCardLink, chargeMmpaySubscriptionNow, createManualMmpaySubscription, deleteMmpaySubscription, listMmpaySubscriptionCharges, listMmpaySubscriptions, markMmpaySubscriptionChargePaid } from "@/lib/mmpay.functions";
import { daysUntil, dueInLabel, installmentsLabel, intervalLabel, MAX_REPLAN_INSTALLMENTS, replanInstallments, manualSubscriptionPlan, type BillingInterval } from "@/lib/mmpay/subscription-rules";
import { CARD_LINK_DAYS } from "@/lib/mmpay/card-link";
import { formatMoney } from "@/lib/billing/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { recurringPeople } from "@/lib/commercial/crm.functions";
import { setSubscriptionSeller } from "@/lib/commercial/commercial-sales.functions";
import { StaffAvatar } from "@/components/commercial/staff-avatar";

// Mesmas cores da página Vendas: azul a decorrer, verde tudo pago, vermelho em atraso.
const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Pendente", cls: "bg-muted text-muted-foreground" },
  active: { label: "Ativa", cls: "bg-[oklch(0.95_0.04_250)] text-[oklch(0.45_0.16_255)]" },
  past_due: { label: "Em atraso", cls: "bg-destructive/10 text-destructive" },
  cancelled: { label: "Cancelada", cls: "bg-muted text-muted-foreground" },
  completed: { label: "Concluída", cls: "bg-[oklch(0.95_0.05_160)] text-[oklch(0.4_0.11_160)]" },
};
type StateFilter = "all" | "active" | "past_due" | "completed" | "cancelled";
const STATE_FILTERS: [StateFilter, string][] = [["all", "Todas"], ["active", "Ativas"], ["past_due", "Em atraso"], ["completed", "Concluídas"], ["cancelled", "Canceladas"]];
const TH = "px-4 py-3 text-left text-xs font-medium text-muted-foreground";
const filterChip = (on: boolean) => cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");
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
    <Button variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Adicionar assinatura</Button>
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

/** Cria o link que o cliente abre para trocar o cartão. Usar com key={id}, para nunca mostrar o link de outro cliente. */
function CardLinkBox({ id, phone }: { id: string; phone: string | null }) {
  const link = useMutation({ mutationFn: () => createMmpayCardLink({ data: { id } }), onError: (e: Error) => toast.error(e.message) });
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast.success(done), () => toast.error("Não foi possível copiar. Copia o link à mão."));
  const digits = (phone ?? "").replace(/\D/g, "");
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <h3 className="font-semibold">Trocar o cartão</h3>
      <p className="text-xs text-muted-foreground">
        Cria um link para o cliente pôr um cartão novo. Se tiver uma prestação vencida, paga-a ao trocar; senão, não paga nada. O link vale {CARD_LINK_DAYS} dias.
      </p>
      {!link.data ? (
        <Button variant="outline" disabled={link.isPending} onClick={() => link.mutate()}><CreditCard className="mr-1.5 h-4 w-4" />{link.isPending ? "A criar…" : "Criar link do cartão"}</Button>
      ) : (
        <div className="space-y-2">
          <input readOnly aria-label="Link para trocar o cartão" value={link.data.url} onFocus={(e) => e.currentTarget.select()} className={FIELD} />
          <div className="flex flex-wrap gap-2">
            <Button asChild><a href={`https://wa.me/${digits}?text=${encodeURIComponent(link.data.message)}`} target="_blank" rel="noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" />Enviar no WhatsApp</a></Button>
            <Button variant="outline" onClick={() => copy(link.data.url, "Link copiado.")}><Copy className="mr-1.5 h-4 w-4" />Copiar link</Button>
            <Button variant="outline" onClick={() => copy(link.data.message, "Mensagem copiada.")}>Copiar mensagem</Button>
          </div>
        </div>
      )}
    </div>
  );
}

type PlanSub = { id: string; customer_name: string | null; customer_email: string; currency: string; manual: boolean; charges_count: number; paid_cents: number; total_cents: number | null; left_cents: number | null; next_charge_at: string | null; billing_interval: string; billing_interval_count: number };

/** Divide de novo só o que falta pagar (ex.: pagou 166 € de 997 € e quer o resto em 3x). Usar com key={id}. */
function ChangePlanBox({ sub, onDone }: { sub: PlanSub; onDone: () => void }) {
  const today = todayKey();
  const planned = sub.next_charge_at ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date(sub.next_charge_at)) : today;
  const [count, setCount] = useState("");
  const [first, setFirst] = useState(planned > today ? planned : today);
  const left = sub.left_cents ?? 0;
  const money = (c: number) => formatMoney(c, sub.currency);
  let rest: number[] | null = null;
  let problem: string | null = null;
  if (count) {
    try { rest = replanInstallments(left, [], Number(count)).rest; } catch (e) { problem = (e as Error).message; }
    if (!first || first < today) { rest = null; problem = "A data da próxima prestação não pode ser no passado."; }
  }
  const day = first ? date(`${first}T12:00:00.000Z`) : "";
  const save = useMutation({
    mutationFn: () => changeMmpaySubscriptionPlan({ data: { id: sub.id, installments: Number(count), firstDate: first, expected: { chargesCount: sub.charges_count, leftCents: left } } }),
    onSuccess: () => { toast.success("Plano alterado."); setCount(""); onDone(); },
    onError: (e: Error) => { toast.error(e.message); onDone(); },
  });
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <h3 className="font-semibold">Alterar plano</h3>
      <p className="text-xs text-muted-foreground">Já pagou {money(sub.paid_cents)} de {money(sub.total_cents ?? 0)}. Escolhe em quantas prestações paga os {money(left)} que faltam. Alterar não cobra nada.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1"><span className="text-xs text-muted-foreground">Dividir o que falta em</span><input className={FIELD} inputMode="numeric" placeholder={`1 a ${MAX_REPLAN_INSTALLMENTS} prestações`} value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
        <label className="space-y-1"><span className="text-xs text-muted-foreground">Data da próxima prestação</span><input className={FIELD} type="date" min={today} value={first} onChange={(e) => setFirst(e.target.value)} /></label>
      </div>
      {problem ? <p className="text-xs text-destructive">{problem}</p> : rest ? <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px]">
        <span className="font-medium">{installmentsLabel(rest, money)}</span>, {intervalLabel(sub.billing_interval as BillingInterval, sub.billing_interval_count)}, a começar {first === today ? "hoje" : `a ${day}`}.
        {first === today && !sub.manual ? " Para receber já a primeira, cria o link do cartão ou usa \"Cobrar agora\"." : ""}
      </p> : null}
      <Button variant="outline" disabled={!rest || save.isPending} onClick={() => {
        if (rest && window.confirm(`Alterar o plano de ${sub.customer_name ?? sub.customer_email} para ${installmentsLabel(rest, money)}, a começar ${first === today ? "hoje" : `a ${day}`}? Confirma que o cliente concordou.`)) save.mutate();
      }}><Repeat className="mr-1.5 h-4 w-4" />{save.isPending ? "A guardar…" : "Alterar plano"}</Button>
    </div>
  );
}

/** `canManage` (só o super admin, em Recorrentes) mostra "marcar como paga" e "apagar". `heading` mostra o título "Assinaturas". */
export function MmpaySubscriptions({ canManage = false, heading = true, readOnly = false }: { canManage?: boolean; heading?: boolean; readOnly?: boolean } = {}) {
  const qc = useQueryClient();
  const subs = useQuery({ queryKey: ["mmpay-subs"], queryFn: () => listMmpaySubscriptions() });
  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [needle, setNeedle] = useState("");
  const [product, setProduct] = useState("");
  const all = subs.data ?? [];
  const products = [...new Set(all.map(s => s.product_title))].sort((a, b) => a.localeCompare(b, "pt"));
  const n = needle.trim().toLocaleLowerCase();
  const rows = all.filter(s => (stateFilter === "all" || s.status === stateFilter) && (!product || s.product_title === product) && (!n || `${s.customer_name ?? ""} ${s.customer_email}`.toLocaleLowerCase().includes(n)));
  const countOf = (k: StateFilter) => (k === "all" ? all.length : all.filter(s => s.status === k).length);
  const open = subs.data?.find((s) => s.id === openId) ?? null;
  const charges = useQuery({
    queryKey: ["mmpay-sub-charges", openId],
    queryFn: () => listMmpaySubscriptionCharges({ data: { id: openId! } }),
    enabled: Boolean(openId),
  });
  const [customAmount, setCustomAmount] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  // De quem é cada assinatura: é para estas pessoas que vai a comissão de cada prestação paga.
  const people = useQuery({ queryKey: ["commercial-recurring-people"], queryFn: () => recurringPeople(), enabled: canManage || readOnly, staleTime: 60_000 });
  // Quem vendeu cada recorrente vê-se por toda a equipa (Victor, 16/12/2026); só o acesso total muda o responsável e marca prestações.
  const showPeople = canManage || readOnly;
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
    for (const k of ["commercial-sales-list", "commercial-monthly-goal", "commercial-revenue-range", "commercial-students", "commercial-finance", "commercial-my-sales", "commercial-recurring-people", "commercial-goals-records", "commercial-recurring-cashflow"]) void qc.invalidateQueries({ queryKey: [k] });
  };
  // Prestação paga fora do MMpay (transferência, dinheiro): fica registada como paga, sem cobrar o cartão.
  const markPaid = useMutation({
    // `id` vem do botão da lista; sem ele, é a assinatura aberta, com o valor escrito na ficha.
    mutationFn: (id?: string) => {
      const v = id ? "" : paidAmount.trim().replace(",", ".");
      const cents = v ? Math.round(Number(v) * 100) : null;
      if (cents != null && (!Number.isFinite(cents) || cents < 100)) throw new Error("Valor inválido.");
      return markMmpaySubscriptionChargePaid({ data: { id: id ?? openId!, amountCents: cents } });
    },
    onSuccess: (r) => { toast.success(r.status === "completed" ? `Prestação ${r.cycle} paga. Plano concluído.` : `Prestação ${r.cycle} marcada como paga.`); setPaidAmount(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const ordinal = (k: number) => `${k}.ª`;
  // Quem vendeu a assinatura aberta: fica com a venda no Comercial e com a comissão das prestações.
  const [sellerPick, setSellerPick] = useState<string | null>(null);
  const openWho = openId ? people.data?.owners[openId] : undefined;
  const pickedSeller = sellerPick ?? openWho?.closerId ?? "";
  const saveSeller = useMutation({
    mutationFn: () => setSubscriptionSeller({ data: { subscriptionId: openId!, sellerId: pickedSeller || null } }),
    onSuccess: () => { toast.success("Responsável guardado."); setSellerPick(null); refresh(); },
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
    <section aria-label="Assinaturas" className="space-y-4">
      {heading && <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Assinaturas</h2>
        <span className="text-sm text-muted-foreground">{all.length}</span>
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Estado" className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1">
          {STATE_FILTERS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={stateFilter === k} onClick={() => setStateFilter(k)} className={filterChip(stateFilter === k)}>{l}<span className="ml-1.5 tabular-nums opacity-70">{countOf(k)}</span></button>)}
        </div>
        <label className="relative min-w-[220px] flex-1 sm:max-w-[290px]"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder="Procurar pelo nome do cliente" className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none focus:border-primary" /></label>
        <select aria-label="Produto" value={product} onChange={(e) => setProduct(e.target.value)} className="h-10 max-w-[240px] rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary">
          <option value="">Todos os produtos</option>{products.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      {subs.isLoading ? (
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
      ) : !all.length ? (
        <div className="rounded-2xl border border-border bg-card py-12 text-center text-sm text-muted-foreground">
          <Repeat className="mx-auto mb-3 h-6 w-6" />
          Ainda não há assinaturas. Aparecem aqui depois do primeiro pagamento.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className={cn("w-full text-sm", canManage ? "min-w-[1240px]" : showPeople ? "min-w-[1120px]" : "min-w-[980px]")}>
            <thead className="bg-muted/40">
              <tr>
                {["Cliente", "Produto", "Plano", "Pagas"].map((h) => <th key={h} className={TH}>{h}</th>)}
                <th className={cn(TH, "text-right")}>Recebido</th><th className={cn(TH, "text-right")}>Falta</th>
                <th className={TH}>Próxima cobrança</th><th className={TH}>Estado</th>
                {showPeople && <th className={TH}>Quem vendeu</th>}{canManage && <th className={TH}><span className="sr-only">Marcar prestação paga</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const live = s.status === "active" || s.status === "past_due";
                const late = Boolean(s.next_charge_at) && live && (s.status === "past_due" || daysUntil(s.next_charge_at!) < 0);
                return (
                <tr key={s.id} onClick={() => setOpenId(s.id)} className="cursor-pointer border-t border-border hover:bg-muted/40">
                  <td className="max-w-[260px] px-4 py-3.5"><p className="truncate font-semibold">{s.customer_name ?? "—"}</p><p className="truncate text-xs text-muted-foreground">{s.customer_email}</p></td>
                  <td className="max-w-[190px] truncate px-4 py-3.5 text-muted-foreground">{s.product_title}{s.manual ? <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">à mão</span> : null}</td>
                  <td className="px-4 py-3.5">
                    <p className="font-bold tabular-nums">{formatMoney(s.total_cents ?? s.amount_cents, s.currency)}</p>
                    <p className="whitespace-nowrap text-xs text-muted-foreground">{!s.total_cycles ? "" : s.uneven ? `${s.total_cycles}x${s.left_cents ? `, próxima ${formatMoney(s.uneven_next_cents ?? s.amount_cents, s.currency)}` : ""} · ` : `${s.total_cycles}x de ${formatMoney(s.amount_cents, s.currency)} · `}{intervalLabel(s.billing_interval as BillingInterval, s.billing_interval_count)}{s.total_cycles ? "" : " · sem fim"}</p>
                  </td>
                  <td className="px-4 py-3.5 tabular-nums">{s.charges_count}{s.total_cycles ? ` / ${s.total_cycles}` : ""}</td>
                  <td className="px-4 py-3.5 text-right tabular-nums">{formatMoney(s.paid_cents, s.currency)}</td>
                  <td className="px-4 py-3.5 text-right font-bold tabular-nums">{s.left_cents == null ? "—" : formatMoney(s.left_cents, s.currency)}</td>
                  <td className="px-4 py-3.5">{s.next_charge_at && live ? <><p className="tabular-nums">{date(s.next_charge_at)}</p><p className={cn("text-xs", late ? "font-semibold text-destructive" : "text-muted-foreground")}>{s.status === "past_due" ? `venceu ${dueInLabel(s.next_charge_at)}` : dueInLabel(s.next_charge_at)}</p></> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-4 py-3.5"><span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", STATUS[s.status]?.cls)}>{STATUS[s.status]?.label ?? s.status}</span></td>
                  {showPeople && (() => {
                    const who = people.data?.owners[s.id];
                    const canMark = live && (!s.total_cycles || s.charges_count < s.total_cycles);
                    const nextN = s.charges_count + 1;
                    return <>
                      <td className="max-w-[210px] px-4 py-3.5">{!people.data ? <span className="text-muted-foreground">…</span> : !who?.commercial ? <span className="text-xs text-muted-foreground">Sem responsável</span> : <>
                        {who.closer ? <span className="flex min-w-0 items-center gap-2"><StaffAvatar id={who.closerId ?? undefined} name={who.closer} size={22} /><span className="truncate">{who.closer}</span></span> : <span className="text-muted-foreground">Sem responsável</span>}
                        {who.recovery ? <span className="mt-0.5 block pl-[30px] text-xs text-muted-foreground">Recuperação</span> : who.sdr ? <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"><StaffAvatar id={who.sdrId ?? undefined} name={who.sdr} size={16} /><span className="truncate">SDR {who.sdr}</span></span> : null}</>}</td>
                      {canManage && <td className="px-4 py-3.5 text-right">{canMark ? <Button size="sm" variant="outline" className="h-8 whitespace-nowrap text-xs" disabled={markPaid.isPending} onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`${s.customer_name ?? s.customer_email} pagou a ${ordinal(nextN)} prestação (${formatMoney(s.total_cycles && nextN === s.total_cycles && s.left_cents ? s.left_cents : s.amount_cents, s.currency)})?${s.manual ? "" : " Fica marcada como paga e o cartão não é cobrado por ela."}`)) markPaid.mutate(s.id);
                      }}>Pagou a {ordinal(nextN)}</Button> : null}</td>}
                    </>;
                  })()}
                </tr>
              ); })}
            </tbody>
          </table>
          {!rows.length && <p className="py-12 text-center text-sm text-muted-foreground">Nenhuma assinatura com estes filtros.</p>}
        </div>
      )}
      {canManage && all.length > 0 && <p className="max-w-4xl text-xs leading-relaxed text-muted-foreground">"Pagou a 2.ª" marca a prestação seguinte como paga e atualiza tudo: o recebido, o que falta e a comissão do closer e do SDR dessa venda, no mês em que a marcares. As cobradas pelo MMpay no cartão atualizam sozinhas. Carrega numa assinatura para ver as cobranças, corrigir o valor, cancelar ou apagar.</p>}

      <Dialog open={Boolean(open)} onOpenChange={(o) => { if (!o) { setOpenId(null); setSellerPick(null); } }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto overscroll-contain">
          <DialogHeader><DialogTitle>{open?.product_title}</DialogTitle></DialogHeader>
          {open ? (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-2 gap-3 text-muted-foreground">
                <p>Cliente: <span className="text-foreground">{[open.customer_name ?? "—", open.customer_email].filter(Boolean).join(" · ")}{open.customer_phone ? ` · ${open.customer_phone}` : ""}</span></p>
                <p>Início: <span className="text-foreground">{date(open.started_at)}</span></p>
                {canManage && openWho ? <div className="col-span-2 space-y-1.5 rounded-lg bg-muted/60 px-3 py-2.5">
                  <p className="text-xs font-semibold text-foreground">Responsável pela venda</p>
                  {openWho.editable ? <div className="flex flex-wrap gap-2">
                    <select aria-label="Responsável pela venda" value={pickedSeller} onChange={(e) => setSellerPick(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm text-foreground"><option value="">Sem responsável</option>{(people.data?.staff ?? []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                    <Button size="sm" disabled={saveSeller.isPending || (pickedSeller === (openWho.closerId ?? "") && openWho.commercial)} onClick={() => saveSeller.mutate()}>{saveSeller.isPending ? "A guardar…" : "Guardar"}</Button>
                  </div> : <p className="text-xs">{openWho.byLead ? `${openWho.closer ?? "Sem responsável"}: a venda foi fechada num lead do Kanban, por isso o responsável é quem fechou o lead.` : "Assinatura adicionada à mão, sem pagamento MMpay a que ligar um responsável."}</p>}
                  <p className="text-xs">Com responsável, a venda conta no Comercial em nome dessa pessoa e as prestações dão-lhe comissão.</p>
                </div> : null}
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
              {!readOnly && !open.manual && ["active", "past_due"].includes(open.status) && (!open.total_cycles || open.charges_count < open.total_cycles) ? (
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
              {!readOnly && !open.manual && ["active", "past_due"].includes(open.status) && (!open.total_cycles || open.charges_count < open.total_cycles) ? <CardLinkBox key={open.id} id={open.id} phone={open.customer_phone} /> : null}
              {!readOnly && ["active", "past_due"].includes(open.status) && open.total_cycles && open.left_cents ? <ChangePlanBox key={`plano-${open.id}`} sub={open} onDone={refresh} /> : null}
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
                      if (window.confirm(`Marcar a prestação ${open.charges_count + 1} de ${open.customer_name ?? open.customer_email} como já paga?${open.manual ? "" : " O cartão não será cobrado por esta prestação."}`)) markPaid.mutate(undefined);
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
              {!readOnly && ["pending", "active", "past_due"].includes(open.status) ? (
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
