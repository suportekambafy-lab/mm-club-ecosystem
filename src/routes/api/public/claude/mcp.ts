import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/claude/mcp")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import("@/lib/claude-connector/mcp.server")).handleMcp(request),
      POST: async ({ request }) =>
        (await import("@/lib/claude-connector/mcp.server")).handleMcp(request),
      DELETE: async ({ request }) =>
        (await import("@/lib/claude-connector/mcp.server")).handleMcp(request),
    },
  },
});
