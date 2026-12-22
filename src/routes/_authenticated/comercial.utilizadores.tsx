import { Suspense } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { commercialMembersOptions } from "@/lib/commercial/members-query";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { MembersPage } from "@/components/commercial/members-page";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";

export const Route = createFileRoute("/_authenticated/comercial/utilizadores")({
  // Toda a equipa que entra no Comercial (pedido do victor, 22/12/2026); o servidor confirma em assertAccessGranter.
  loader: ({ context }) => { void context.queryClient.prefetchQuery(commercialMembersOptions); },
  pendingComponent: PageSkeleton,
  head: () => ({ meta: [
    { title:"Comercial MM Club" }, {name:"description",content:"Utilizadores e acessos manuais da equipa comercial MM Club."},
    {property:"og:title",content:"Comercial MM Club"},{property:"og:description",content:"Utilizadores e acessos da equipa SDR e closer."},
    {property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex,nofollow"},
  ] }), component: CommercialMembersRoute,
});

// victor 22/12/2026: igual a Webinar › Utilizadores (Novo utilizador, Dar acesso, Reenviar acesso). Alterar o email é só de quem tem acesso total.
function CommercialMembersRoute() {
  const { full } = useAccess(Route.useRouteContext() as SessionAccess);
  return <Suspense fallback={<PageSkeleton />}><MembersPage manage editEmail={full} defaultMonths={6} /></Suspense>;
}
