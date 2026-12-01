import { createFileRoute, redirect } from "@tanstack/react-router";

// A política de reembolso faz parte do contrato de adesão (Cláusula 3).
export const Route = createFileRoute("/reembolsos")({
  beforeLoad: () => {
    throw redirect({ to: "/termos", hash: "s3", replace: true });
  },
});
