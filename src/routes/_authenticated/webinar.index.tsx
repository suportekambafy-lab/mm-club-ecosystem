import { createFileRoute } from "@tanstack/react-router";
import { WebinarDashboard } from "@/components/webinar/webinar-dashboard";

export const Route = createFileRoute("/_authenticated/webinar/")({
  head: () => ({ meta: [{ title: "Webinar — MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WebinarDashboard,
});
