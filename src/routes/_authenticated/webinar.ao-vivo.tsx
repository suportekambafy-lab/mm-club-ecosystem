import { createFileRoute } from "@tanstack/react-router";
import { LiveView } from "@/components/commercial/live-view";

export const Route = createFileRoute("/_authenticated/webinar/ao-vivo")({
  head: () => ({ meta: [{ title: "Live View — Webinar MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: () => <LiveView scope="all" />,
});
