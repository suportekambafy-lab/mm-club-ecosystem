import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/** Corre uma alteração, atualiza o Financeiro e diz o que aconteceu. Devolve se correu bem. */
export function useFinanceAction() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, done: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível guardar.");
      return false;
    } finally {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["commercial-finance"] }),
        qc.invalidateQueries({ queryKey: ["commercial-commissions"] }),
      ]);
      setBusy(false);
    }
  }
  return { busy, run };
}
