import { createFileRoute, redirect } from "@tanstack/react-router";
import { WhatsappDispatchPage } from "@/components/webinar/whatsapp-dispatch-page";

export const Route = createFileRoute("/_authenticated/webinar/disparos")({
  // Quem gere o /webinar; o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/webinar" }); },
  ssr: false,
  head: () => ({ meta: [{ title: "Disparos — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WhatsappDispatchPage,
});
