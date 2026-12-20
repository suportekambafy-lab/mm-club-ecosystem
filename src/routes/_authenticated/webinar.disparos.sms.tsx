import { createFileRoute, redirect } from "@tanstack/react-router";
import { SmsDispatchPage } from "@/components/webinar/sms-dispatch-page";

export const Route = createFileRoute("/_authenticated/webinar/disparos/sms")({
  // Quem gere o /webinar; o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/webinar" }); },
  ssr: false,
  head: () => ({ meta: [{ title: "SMS — Disparos — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: SmsDispatchPage,
});
