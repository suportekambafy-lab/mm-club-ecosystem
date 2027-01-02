import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/claude/register")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import("@/lib/claude-connector/oauth.server")).register(request),
    },
  },
});
