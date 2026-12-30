import { createFileRoute, redirect } from "@tanstack/react-router";
import { FinancePage } from "@/components/commercial/finance/finance-page";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/financeiro")({
  // Só os sócios (fundador incluído); o servidor também recusa cada pedido.
  beforeLoad: ({ context }) => {
    if (!(context as SessionAccess).isPartner) throw redirect({ to: "/comercial" });
  },
  head: () => ({
    meta: [
      { title: "Comercial MM Club" },
      {
        name: "description",
        content:
          "O que entrou, fixos e comissões da equipa, custos fixos e visão anual do Comercial.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Finance,
  pendingComponent: PageSkeleton,
});

function Finance() {
  const session = Route.useRouteContext() as SessionAccess & { isFounder?: boolean };
  const { full } = useAccess(session);
  // "Ver como" outro cargo: a página não aparece, como não aparece a quem tem esse cargo.
  if (!full)
    return (
      <p className="p-8 text-center text-sm text-muted-foreground">
        Este cargo não vê o Financeiro.
      </p>
    );
  return <FinancePage isFounder={Boolean(session.isFounder)} />;
}
