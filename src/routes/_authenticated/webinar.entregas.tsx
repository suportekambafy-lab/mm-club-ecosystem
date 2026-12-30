import { createFileRoute, redirect } from "@tanstack/react-router";
import { DeliveriesPage } from "@/components/webinar/deliveries-page";

export const Route = createFileRoute("/_authenticated/webinar/entregas")({
  // Só o fundador (não basta o cargo Webinar nem o acesso total); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isFounder?: boolean }).isFounder) throw redirect({ to: "/webinar" }); },
  ssr: false,
  head: () => ({ meta: [{ title: "Entregas — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: DeliveriesPage,
});
