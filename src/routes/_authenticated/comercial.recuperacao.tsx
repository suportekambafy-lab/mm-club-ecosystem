import { PageSkeleton } from "@/components/ui/page-skeleton";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listAbandonedCheckouts, markCheckoutRecovery } from "@/lib/commercial/recovery.functions";
import { RECOVERY_OUTCOMES, type RecoveryOutcome } from "@/lib/commercial/recovery-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";

export const Route = createFileRoute("/_authenticated/comercial/recuperacao")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Recuperar checkouts — Comercial MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Recovery,
});

const RANGES: [number, string][] = [[2, "Hoje e ontem"], [7, "7 dias"], [30, "30 dias"]];

function Recovery() {
  const [days, setDays] = useState(2);
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["checkout-recovery", days], queryFn: () => listAbandonedCheckouts({ data: { days } }), refetchInterval: 120_000 });
  const rows = (q.data ?? []).filter(r => !onlyOpen || !r.recovery || r.recovery.outcome === "nao_atendeu");

  async function mark(email: string, outcome: RecoveryOutcome) {
    setBusy(email);
    try { await markCheckoutRecovery({ data: { email, outcome } }); toast.success(RECOVERY_OUTCOMES[outcome]); await qc.invalidateQueries({ queryKey: ["checkout-recovery"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  return <div className="commercial-enter space-y-8">
    <section className="border-b border-border pb-8"><p className="mb-4 text-xs font-medium text-commercial-accent">LISTA DO DIA</p><h1 className="commercial-page-heading">Recuperar checkouts</h1><p className="mt-3 max-w-2xl text-sm text-muted-foreground">Pessoas que abriram um link MMpay e não pagaram. Liga ou manda mensagem a partir daqui e regista o resultado. Nada é enviado automaticamente.</p></section>
    <section className="flex flex-wrap items-center gap-2">
      {RANGES.map(([d, l]) => <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>{l}</Button>)}
      <label className="ml-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />Só por contactar</label>
      <span className="ml-auto text-sm text-muted-foreground">{q.data ? `${rows.length} pessoas` : ""}</span>
    </section>
    {q.isLoading && <PageSkeleton />}
    {q.isError && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}
    <ul className="divide-y divide-border border-y border-border">
      {rows.map(r => {
        const phone = (r.phone ?? "").replace(/\D/g, "");
        const first = (r.name ?? "").split(" ")[0];
        const wa = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(`Olá ${first}, aqui é da equipa do MM Club. Vi que começaste a inscrição mas não chegaste a concluir. Posso ajudar?`)}` : null;
        return <li key={r.email} className="flex flex-wrap items-start justify-between gap-4 py-4">
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{r.name || "Sem nome"} <span className="text-xs font-normal text-muted-foreground">· {r.email}</span></p>
            <p className="text-sm text-muted-foreground">{r.products.join(", ") || "Link MMpay"} · {formatSaleAmount(r.maxAmountCents)} · {r.attempts} {r.attempts === 1 ? "tentativa" : "tentativas"} · última {new Date(r.lastAttemptAt).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
            {r.lead && <p className="text-xs text-muted-foreground">Tem aplicação{r.lead.responsavel ? ` · responsável: ${r.lead.responsavel}` : ""}</p>}
            {r.recovery && <p className="text-xs text-commercial-accent">{RECOVERY_OUTCOMES[r.recovery.outcome as RecoveryOutcome] ?? r.recovery.outcome} · {r.recovery.by} · {new Date(r.recovery.at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {wa && <Button size="sm" asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />WhatsApp</a></Button>}
            {phone && <Button size="sm" variant="outline" asChild><a href={`tel:+${phone}`}><Phone className="h-4 w-4" />Ligar</a></Button>}
            {(Object.keys(RECOVERY_OUTCOMES) as RecoveryOutcome[]).map(o => <Button key={o} size="sm" variant={r.recovery?.outcome === o ? "default" : "outline"} disabled={busy === r.email} onClick={() => mark(r.email, o)}>{RECOVERY_OUTCOMES[o]}</Button>)}
          </div>
        </li>;
      })}
      {q.data && !rows.length && <li className="py-12 text-center text-sm text-muted-foreground">Ninguém por contactar neste período.</li>}
    </ul>
  </div>;
}
