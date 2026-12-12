import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { changeStudentEmail } from "@/lib/commercial/student-email.functions";
import { cn } from "@/lib/utils";

type Target =
  | { userId: string; buyer?: string | null; email?: string | null }
  | { kind: "mmpay" | "lead" | "charge"; id: string; buyer?: string | null; email?: string | null };

/**
 * Lápis "Alterar email" (Vendas e Utilizadores). Confirma o email novo e avisa que o aluno passa a entrar
 * com ele. Não envia nada ao aluno; para lhe mandar os dados, usa "Reenviar acesso" depois.
 */
export function ChangeEmailButton({ target, onChanged, className }: { target: Target; onChanged?: () => void; className?: string }) {
  const change = useServerFn(changeStudentEmail);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const who = target.buyer || target.email || "este aluno";
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().toLowerCase() !== (target.email ?? "").toLowerCase();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const payload = "userId" in target ? { userId: target.userId, newEmail: email } : { sale: { kind: target.kind, id: target.id }, newEmail: email };
      const r = await change({ data: payload });
      toast.success(`Email alterado para ${r.newEmail}.${r.hasAccount ? "" : " Este cliente não tinha conta: mudou só nas vendas."}${r.partial ? " Alguns registos não mudaram; avisa a equipa técnica." : ""} Para lhe enviar os dados, usa Reenviar acesso.`, { duration: 8000 });
      setOpen(false); setEmail("");
      await qc.invalidateQueries();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar o email.");
    } finally { setBusy(false); }
  }

  return <>
    <Button type="button" size="sm" variant="outline" title="Alterar email" aria-label={`Alterar email de ${who}`}
      className={cn("h-8 w-8 p-0", className)} onClick={e => { e.stopPropagation(); setEmail(""); setOpen(true); }}>
      <Pencil className="h-3.5 w-3.5" />
    </Button>
    <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
      <DialogContent className="max-w-md" onClick={e => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Alterar email de {who}</DialogTitle>
          <DialogDescription>O aluno passa a entrar com o novo email. A palavra-passe fica igual e não lhe enviamos nada.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4 text-sm">
          <div><p className="text-xs text-muted-foreground">Email atual</p><p className="mt-1 break-all font-medium">{target.email || "—"}</p></div>
          <label className="block"><span className="text-xs text-muted-foreground">Email novo</span>
            <input type="email" required autoFocus value={email} onChange={e => setEmail(e.target.value)} placeholder="novo@email.com"
              className="mt-1 h-10 w-full rounded-md border border-border bg-background px-3" /></label>
          <p className="text-xs text-muted-foreground">Também muda nas vendas e no lead com o email antigo. Não funciona em contas da equipa nem com um email que já seja de outra conta.</p>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={busy || !valid}>{busy ? "A alterar…" : "Alterar email"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
