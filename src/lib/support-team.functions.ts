/**
 * Quem da equipa de atendimento está disponível agora (foto + primeiro nome),
 * para o chat de ajuda mostrar as fotos no cartão "Estamos conectados".
 * Público: também aparece na página inicial a quem ainda não tem conta.
 */
import { createServerFn } from "@tanstack/react-start";

export type SupportTeamMember = { id: string; name: string; avatarUrl: string | null };

export const getSupportTeamOnline = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ online: SupportTeamMember[] }> => {
    const store = await import("@/lib/support-store.server");
    const { isAgentOnline } = await import("@/lib/support-routing");
    const agents = (await store.listAgentPresence()).filter((a) => isAgentOnline(a));
    if (agents.length === 0) return { online: [] };
    const ids = agents.map((a) => a.user_id).slice(0, 5);
    const profiles = await store.profilesById(ids);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const online = await Promise.all(
      ids.map(async (id) => {
        const p = profiles.get(id);
        const raw = p?.avatar_url ?? null;
        let avatarUrl: string | null = null;
        if (raw && /^https?:\/\//i.test(raw)) avatarUrl = raw;
        else if (raw) {
          const { data } = await supabaseAdmin.storage.from("avatars").createSignedUrl(raw, 3600);
          avatarUrl = data?.signedUrl ?? null;
        }
        const name = (p?.display_name ?? "").trim().split(/\s+/)[0] || "Equipa";
        return { id, name, avatarUrl };
      }),
    );
    return { online };
  },
);
