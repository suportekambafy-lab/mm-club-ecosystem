import { createFileRoute, redirect } from "@tanstack/react-router";
import { Suspense } from "react";
import { TransactionsView, txOptions } from "@/components/commercial/transactions-view";
import { TeamSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/transacoes")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  loader: ({ context }) => { void context.queryClient.prefetchQuery(txOptions); },
  head: () => ({ meta: [{ title: "Transações — Comercial MM Club" }, { name: "description", content: "Todas as transações MMpay e assinaturas do MM Club." }, { property: "og:title", content: "Transações — Comercial MM Club" }, { property: "og:description", content: "Todas as transações do MM Club." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  // Mostra o esqueleto logo e carrega os dados por trás, em vez de prender a página anterior.
  component: () => <Suspense fallback={<TeamSkeleton />}><TransactionsView /></Suspense>,
  pendingComponent: TeamSkeleton,
});
