import { createFileRoute, redirect } from "@tanstack/react-router";

// Disparos tem dois submenus (SMS e WhatsApp); o SMS é o canal principal desde 20/12/2026.
export const Route = createFileRoute("/_authenticated/webinar/disparos/")({
  beforeLoad: () => { throw redirect({ to: "/webinar/disparos/sms", replace: true }); },
});
