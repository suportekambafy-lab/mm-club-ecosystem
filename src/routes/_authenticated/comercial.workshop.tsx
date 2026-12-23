import { createFileRoute } from "@tanstack/react-router";
import { CommercialWorkshopPage } from "@/components/commercial/workshop-page";
import { canSee } from "@/lib/commercial/access-rules";
import { useAccess, type SessionAccess } from "@/lib/commercial/use-access";

export const Route = createFileRoute("/_authenticated/comercial/workshop")({
  // SDR, closers e acesso total; o suporte é travado em comercial.tsx e o servidor confirma cada pedido.
  ssr: false,
  head: () => ({ meta: [{ title: "Workshop — Comercial MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: CommercialWorkshopRoute,
});

function CommercialWorkshopRoute() {
  const access = useAccess(Route.useRouteContext() as SessionAccess);
  if (!canSee("workshop", access)) return <p className="p-8 text-center text-sm text-muted-foreground">Este cargo não vê o Workshop.</p>;
  return <CommercialWorkshopPage canManage={access.full} />;
}
