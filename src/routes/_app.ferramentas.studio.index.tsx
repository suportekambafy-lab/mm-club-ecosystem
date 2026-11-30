import { createFileRoute, redirect } from "@tanstack/react-router";

// The MM Studio home was merged into the Ferramentas list (one place to start everything).
export const Route = createFileRoute("/_app/ferramentas/studio/")({
  beforeLoad: () => {
    throw redirect({ to: "/ferramentas", replace: true });
  },
});
