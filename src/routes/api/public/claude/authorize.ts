import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/claude/authorize")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import("@/lib/claude-connector/oauth.server")).authorize(request),
    },
  },
});
