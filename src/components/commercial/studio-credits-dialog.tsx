import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Coins, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { superAdminAddCredits, superAdminCreditHistory } from "@/lib/super-admin-credits.functions";

type Props = {
  member: { id: string; display_name: string | null; email: string | null };
  onClose: () => void;
  onSaved: () => void;
};

const QUICK = [80, 250, 330, 1000];

/** Explica o motivo do ledger em português simples. */
function label(reason: string): string {
  if (reason.startsWith("admin_manual: "))
    return reason.slice(14).replace(/\s*\[[0-9a-f]{8}\]$/, "") + " (manual)";
  if (reason === "welcome_studio") return "Boas-vindas";
  if (reason === "welcome_bonus") return "Bónus de assinatura";
  if (/refund|reembolso/i.test(reason)) return "Devolução";
  if (/viva|purchase|compra|pack/i.test(reason)) return "Compra de créditos";
  return reason;
}

export function StudioCreditsDialog({ member, onClose, onSaved }: Props) {
  const qc = useQueryClient();
  const historyFn = useServerFn(superAdminCreditHistory);
  const addFn = useServerFn(superAdminAddCredits);
  const info = useQuery({
    queryKey: ["super-admin-credit-history", member.id],
    queryFn: () => historyFn({ data: { userId: member.id } }),
  });
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1)
      return toast.error("Indica um número de créditos (inteiro, maior que 0).");
    if (reason.trim().length < 3) return toast.error("Indica o motivo (mínimo 3 caracteres).");
    setBusy(true);
    try {
      const r = await addFn({ data: { userId: member.id, amount: n, reason: reason.trim() } });
      toast.success(
        `Adicionados ${n.toLocaleString("pt-PT")} créditos. Saldo agora: ${r.balance.toLocaleString("pt-PT")}.`,
      );
      setAmount("");
      setReason("");
      await qc.invalidateQueries({ queryKey: ["super-admin-credit-history", member.id] });
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível adicionar os créditos.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="admin-shell commercial-shell max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg border-admin-border bg-admin-bg text-foreground">
        <DialogTitle className="pr-6 text-xl font-semibold">Créditos do MM Studio</DialogTitle>
        <DialogDescription className="mt-2 break-words text-sm text-admin-muted">
          {member.display_name || "Membro MM"} · {member.email || "—"}
        </DialogDescription>

        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          {[
            ["Saldo", info.data?.balance],
            ["Recebidos", info.data?.granted],
            ["Gastos", info.data?.spent],
          ].map(([t, v]) => (
            <div
              key={t as string}
              className="rounded-md border border-admin-border bg-admin-panel p-3"
            >
              <p className="text-xs text-admin-muted">{t}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums">
                {info.isLoading ? "…" : Number(v ?? 0).toLocaleString("pt-PT")}
              </p>
            </div>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm">
            Créditos a adicionar
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-2 h-10 w-full rounded-md border border-admin-border bg-admin-panel px-3"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {QUICK.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setAmount(String(q))}
                className="rounded-md border border-admin-border px-2.5 py-1 text-xs hover:bg-admin-panel"
              >
                +{q}
              </button>
            ))}
          </div>
          <p className="text-xs text-admin-muted">
            Referência: 1 vídeo de 8 s = 250 créditos; 1 pedido de imagens = 80.
          </p>
          <label className="block text-sm">
            Motivo
            <input
              required
              minLength={3}
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex.: oferta, compensação de erro"
              className="mt-2 h-10 w-full rounded-md border border-admin-border bg-admin-panel px-3"
            />
          </label>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? <Loader2 className="animate-spin" /> : <Plus />}Adicionar créditos
          </Button>
        </form>

        <div className="mt-6">
          <p className="text-sm font-medium">Últimos movimentos</p>
          {info.isLoading ? (
            <p className="mt-2 text-xs text-admin-muted">A carregar…</p>
          ) : info.isError ? (
            <p className="mt-2 text-xs text-destructive">Não foi possível ler os movimentos.</p>
          ) : !info.data?.history.length ? (
            <p className="mt-2 text-xs text-admin-muted">Ainda sem movimentos.</p>
          ) : (
            <ul className="mt-2 divide-y divide-admin-border rounded-md border border-admin-border text-xs">
              {info.data.history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 p-2.5">
                  <span className="min-w-0 truncate">
                    <span className="text-admin-muted">
                      {new Date(h.created_at).toLocaleDateString("pt-PT")}
                    </span>{" "}
                    · {label(h.reason)}
                  </span>
                  <span
                    className={`shrink-0 tabular-nums font-medium ${h.delta >= 0 ? "text-primary" : "text-admin-muted"}`}
                  >
                    <Coins className="mr-1 inline h-3 w-3" />
                    {h.delta > 0 ? "+" : ""}
                    {h.delta.toLocaleString("pt-PT")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
