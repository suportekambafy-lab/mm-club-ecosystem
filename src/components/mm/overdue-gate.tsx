import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { MMLogo } from "@/components/mm/logo";
import { formatMoney } from "@/lib/billing/types";
import type { OverdueBlock } from "@/lib/billing/mmpay-overdue.server";
import { alsoOverdueText } from "@/lib/mmpay/card-link";
import { startMyOverduePayment } from "@/lib/mmpay.functions";

/** Ecrã que substitui toda a área dos alunos enquanto houver uma prestação em atraso há 7 ou mais dias. */
export function OverdueGate({ overdue: o, onSignOut }: { overdue: OverdueBlock; onSignOut: () => void }) {
  const amount = formatMoney(o.amountCents, o.currency);
  const start = useMutation({
    mutationFn: () => startMyOverduePayment({ data: { amountCents: o.amountCents } }),
    onSuccess: (r) => { window.location.href = r.checkoutUrl; },
  });
  const busy = start.isPending || start.isSuccess;
  const due = new Date(o.dueSince).toLocaleDateString("pt-PT", { day: "numeric", month: "long", timeZone: "Europe/Lisbon" });
  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-md">
        <div className="mb-5 flex justify-center"><MMLogo size={36} /></div>
        <div className="rounded-3xl bg-surface-1 p-6 ring-1 ring-border sm:p-8">
          <h1 className="font-display text-2xl leading-tight tracking-tight">{o.firstName ? `${o.firstName}, o` : "O"} teu acesso está suspenso</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Não conseguimos cobrar a prestação de {due} no teu cartão. Paga-a com um cartão que funcione e voltas a entrar logo a seguir. O teu progresso está guardado.</p>
          <div className="mt-5 rounded-2xl bg-background px-4 py-4 ring-1 ring-border">
            <p className="text-sm text-muted-foreground">{o.product}, prestação {o.cycle}{o.totalCycles ? ` de ${o.totalCycles}` : ""}</p>
            <p className="mt-2 font-display text-4xl leading-none tracking-tight">{amount}</p>
            {o.alsoOverdue.length ? <p className="mt-3 text-sm">{alsoOverdueText(o.alsoOverdue, (c) => formatMoney(c, o.currency))}</p> : null}
          </div>
          {start.isError ? <p role="alert" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{(start.error as Error).message}</p> : null}
          <button type="button" disabled={busy} onClick={() => start.mutate()} className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            <Lock className="h-4 w-4" />{busy ? "A abrir a Viva…" : "Atualizar cartão e pagar"}
          </button>
          <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">Escreves os dados do cartão na página segura da Viva.com.{o.totalCycles && o.cycle >= o.totalCycles ? " Esta é a última prestação." : " Ao continuar, autorizas a cobrança das próximas prestações neste cartão."}</p>
        </div>
        <div className="mt-5 flex justify-center gap-6 text-sm">
          <a href="/suporte" className="py-2 text-foreground underline underline-offset-4">Falar com o suporte</a>
          <button type="button" onClick={onSignOut} className="py-2 text-muted-foreground underline underline-offset-4">Sair</button>
        </div>
      </div>
    </main>
  );
}
