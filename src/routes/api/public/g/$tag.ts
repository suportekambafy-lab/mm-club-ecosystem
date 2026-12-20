/**
 * Link curto do Grupo VIP do workshop para os SMS (victor, 20/12/2026: a operadora não entregava SMS com chat.whatsapp.com).
 * GET /api/public/g/DDMM → 302 para o link do grupo dessa sessão (workshop_group_links), ou para /workshop se não houver.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/g/$tag")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const m = /^(\d{2})(\d{2})$/.exec(params.tag ?? "");
        let target = "https://mmclub.pt/workshop";
        if (m) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data } = await (supabaseAdmin as any).rpc("get_session_group_link", { _session_tag: `${m[1]}/${m[2]}` });
          if (typeof data === "string" && /^https:\/\/chat\.whatsapp\.com\//.test(data)) target = data;
        }
        return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
      },
    },
  },
});
