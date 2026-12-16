import { createFileRoute, redirect } from "@tanstack/react-router";
import { RecoveryPage } from "@/components/commercial/recovery-page";

export const Route = createFileRoute("/_authenticated/webinar/recuperacao")({
  // Quem entra no CRM do Webinar (cargo Webinar ou acesso total); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/webinar" }); },
  ssr: false,
  head: () => ({ meta: [{ title: "Recuperar checkouts — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: RecoveryPage,
});
