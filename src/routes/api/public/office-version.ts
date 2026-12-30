import { createFileRoute } from "@tanstack/react-router";

/** Que versão do site respondeu, para o escritório saber quando há uma mais nova. Não diz mais nada. */
export const Route = createFileRoute("/api/public/office-version")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const v =
          process.env.VERCEL_DEPLOYMENT_ID ||
          process.env.VERCEL_GIT_COMMIT_SHA ||
          request.headers.get("x-vercel-deployment-url") ||
          "";
        return Response.json({ v }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
