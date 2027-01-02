import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { MMLogo } from "@/components/mm/logo";
import { formatMoney } from "@/lib/billing/types";
import { installmentsLabel } from "@/lib/mmpay/subscription-rules";
import { alsoOverdueText } from "@/lib/mmpay/card-link";
import { getMmpayCardLink, startMmpayCardUpdate } from "@/lib/mmpay.functions";

export const Route = createFileRoute("/cartao/$token")({
  head: () => ({
    meta: [
      { title: "Trocar cartão — MM Club" },
      { name: "description", content: "Troca o cartão da tua assinatura MM Club em segurança." },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: CardPage,
});

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { day: "numeric", month: "long", timeZone: "Europe/Lisbon" });

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-4 flex justify-center"><MMLogo size={36} /></div>
        <div className="rounded-3xl bg-surface-1 p-6 ring-1 ring-border sm:p-8">{children}</div>
      </div>
    </main>
  );
}

function Notice({ icon, title, children }: { icon?: ReactNode; title: string; children: ReactNode }) {
  return <Shell><div className="text-center">{icon}<h1 className="mt-4 font-display text-2xl tracking-tight text-foreground">{title}</h1><p className="mt-3 text-sm text-muted-foreground">{children}</p></div></Shell>;
}

function CardPage() {
  const { token } = Route.useParams();
  if (token === "concluido") return <Notice icon={<CheckCircle2 className="mx-auto h-12 w-12 text-primary" />} title="Cartão atualizado">As próximas prestações da tua assinatura passam a ser cobradas no cartão novo. <a href="/dashboard" className="mt-5 block font-semibold text-primary underline underline-offset-4">Entrar no MM Club</a></Notice>;
  if (token === "por-confirmar") return <Notice icon={<Clock className="mx-auto h-12 w-12 text-muted-foreground" />} title="Ainda não está confirmado">A Viva ainda não confirmou o cartão novo, por isso o anterior continua ativo. Se desististe a meio, abre outra vez o link que recebeste. Se já concluíste, espera uns minutos antes de tentares de novo.</Notice>;
  return <CardForm token={token} />;
}

function CardForm({ token }: { token: string }) {
  const link = useQuery({ queryKey: ["mmpay-card-link", token], queryFn: () => getMmpayCardLink({ data: { token } }), retry: 1 });
  const d = link.data?.found ? link.data : null;
  const start = useMutation({
    mutationFn: () => startMmpayCardUpdate({ data: { token, mode: d!.mode, amountCents: d!.amountCents } }),
    onSuccess: (r) => { window.location.href = r.checkoutUrl; },
  });
  if (link.isLoading) return <Shell><div className="h-64 animate-pulse rounded-2xl bg-muted" /></Shell>;
  if (link.isError) return <Notice title="Não foi possível abrir">Verifica a tua ligação e atualiza a página.</Notice>;
  if (!d) return <Notice title="Link indisponível">Este link já não é válido ou a assinatura já não tem prestações por pagar. Fala com a equipa MM Club para receberes um novo.</Notice>;
  const amount = formatMoney(d.amountCents, d.currency);
  const later = d.later.length ? ` Depois ${d.later.length === 1 ? "falta" : "faltam"} ${installmentsLabel(d.later, (c) => formatMoney(c, d.currency))}, neste cartão.` : "";
  const busy = start.isPending || start.isSuccess;
  return (
    <Shell>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Assinatura MM Club</p>
      <h1 className="mt-2 font-display text-2xl leading-tight tracking-tight text-foreground">{d.firstName ? `${d.firstName}, troca` : "Troca"} o teu cartão</h1>
      <p className="mt-2 text-sm text-muted-foreground">{d.product}</p>
      <div className="mt-5 rounded-2xl bg-background px-4 py-4 ring-1 ring-border">
        <p className="text-xs text-muted-foreground">Pagas hoje</p>
        <p className="mt-1 font-display text-4xl leading-none tracking-tight text-foreground">{d.mode === "pay" ? amount : formatMoney(0, d.currency)}</p>
        <p className="mt-3 text-sm text-foreground">
          {d.mode === "pay"
            ? `É a prestação ${d.cycle}${d.totalCycles ? ` de ${d.totalCycles}` : ""}, que está por pagar.${d.totalCycles ? later : " As seguintes são cobradas neste cartão."}`
            : `O cartão novo é só verificado.${d.nextChargeAt ? ` A próxima prestação, de ${amount}, é cobrada nele a ${day(d.nextChargeAt)}.${later}` : ""}`}
        </p>
        {d.alsoOverdue.length ? <p className="mt-2 text-sm text-foreground">{alsoOverdueText(d.alsoOverdue, (c) => formatMoney(c, d.currency))}</p> : null}
      </div>
      {start.isError ? <p role="alert" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{(start.error as Error).message}</p> : null}
      <button type="button" disabled={busy} onClick={() => start.mutate()} className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        <Lock className="h-4 w-4" />{busy ? "A abrir a Viva…" : d.mode === "pay" ? `Pagar ${amount} com cartão novo` : "Pôr o cartão novo"}
      </button>
      <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">Escreves os dados do cartão na página segura da Viva.com. O MM Club não os vê. Ao continuar, autorizas a cobrança das próximas prestações neste cartão.</p>
    </Shell>
  );
}
