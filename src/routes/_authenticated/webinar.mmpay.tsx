import { createFileRoute } from "@tanstack/react-router";
import { MmpayAdminPage } from "@/components/commercial/mmpay-admin-page";

export const Route = createFileRoute("/_authenticated/webinar/mmpay")({
  ssr: false,
  head: () => ({ meta: [{ title: "MMpay — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: () => <MmpayAdminPage area="webinar" />,
});
