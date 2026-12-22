/** Leitura dos links por grupo de investimento e das respostas dos inscritos (migração 0059). */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { SegmentLinkRow } from "./segments";

const db = supabaseAdmin as any;

/** Nunca falha: sem a migração (ou com erro) toda a gente recebe os links normais. */
export async function loadSegmentLinks(): Promise<SegmentLinkRow[]> {
  const { data, error } = await db.from("workshop_segment_links").select("segment, session_tag, room_url, group_url").limit(1000);
  if (error) {
    console.error("[workshop] links por grupo ilegíveis", error.message?.slice(0, 160));
    return [];
  }
  return (data ?? []) as SegmentLinkRow[];
}

/** id da reserva → resposta. Só traz quem respondeu; lê em blocos por causa do limite de 1000 linhas. */
export async function loadInvestments(reservationIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < reservationIds.length; i += 200) {
    const { data, error } = await db.from("workshop_reservations").select("id, investment")
      .in("id", reservationIds.slice(i, i + 200)).not("investment", "is", null);
    if (error) {
      console.error("[workshop] respostas de investimento ilegíveis", error.message?.slice(0, 160));
      return out;
    }
    for (const r of (data ?? []) as Array<{ id: string; investment: string }>) out.set(r.id, r.investment);
  }
  return out;
}
