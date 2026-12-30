/** Leitura dos links por grupo de investimento e das respostas dos inscritos (migração 0059). */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { priceRoomRows, readPriceRooms } from "./price-rooms.server";
import { resolveLinks, segmentOf, type SegmentLinkRow } from "./segments";
import { WORKSHOP_REPLAY_URL } from "./whatsapp-rules";

const db = supabaseAdmin as any;

type OptionalColumn = "replay_url" | "checkout_url";

/** replay_url vem da migração 0060 e checkout_url da 0061; sem elas os outros links continuam a funcionar. */
export async function selectSegmentLinks(): Promise<{ data: SegmentLinkRow[] | null; error: { message?: string } | null; missing: OptionalColumn[] }> {
  const optional: OptionalColumn[] = ["replay_url", "checkout_url"];
  const missing: OptionalColumn[] = [];
  for (;;) {
    const cols = ["segment", "session_tag", "room_url", "group_url", ...optional.filter((c) => !missing.includes(c))];
    const { data, error } = await db.from("workshop_segment_links").select(cols.join(", ")).limit(1000);
    const absent = error && optional.find((c) => !missing.includes(c) && (error.message ?? "").includes(c));
    if (!absent) return { data, error, missing };
    missing.push(absent);
  }
}

/** Código MMpay → valor total em cêntimos (para o preço escrito nos emails da oferta). */
export async function loadCheckoutPrices(codes: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!codes.length) return out;
  const { data, error } = await db.from("mmpay_links").select("code, custom_amount_cents, total_amount_cents").in("code", codes);
  if (error) console.error("[workshop] preços dos links ilegíveis", error.message?.slice(0, 160));
  for (const l of (data ?? []) as Array<{ code: string; custom_amount_cents: number | null; total_amount_cents: number | null }>) {
    const cents = l.total_amount_cents ?? l.custom_amount_cents;
    if (cents) out.set(l.code, cents);
  }
  return out;
}

/** Replay da última sessão desta pessoa, se não for o normal (sala do preço desse dia ou do grupo dela); senão null. */
export async function ownReplayForEmail(email: string): Promise<string | null> {
  const { data } = await db.from("workshop_reservations").select("investment, session_date")
    .eq("email", email.trim().toLowerCase()).lte("session_at", new Date().toISOString())
    .order("session_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const { replayUrl } = resolveLinks(await loadSegmentLinks(), segmentOf(data.investment), data.session_date);
  return replayUrl === WORKSHOP_REPLAY_URL ? null : replayUrl;
}

/** Links por orçamento e salas por preço. Nunca falha: sem a migração (ou com erro) ficam os links normais. */
export async function loadSegmentLinks(): Promise<SegmentLinkRow[]> {
  const [{ data, error }, { rooms }] = await Promise.all([selectSegmentLinks(), readPriceRooms()]);
  if (error) {
    console.error("[workshop] links por grupo ilegíveis", error.message?.slice(0, 160));
    return priceRoomRows(rooms);
  }
  return [...((data ?? []) as SegmentLinkRow[]), ...priceRoomRows(rooms)];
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
