import { createFileRoute, redirect } from "@tanstack/react-router";
import { RecoveryPage } from "@/components/commercial/recovery-page";

export const Route = createFileRoute("/_authenticated/comercial/recuperacao")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: RecoveryPage,
});
