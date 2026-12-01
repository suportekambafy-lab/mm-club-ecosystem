import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Uma peça de exemplo, criada pela equipa MM Club, para mostrar como capa das ferramentas. */
export type ShowcaseItem = { id: string; url: string; thumb: string | null; video: boolean };
export type StudioShowcase = {
  photo: ShowcaseItem[];
  video: ShowcaseItem[];
  logo: ShowcaseItem[];
  thumbnail: ShowcaseItem[];
  swap: ShowcaseItem[];
  avatar: ShowcaseItem[];
};

const EMPTY: StudioShowcase = { photo: [], video: [], logo: [], thumbnail: [], swap: [], avatar: [] };
const PER_TOOL = 6;
/** Pedido do victor (01/12/2026): os exemplos ficam fixos com o que existia nesta hora; criações novas não entram. */
const FROZEN_AT = "2026-12-01T00:25:19Z";

/**
 * Exemplos para todos os membros: as criações mais recentes das contas de administrador
 * (o que a equipa vai criando no MM Studio). Usa a chave de servidor só para ler estas
 * peças; nunca devolve dados de outros membros.
 */
export const getStudioShowcase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<StudioShowcase> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: roles } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
      const ids = Array.from(new Set((roles ?? []).map((r) => r.user_id as string)));
      if (ids.length === 0) return EMPTY;
      const { data: rows } = await supabaseAdmin
        .from("mm_studio_assets")
        .select("id, kind, format, url, thumb_url, metadata, created_at")
        .in("user_id", ids)
        .lte("created_at", FROZEN_AT)
        .order("created_at", { ascending: false })
        .limit(400);
      const out: StudioShowcase = { photo: [], video: [], logo: [], thumbnail: [], swap: [], avatar: [] };
      for (const r of rows ?? []) {
        const meta = (r.metadata ?? {}) as { status?: string; kind?: string; hidden_from_showcase?: boolean };
        if (!r.url || meta.status === "pending" || meta.status === "failed" || meta.hidden_from_showcase) continue;
        const fmt = (r.format as string | null) ?? "";
        const item: ShowcaseItem = { id: r.id as string, url: r.url as string, thumb: (r.thumb_url as string | null) ?? null, video: r.kind === "video" };
        let bucket: keyof StudioShowcase;
        if (fmt.startsWith("avatar")) bucket = "avatar";
        else if (fmt === "person_swap") bucket = "swap";
        else if (r.kind === "video") bucket = "video";
        else if (fmt.startsWith("logo") || meta.kind === "logo" || meta.kind === "logo_application") bucket = "logo";
        else if (fmt === "thumbnail" || meta.kind === "thumbnail") bucket = "thumbnail";
        else if (r.kind === "image") bucket = "photo";
        else continue;
        if (out[bucket].length < PER_TOOL) out[bucket].push(item);
      }
      return out;
    } catch {
      return EMPTY;
    }
  });
