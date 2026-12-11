import { createFileRoute, redirect } from "@tanstack/react-router";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";
import { useQuery } from "@tanstack/react-query";
import { listMmpaySubscriptions } from "@/lib/mmpay.functions";
import { AddSubscriptionButton, MmpaySubscriptions } from "@/components/mmpay/subscriptions-panel";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { Tiles } from "@/components/commercial/sales-board";
import { daysUntil, dueInLabel } from "@/lib/mmpay/subscription-rules";

export const Route = createFileRoute("/_authenticated/comercial/recorrentes")({
  beforeLoad: ({ context }) => { const c = context as { isAdmin?: boolean; isSupport?: boolean }; if (!c.isAdmin && !c.isSupport) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Planos parcelados e recorrentes: o que falta receber e as próximas cobranças." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Recurring,
  pendingComponent: PageSkeleton,
});

function Recurring() {
  // O suporte consulta; adicionar, marcar prestações como pagas e apagar é de quem tem acesso total.
  const { full } = useAccess(Route.useRouteContext() as SessionAccess);
  // Mesma consulta do painel de assinaturas, para os números baterem com a lista.
  const subs = useQuery({ queryKey: ["mmpay-subs"], queryFn: () => listMmpaySubscriptions() });
  const all = subs.data ?? [];
  const count = (status: string) => all.filter(s => s.status === status).length;
  const open = all.filter(s => s.status === "active" || s.status === "past_due");
  const left = open.reduce((t, s) => t + (s.left_cents ?? 0), 0);
  const received = open.reduce((t, s) => t + s.paid_cents, 0);
  const upcoming = open.filter(s => s.next_charge_at).sort((a, b) => a.next_charge_at!.localeCompare(b.next_charge_at!));
  // Mesma conta da página Vendas: prestações com data até ao fim deste mês, mais as que estão em atraso.
  const monthKey = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }).slice(0, 7);
  const sameMonth = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }).slice(0, 7) === monthKey;
  const canCharge = (s: (typeof open)[number]) => !s.total_cycles || s.charges_count < s.total_cycles;
  const in30 = open.filter(s => canCharge(s) && (s.status === "past_due" || (s.next_charge_at != null && sameMonth(s.next_charge_at))));
  const next = upcoming.find(s => s.status === "active" && daysUntil(s.next_charge_at!) >= 0) ?? null;
  const ready = Boolean(subs.data);
  const v = (text: string) => (subs.isError ? "Erro" : ready ? text : "…");
  const tiles: [string, string, string][] = [
    ["Assinaturas ativas", v(String(count("active"))), ready ? `${count("past_due")} em atraso · ${count("completed")} ${count("completed") === 1 ? "concluída" : "concluídas"}` : ""],
    ["Falta receber", v(formatSaleAmount(left)), ready ? `já entrou ${formatSaleAmount(received)} destes planos` : ""],
    ["A receber este mês", v(formatSaleAmount(in30.reduce((t, s) => t + s.amount_cents, 0))), ready ? `${in30.length} ${in30.length === 1 ? "prestação" : "prestações"} até ao fim do mês` : ""],
    ["Próxima cobrança", v(next ? dueInLabel(next.next_charge_at!) : "—"), next ? `${new Date(next.next_charge_at!).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" })} · ${formatSaleAmount(next.amount_cents)}` : ""],
  ];
  return <div className="commercial-enter space-y-5">
    <section className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Recorrentes</h1><p className="mt-1 text-sm text-muted-foreground">Todas as assinaturas e planos parcelados: quem está a pagar, quanto falta e quando é a próxima cobrança.</p></div>
      {full && <AddSubscriptionButton />}
    </section>
    <Tiles items={tiles} />
    <MmpaySubscriptions canManage={full} readOnly={!full} heading={false} />
  </div>;
}
