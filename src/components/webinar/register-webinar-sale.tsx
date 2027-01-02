import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { registerWebinarSale } from "@/lib/commercial/webinar.functions";
import { installmentPlan, parseEuros } from "@/lib/commercial/register-sale-rules";
import { lisbonDay } from "@/lib/commercial/period-range";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";

const FIELD = "mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground";
const LABEL = "block text-xs text-muted-foreground";
const empty = () => ({ name: "", email: "", phone: "", product: "Adesão ao MMCLUB", amount: "", cycles: "1", date: lisbonDay(new Date()) });

/** Webinar › Vendas: regista uma venda paga por transferência, que conta só no Webinar (Victor, 02/01/2027). */
export function RegisterWebinarSaleButton() {
  const qc = useQueryClient();
  const registerFn = useServerFn(registerWebinarSale);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(empty);
  const set = (k: keyof ReturnType<typeof empty>) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));
  const amountCents = parseEuros(f.amount);
  const cycles = Number(f.cycles);
  const plan = amountCents ? installmentPlan(amountCents, cycles) : null;
  const missing = f.name.trim().length < 3 ? "Escreve o nome do cliente." : !/^\S+@\S+\.\S+$/.test(f.email.trim()) ? "Escreve o email do cliente." : f.product.trim().length < 2 ? "Escreve o produto." : !amountCents ? "Escreve o valor total da venda." : !f.date ? "Escolhe a data da venda." : null;

  async function save() {
    if (missing || !amountCents || busy) return;
    setBusy(true);
    try {
      await registerFn({ data: { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() || null, product: f.product.trim(), amountCents, saleDate: f.date, cycles } });
      toast.success(cycles > 1 ? "Venda registada no Webinar. As prestações seguintes ficam em MMpay." : "Venda registada no Webinar.");
      const refresh = () => { for (const k of ["webinar-sales", "webinar-month-totals", "mmpay-subs"]) void qc.invalidateQueries({ queryKey: [k] }); };
      refresh();
      setTimeout(refresh, 21_000); // o servidor guarda as vendas do /webinar 20 s
      setF(empty()); setOpen(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registar a venda."); }
    finally { setBusy(false); }
  }

  return <>
    <Button type="button" variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Registar venda</Button>
    <Dialog open={open} onOpenChange={o => { if (!busy) setOpen(o); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>Registar venda por transferência</DialogTitle><DialogDescription>Conta só no Webinar, não no Comercial. Não envia emails nem dá acesso ao clube.</DialogDescription></DialogHeader>
        <form id="webinar-sale" className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void save(); }}>
          <label className={LABEL}>Nome do cliente<input className={FIELD} value={f.name} onChange={set("name")} maxLength={120} autoComplete="off" /></label>
          <label className={LABEL}>Email<input className={FIELD} type="email" value={f.email} onChange={set("email")} maxLength={200} autoComplete="off" /></label>
          <label className={LABEL}>Telefone com indicativo<input className={FIELD} type="tel" placeholder="+351 …" value={f.phone} onChange={set("phone")} maxLength={30} autoComplete="off" /></label>
          <label className={LABEL}>Produto<input className={FIELD} value={f.product} onChange={set("product")} maxLength={120} autoComplete="off" /></label>
          <label className={LABEL}>Valor total da venda (€)<input className={FIELD} inputMode="decimal" placeholder="ex.: 297" value={f.amount} onChange={set("amount")} /></label>
          <label className={LABEL}>Como paga<select className={FIELD} value={f.cycles} onChange={set("cycles")}><option value="1">Pagou tudo</option>{[2, 3, 4, 5, 6, 10, 12].map(n => <option key={n} value={n}>{n} vezes, pagou a primeira</option>)}</select></label>
          <label className={`${LABEL} sm:col-span-2`}>Data do pagamento<input className={FIELD} type="date" value={f.date} max={lisbonDay(new Date())} onChange={set("date")} /></label>
        </form>
        <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px]">{missing ?? (plan && (cycles > 1 ? `${formatSaleAmount(plan.totalCents)} em ${cycles} vezes: ${formatSaleAmount(plan.perCents)} já pagos, faltam ${formatSaleAmount(plan.totalCents - plan.perCents)} nos meses seguintes.` : `${formatSaleAmount(plan.totalCents)} já pagos.`))}</p>
        <DialogFooter><Button type="submit" form="webinar-sale" disabled={busy || Boolean(missing)}>{busy ? "A registar…" : "Registar venda"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
