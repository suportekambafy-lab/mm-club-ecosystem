import { createFileRoute, redirect } from "@tanstack/react-router";
import { WorkshopAdminPage } from "@/components/webinar/workshop-admin-page";

export const Route = createFileRoute("/_authenticated/webinar/workshop")({
  // Só o super admin; o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/webinar" }); },
  ssr: false,
  head: () => ({ meta: [{ title: "Workshop — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WorkshopAdminPage,
});
