import { createFileRoute, redirect } from "@tanstack/react-router";
import { MmpayAdminPage } from "@/components/commercial/mmpay-admin-page";

export const Route = createFileRoute("/_authenticated/comercial/mmpay")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  // Super admin e closers (é o closer que vende, victor 09/12); o servidor limita o closer aos seus links.
  beforeLoad: ({ context }) => { const c = context as { isAdmin?: boolean; isCloser?: boolean }; if (!c.isAdmin && !c.isCloser) throw redirect({ to: "/comercial" }); },
  ssr: false,
  head: () => ({
    meta: [
      { title: "Comercial MM Club" },
      { name: "description", content: "Cria links de pagamento com a identidade MM Club e partilha com os clientes." },
      { property: "og:title", content: "Comercial MM Club" },
      { property: "og:description", content: "Links de pagamento MM Club." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: () => <MmpayAdminPage area="comercial" />,
});
