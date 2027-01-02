import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/claude/token")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { token, isFounderAccount } = await import("@/lib/claude-connector/oauth.server");
        return token(request, isFounderAccount);
      },
    },
  },
});
