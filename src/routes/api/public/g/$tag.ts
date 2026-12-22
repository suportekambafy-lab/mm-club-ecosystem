/**
 * Link curto do Grupo VIP do workshop para os SMS (victor, 20/12/2026: a operadora não entregava SMS com chat.whatsapp.com).
 * Com a letra do grupo de investimento no fim (DDMMa, DDMMb, DDMMc) vai para o grupo próprio, se houver.
 * GET /api/public/g/DDMM → 302 para o link do grupo dessa sessão (workshop_group_links), ou para /workshop se não houver.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/g/$tag")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const m = /^(\d{2})(\d{2})([abc])?$/.exec(params.tag ?? "");
        let target = "https://mmclub.pt/workshop";
        if (m) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          let own: string | null = null;
          if (m[3]) {
            const { loadSegmentLinks } = await import("@/lib/workshop/segments.server");
            const { resolveLinks } = await import("@/lib/workshop/segments");
            own = resolveLinks(await loadSegmentLinks(), m[3] as "a" | "b" | "c", `0000-${m[2]}-${m[1]}`).groupUrl;
          }
          const { data } = own ? { data: own } : await (supabaseAdmin as any).rpc("get_session_group_link", { _session_tag: `${m[1]}/${m[2]}` });
          if (typeof data === "string" && /^https:\/\/chat\.whatsapp\.com\//.test(data)) target = data;
        }
        return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
      },
    },
  },
});
