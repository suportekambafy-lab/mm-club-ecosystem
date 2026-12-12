import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { resendSaleAccess } from "@/lib/commercial/sale-access.functions";
import { resendAccessEmail } from "@/lib/commercial/members.functions";
import { cn } from "@/lib/utils";

type Props = {
  /** Uma venda (Vendas) ou uma conta (Utilizadores, com userId). */
  sale: { kind: "mmpay" | "lead" | "charge"; id: string; buyer?: string | null; email?: string | null } | { userId: string; buyer?: string | null; email?: string | null };
  /** "icon" = botão pequeno na linha da lista; "full" = botão largo (janela de detalhe). */
  variant?: "icon" | "full";
  /** Mostra sempre o texto "Reenviar acesso" no botão pequeno (não só em ecrãs largos). */
  showLabel?: boolean;
  className?: string;
};

/**
 * "Reenviar acesso": envia ao aluno o email de boas-vindas da compra com uma palavra-passe nova.
 * Pede confirmação, porque a palavra-passe antiga deixa de funcionar. A palavra-passe nunca aparece aqui.
 */
export function ResendAccessButton({ sale, variant = "icon", showLabel = false, className }: Props) {
  const resendSale = useServerFn(resendSaleAccess);
  const resendUser = useServerFn(resendAccessEmail);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sale.email) return null;
  const who = sale.buyer || sale.email;

  async function send() {
    setBusy(true);
    try {
      const r = "userId" in sale ? await resendUser({ data: { userId: sale.userId } }) : await resendSale({ data: { kind: sale.kind, id: sale.id } });
      toast.success(`Acesso reenviado para ${r.email}.`);
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível reenviar o acesso.");
    } finally { setBusy(false); }
  }

  return <>
    {variant === "icon"
      ? <Button type="button" size="sm" variant="outline" title="Reenviar acesso" aria-label={`Reenviar acesso a ${who}`}
          className={cn("h-8 gap-1.5 whitespace-nowrap px-2.5 text-xs", className)}
          onClick={e => { e.stopPropagation(); setOpen(true); }}>
          <KeyRound className="h-3.5 w-3.5" /><span className={showLabel ? "" : "hidden xl:inline"}>Reenviar acesso</span>
        </Button>
      : <Button type="button" variant="outline" className={cn("w-full gap-2", className)} onClick={() => setOpen(true)}>
          <KeyRound className="h-4 w-4" />Reenviar acesso
        </Button>}
    <AlertDialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
      <AlertDialogContent onClick={e => e.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Reenviar acesso a {who}?</AlertDialogTitle>
          <AlertDialogDescription>
            Isto vai mudar a palavra-passe do aluno. Enviamos para <b className="text-foreground">{sale.email}</b> o email de boas-vindas
            com o email de entrada e uma palavra-passe nova. A palavra-passe antiga deixa de funcionar.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void send(); }}>{busy ? "A enviar…" : "Mudar e enviar"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
