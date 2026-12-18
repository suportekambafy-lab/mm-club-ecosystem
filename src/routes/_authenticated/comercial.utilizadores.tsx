import { Suspense } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { commercialMembersOptions } from "@/lib/commercial/members-query";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { MembersPage } from "@/components/commercial/members-page";

export const Route = createFileRoute("/_authenticated/comercial/utilizadores")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  loader: ({ context }) => { void context.queryClient.prefetchQuery(commercialMembersOptions); },
  pendingComponent: PageSkeleton,
  head: () => ({ meta: [
    { title:"Comercial MM Club" }, {name:"description",content:"Utilizadores e acessos manuais da equipa comercial MM Club."},
    {property:"og:title",content:"Comercial MM Club"},{property:"og:description",content:"Utilizadores e acessos da equipa SDR e closer."},
    {property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex,nofollow"},
  ] }), component: CommercialMembersRoute,
});

// victor 12/12/2026: só "Reenviar acesso" para todos, ele incluído. Para repor os outros botões: <MembersPage full />.
// victor 18/12/2026: mais um botão pequeno "Adicionar aluno" ao lado do título, que cria a conta e envia o email do MM Club.
function CommercialMembersRoute() {
  return <Suspense fallback={<PageSkeleton />}><MembersPage addStudent /></Suspense>;
}
