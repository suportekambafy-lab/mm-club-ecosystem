import { createFileRoute } from "@tanstack/react-router";
import { MyFinancePage } from "@/components/commercial/finance/my-finance-page";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/meu-financeiro")({
  head: () => ({
    meta: [{ title: "Comercial MM Club" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: MyFinancePage,
  pendingComponent: PageSkeleton,
});
