import { createFileRoute, redirect } from "@tanstack/react-router";
import { LiveView } from "@/components/commercial/live-view";

export const Route = createFileRoute("/_authenticated/comercial/ao-vivo")({
  // Só o super admin (pedido do victor, 09/12/2026); o servidor também recusa.
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Live View — Comercial MM Club" }, { name: "description", content: "Vendas e visitantes dos checkouts MMpay em tempo real." }, { property: "og:title", content: "Live View — Comercial MM Club" }, { property: "og:description", content: "Vendas e visitantes MMpay em tempo real." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: () => <LiveView scope="comercial" />,
});
