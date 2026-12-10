import { createFileRoute, redirect } from "@tanstack/react-router";

/** Atalho: mmclub.pt/webinar abre o painel das vendas diretas dentro do Comercial. */
export const Route = createFileRoute("/_authenticated/webinar")({
  beforeLoad: () => { throw redirect({ to: "/comercial/webinar", replace: true }); },
});
