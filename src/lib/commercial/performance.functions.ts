import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callTotals, campaignStats, lostReasons, personStats, withCommercialSales, type BookedLead, type CreatedLead } from "./performance-rules";
import { isCommercial } from "./commercial-scope-rules";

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
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context as any, "Só o super admin vê o desempenho da equipa.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { loadSales } = await import("./commercial-sales.server");
    // Calls pela data da call (como na Agenda e no Início); vendas e faturamento são os da página Vendas.
    const [booked, created, lost, allSales] = await Promise.all([
      collect<BookedLead>((o, l) => db.from("leads").select("call_scheduled_by, responsavel_id, call_outcome, status, sale_amount_cents, call_scheduled_at").gte("call_scheduled_at", from).lt("call_scheduled_at", to).order("id").range(o, o + l - 1)),
      collect<CreatedLead>((o, l) => db.from("leads").select("utm_campaign, utm_source, call_booked_at, status, sale_amount_cents").not("classificacao", "is", null).gte("created_at", from).lt("created_at", to).order("id").range(o, o + l - 1)),
      collect<{ lost_reason: string | null }>((o, l) => db.from("leads").select("lost_reason").eq("status", "perdido").gte("updated_at", from).lt("updated_at", to).order("id").range(o, o + l - 1)),
      loadSales(from, to),
    ]);
    const sales = allSales.filter(r => isCommercial(r.origin));
    const sdrs = withCommercialSales(personStats(booked, "call_scheduled_by"), sales.map(r => ({ personId: r.sdrId ?? null, cents: r.grossCents })), false);
    const closers = withCommercialSales(personStats(booked, "responsavel_id"), sales.map(r => ({ personId: r.sellerId, cents: r.grossCents })), true);
    const ids = [...new Set([...sdrs, ...closers].map(s => s.id).filter((v): v is string => Boolean(v)))];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] as { id: string; display_name: string | null }[] };
    const name = (id: string | null, none = "Sem pessoa") => (id ? (profiles ?? []).find(p => p.id === id)?.display_name ?? "Membro" : none);
    return {
      totals: { ...callTotals(booked), sales: sales.length, revenueCents: sales.reduce((t, r) => t + r.grossCents, 0) },
      sdrs: sdrs.map(s => ({ ...s, name: name(s.id, "Sem SDR") })),
      closers: closers.map(s => ({ ...s, name: name(s.id, "Sem closer") })),
      campaigns: campaignStats(created),
      lostReasons: lostReasons(lost),
    };
  });
