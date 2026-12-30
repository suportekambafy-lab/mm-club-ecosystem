import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { removeDepositAccess } from "@/lib/commercial/sale-access.functions";
import { MIN_ACCESS_SALE_CENTS } from "@/lib/mmpay/deposit-rules";
import { cn } from "@/lib/utils";

type Props = {
  sale: { kind: "mmpay" | "lead" | "charge"; id: string; cents: number; plan: unknown; buyer?: string | null; email?: string | null };
  className?: string;
};

/** "Tirar acesso": só aparece em sinais (pagamentos únicos MMpay abaixo de 197 €), que não dão direito ao MM Club. */
export function RemoveDepositAccessButton({ sale, className }: Props) {
  const remove = useServerFn(removeDepositAccess);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (sale.kind !== "mmpay" || sale.plan || sale.cents >= MIN_ACCESS_SALE_CENTS) return null;
  const who = sale.buyer || sale.email || "este cliente";

  async function run() {
    setBusy(true);
    try {
      const r = await remove({ data: { id: sale.id } });
      if (r.stillHasAccess) toast.info(`${who} continua com acesso, por outra compra ou dado à mão.${r.removed ? " O acesso deste sinal foi retirado." : ""}`);
      else toast.success(r.removed ? `Acesso retirado a ${who}.` : `${who} já não tinha acesso.`);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["commercial-members"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível tirar o acesso.");
    } finally { setBusy(false); }
  }

  return <>
    <Button type="button" size="sm" variant="outline" aria-label={`Tirar acesso a ${who}`}
      className={cn("h-8 gap-1.5 whitespace-nowrap px-2.5 text-xs text-destructive", className)}
      onClick={e => { e.stopPropagation(); setOpen(true); }}>
      <UserX className="h-3.5 w-3.5" />Tirar acesso
    </Button>
    <AlertDialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
      <AlertDialogContent onClick={e => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Tirar o acesso a {who}?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta venda é um sinal (abaixo de 197 €). Sai o acesso ao MM Club que veio deste pagamento. A venda e a conta ficam
            como estão, e não é enviado nenhum email.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void run(); }}>{busy ? "A tirar…" : "Tirar acesso"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
