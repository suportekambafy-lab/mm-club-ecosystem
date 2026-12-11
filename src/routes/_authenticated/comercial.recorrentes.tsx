import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { listMmpaySubscriptions } from "@/lib/mmpay.functions";
import { AddSubscriptionButton, MmpaySubscriptions } from "@/components/mmpay/subscriptions-panel";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/recorrentes")({
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Planos parcelados e recorrentes: o que falta receber e as próximas cobranças." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Recurring,
  pendingComponent: PageSkeleton,
});

function Recurring() {
  // Mesma consulta do painel de assinaturas, para os números baterem com a lista.
  const subs = useQuery({ queryKey: ["mmpay-subs"], queryFn: () => listMmpaySubscriptions() });
  const all = subs.data ?? [];
  const open = all.filter(s => s.status === "active" || s.status === "past_due");
  const in30 = Date.now() + 30 * 864e5;
  // O que falta receber só se sabe nos planos com fim definido.
  const left = open.reduce((t, s) => t + (s.total_cycles ? Math.max(0, (s.total_amount_cents ?? s.amount_cents * s.total_cycles) - s.amount_cents * (s.charges_count ?? 0)) : 0), 0);
  const next = open.filter(s => s.next_charge_at && Date.parse(s.next_charge_at) < in30).reduce((t, s) => t + s.amount_cents, 0);
  const tiles = [
    ["Planos ativos", subs.data ? String(all.filter(s => s.status === "active").length) : "…"],
    ["Em atraso", subs.data ? String(all.filter(s => s.status === "past_due").length) : "…"],
    ["A receber dos planos", subs.data ? formatSaleAmount(left) : "…"],
    ["Cobranças nos próximos 30 dias", subs.data ? formatSaleAmount(next) : "…"],
  ];
  return <div className="commercial-enter space-y-5">
    <section className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Recorrentes</h1><p className="mt-1 text-sm text-muted-foreground">Planos parcelados e recorrentes do MMpay: quem está a pagar, quanto falta e quando é a próxima cobrança.</p></div>
      <AddSubscriptionButton />
    </section>
    <section aria-label="Resumo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(([l, v]) => <div key={l} className="rounded-2xl border border-border bg-card p-4"><p className="truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{l}</p><p className="mt-2 text-2xl font-bold tabular-nums">{subs.isError ? "Erro" : v}</p></div>)}
    </section>
    <p className="text-xs text-muted-foreground">Carrega numa assinatura para ver as cobranças, marcar uma prestação como paga, cancelar ou apagar.</p>
    <MmpaySubscriptions canManage />
  </div>;
}
