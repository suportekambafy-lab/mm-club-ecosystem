import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { campaignStats, lostReasons, personStats, type BookedLead, type CreatedLead } from "./performance-rules";

const BATCH = 1000;
async function collect<T>(fetch: (offset: number, limit: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += BATCH) {
    const { data, error } = await fetch(offset, BATCH);
    if (error) throw new Error("Não foi possível carregar o desempenho.");
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < BATCH) break;
  }
  return rows;
}

/** Desempenho por SDR, closer e campanha num período (só admin). */
export const performanceReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: { fromIso: from, toIso: to } }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Só o super admin vê o desempenho da equipa.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [booked, created, lost] = await Promise.all([
      collect<BookedLead>((o, l) => db.from("leads").select("call_scheduled_by, responsavel_id, call_outcome, status, sale_amount_cents").gte("call_booked_at", from).lt("call_booked_at", to).order("id").range(o, o + l - 1)),
      collect<CreatedLead>((o, l) => db.from("leads").select("utm_campaign, utm_source, call_booked_at, status, sale_amount_cents").not("classificacao", "is", null).gte("created_at", from).lt("created_at", to).order("id").range(o, o + l - 1)),
      collect<{ lost_reason: string | null }>((o, l) => db.from("leads").select("lost_reason").eq("status", "perdido").gte("updated_at", from).lt("updated_at", to).order("id").range(o, o + l - 1)),
    ]);
    const sdrs = personStats(booked, "call_scheduled_by");
    const closers = personStats(booked, "responsavel_id");
    const ids = [...new Set([...sdrs, ...closers].map(s => s.id).filter((v): v is string => Boolean(v)))];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] as { id: string; display_name: string | null }[] };
    const name = (id: string | null) => (id ? (profiles ?? []).find(p => p.id === id)?.display_name ?? "Membro" : "Sem pessoa");
    return {
      sdrs: sdrs.map(s => ({ ...s, name: name(s.id) })),
      closers: closers.map(s => ({ ...s, name: name(s.id) })),
      campaigns: campaignStats(created),
      lostReasons: lostReasons(lost),
    };
  });
