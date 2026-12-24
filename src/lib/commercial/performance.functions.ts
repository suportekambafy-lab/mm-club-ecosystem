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

/**
 * Visão geral no formato do CRM de referência (Victor, 22/12/2026). Devolve as cinco listas-base (calls pela
 * data da call, leads que entraram, contactos registados, vendas do Comercial e prestações pagas) para o ecrã
 * fazer as contas com overview-rules e filtrar por pessoa sem novo pedido. Só acesso total.
 * As vendas, o bruto e o líquido são os mesmos de Vendas e do Início (loadSales + prestações pagas no período).
 */
export const teamOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: { fromIso: from, toIso: to } }) => {
    const { stopwatch } = await import("@/lib/perf.server");
    const sw = stopwatch("teamOverview");
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await sw.time("permission", assertCommercialSuperAdmin(context as any, "Só quem tem acesso total vê os números da equipa."));
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { loadSales } = await import("./commercial-sales.server");
    const { loadInstallmentCharges } = await import("./installment-commissions.server");
    const { CONTACT_ACTION } = await import("./day-close-rules");
    const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString(), tomorrow = new Date(Date.now() + 864e5).toISOString();
    const [booked, created, lost, allSales, installments, contacts, openSales, roles] = await Promise.all([
      sw.time("calls", collect<any>((o, l) => db.from("leads").select("id, nome, call_scheduled_by, responsavel_id, call_outcome, status, call_scheduled_at").gte("call_scheduled_at", from).lt("call_scheduled_at", to).order("id").range(o, o + l - 1))),
      sw.time("leads", collect<any>((o, l) => db.from("leads").select("id, created_at, call_scheduled_by, responsavel_id, call_booked_at, call_scheduled_at, classificacao, status, utm_campaign, utm_source, sale_amount_cents").neq("status", "incompleto").gte("created_at", from).lt("created_at", to).order("id").range(o, o + l - 1))),
      sw.time("lost", collect<{ lost_reason: string | null }>((o, l) => db.from("leads").select("lost_reason").eq("status", "perdido").gte("updated_at", from).lt("updated_at", to).order("id").range(o, o + l - 1))),
      sw.time("sales", loadSales(from, to)),
      sw.time("installments", loadInstallmentCharges(from, to)),
      // O registo de ações só tem índice pela data: esta leitura vai sempre limitada ao período.
      sw.time("contacts", collect<any>((o, l) => db.from("admin_action_log").select("actor_id, entity_id, created_at, after").eq("action", CONTACT_ACTION).gte("created_at", from).lt("created_at", to).order("created_at").range(o, o + l - 1))),
      // Valor em oportunidade: o que falta receber das vendas do Comercial dos últimos 12 meses.
      sw.time("open", loadSales(yearAgo, tomorrow, { detail: "totals" })),
      sw.time("roles", db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"])),
    ]);
    const sales = allSales.filter(r => isCommercial(r.origin) && r.kind !== "charge");
    const open = openSales.filter(r => isCommercial(r.origin) && r.kind !== "charge" && r.cents < r.grossCents)
      .map(r => ({ leftCents: r.grossCents - r.cents, closerId: r.sellerId ?? null, sdrId: r.sdrId ?? null, recurring: Boolean(r.plan) }));
    const roleRows = ((roles as { data: { user_id: string; role: "sdr" | "closer" }[] | null }).data ?? []);
    const ids = [...new Set([
      ...booked.flatMap((c: any) => [c.call_scheduled_by, c.responsavel_id]), ...sales.flatMap(r => [r.sellerId, r.sdrId ?? null]),
      ...installments.flatMap(i => [i.closerId, i.sdrId]), ...contacts.map((c: any) => c.actor_id), ...roleRows.map(r => r.user_id), ...open.flatMap(o => [o.closerId, o.sdrId]),
    ].filter((v): v is string => Boolean(v)))];
    const { data: profiles } = ids.length ? await sw.time<any>("profiles", db.from("profiles").select("id, display_name").in("id", ids)) : { data: [] };
    const nameOf = (id: string) => ((profiles ?? []) as { id: string; display_name: string | null }[]).find(p => p.id === id)?.display_name ?? "Membro";
    sw.done(`calls=${booked.length} leads=${created.length} contacts=${contacts.length}`);
    return {
      people: ids.map(id => ({ id, name: nameOf(id), closer: roleRows.some(r => r.user_id === id && r.role === "closer"), sdr: roleRows.some(r => r.user_id === id && r.role === "sdr") })).sort((a, b) => a.name.localeCompare(b.name, "pt")),
      calls: booked.map((c: any) => ({ id: c.id as string, name: (c.nome as string | null) ?? null, sdrId: (c.call_scheduled_by as string | null) ?? null, closerId: (c.responsavel_id as string | null) ?? null, outcome: (c.call_outcome as string | null) ?? null, status: c.status as string, at: c.call_scheduled_at as string })),
      leads: created.map((l: any) => ({ id: l.id as string, createdAt: l.created_at as string, sdrId: (l.call_scheduled_by as string | null) ?? null, closerId: (l.responsavel_id as string | null) ?? null, hasCall: Boolean(l.call_booked_at || l.call_scheduled_at), grade: (l.classificacao as string | null) ?? null })),
      contacts: contacts.map((c: any) => ({ actorId: (c.actor_id as string | null) ?? null, leadId: (c.entity_id as string | null) ?? null, at: c.created_at as string, outcome: typeof c.after?.outcome === "string" ? (c.after.outcome as string) : null })),
      sales: sales.map(r => ({ at: r.at, grossCents: r.grossCents, cents: r.cents, firstCents: r.firstCents ?? r.cents, closerId: r.sellerId ?? null, sdrId: r.sdrId ?? null })),
      installments: installments.map(i => ({ at: i.at, cents: i.cents, laterMonth: i.laterMonth, closerId: i.closerId ?? null, sdrId: i.sdrId ?? null })),
      open,
      campaigns: campaignStats(created.filter((l: any) => l.classificacao !== null) as CreatedLead[]),
      lostReasons: lostReasons(lost),
    };
  });

