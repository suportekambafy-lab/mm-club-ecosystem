import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isCommercial, normalizeEmail } from "./commercial-scope-rules";
import { monthlyWindow } from "./goal-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };

async function assertSuper(context: Ctx) {
  const { assertCommercialSuperAdmin } = await import("./super-admin");
  await assertCommercialSuperAdmin(context);
}
async function assertCommercial(context: Ctx) {
  const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
  if (error || !allowed) throw new Error("Sem permissão.");
}
async function adminDb() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}
/** A tabela ainda não existe na base (migração 0048 por aplicar). */
const missingTable = (error: { code?: string; message?: string } | null) => Boolean(error && (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "")));

/** Alunos do Comercial: quem comprou numa venda do Comercial, com o contratado e o que já entrou. */
export const listStudents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuper(context);
    const db = await adminDb();
    const { loadSales } = await import("./commercial-sales.server");
    const rows = (await loadSales("2020-01-01T00:00:00.000Z", new Date(Date.now() + 86_400_000).toISOString())).filter(r => isCommercial(r.origin));
    const sellerIds = [...new Set(rows.map(r => r.sellerId).filter((v): v is string => Boolean(v)))];
    const { data: profiles } = sellerIds.length ? await db.from("profiles").select("id, display_name").in("id", sellerIds) : { data: [] };
    const nameOf = (id: string | null) => (id ? (profiles ?? []).find((p: any) => p.id === id)?.display_name ?? "Membro" : null);
    type Student = { key: string; name: string | null; email: string | null; products: string[]; sales: number; grossCents: number; cashCents: number; firstAt: string; lastAt: string; seller: string | null; leadId: string | null; plan: { paid: number; cycles: number | null } | null };
    const byKey = new Map<string, Student>();
    for (const r of rows) {
      const key = normalizeEmail(r.email) || `${r.kind}:${r.id}`;
      const s: Student = byKey.get(key) ?? { key, name: r.buyer, email: r.email, products: [], sales: 0, grossCents: 0, cashCents: 0, firstAt: r.at, lastAt: r.at, seller: nameOf(r.sellerId), leadId: r.leadId, plan: null };
      s.name ??= r.buyer;
      if (r.product && !s.products.includes(r.product)) s.products.push(r.product);
      s.sales += 1; s.grossCents += r.grossCents; s.cashCents += r.cents;
      if (r.at < s.firstAt) s.firstAt = r.at;
      if (r.at > s.lastAt) { s.lastAt = r.at; s.seller = nameOf(r.sellerId) ?? s.seller; }
      s.leadId ??= r.leadId;
      if (r.plan && r.cents < r.grossCents) s.plan = r.plan;
      byKey.set(key, s);
    }
    return [...byKey.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  });

/**
 * Financeiro do Comercial num ano: por mês, faturamento bruto, cash collect, vendas e comissões
 * (as que ficaram gravadas em cada lead fechado), e os custos fixos mensais quando a tabela existe.
 */
export const financeOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ year: z.number().int().min(2024).max(2100) }).parse(d))
  .handler(async ({ context, data: { year } }) => {
    await assertSuper(context);
    const db = await adminDb();
    const { loadSales } = await import("./commercial-sales.server");
    const windows = Array.from({ length: 12 }, (_, m) => monthlyWindow(new Date(Date.UTC(year, m, 15))));
    const from = windows[0].startIso, to = windows[11].endIso;
    const [rows, leads, costs] = await Promise.all([
      loadSales(from, to),
      db.from("leads").select("sale_closed_at, sale_closed_by, call_scheduled_by, sale_commission_cents, sale_commission_currency, sdr_commission_cents, sdr_commission_currency")
        .eq("status", "fechou").gte("sale_closed_at", from).lt("sale_closed_at", to).limit(5000),
      db.from("commercial_fixed_costs").select("id, name, amount_cents").order("created_at"),
    ]);
    if (leads.error) throw new Error("Não foi possível consultar as comissões.");
    const fixedCosts = costs.error ? [] : ((costs.data ?? []) as { id: string; name: string; amount_cents: number }[]);
    const monthOf = (iso: string) => windows.findIndex(w => iso >= w.startIso && iso < w.endIso);
    const months = windows.map(w => ({ monthKey: w.monthKey, grossCents: 0, cashCents: 0, sales: 0, commissions: {} as Record<string, number> }));
    for (const r of rows) {
      const m = monthOf(r.at);
      if (m < 0 || !isCommercial(r.origin)) continue;
      months[m].grossCents += r.grossCents; months[m].cashCents += r.cents; months[m].sales += 1;
    }
    const people = new Map<string, Record<string, number>>();
    const add = (m: number, person: string | null, cents: number | null, currency: string | null) => {
      if (m < 0 || !cents || !currency) return;
      months[m].commissions[currency] = (months[m].commissions[currency] ?? 0) + cents;
      if (!person) return;
      const p = people.get(person) ?? {};
      p[currency] = (p[currency] ?? 0) + cents;
      people.set(person, p);
    };
    for (const l of (leads.data ?? []) as any[]) {
      const m = monthOf(l.sale_closed_at);
      add(m, l.sale_closed_by, l.sale_commission_cents, l.sale_commission_currency);
      add(m, l.call_scheduled_by, l.sdr_commission_cents, l.sdr_commission_currency);
    }
    const ids = [...people.keys()];
    const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    return {
      year, months,
      commissionsByPerson: ids.map(id => ({ id, name: (profiles ?? []).find((p: any) => p.id === id)?.display_name ?? "Membro", totals: people.get(id)! })),
      fixedCosts, fixedCostsReady: !missingTable(costs.error),
    };
  });

const costSchema = z.object({ name: z.string().trim().min(1).max(120), amountCents: z.number().int().min(0).max(100_000_000) });

export const saveFixedCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => costSchema.parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_fixed_costs").insert({ name: data.name, amount_cents: data.amountCents, created_by: context.userId });
    if (error) throw new Error(missingTable(error) ? "Os custos fixos ainda não estão ativos na base de dados." : "Não foi possível guardar.");
    return { ok: true };
  });

export const deleteFixedCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_fixed_costs").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível apagar.");
    return { ok: true };
  });

/** Materiais da equipa: biblioteca e provas sociais. Toda a equipa lê; só o super admin altera. */
export const listMaterials = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const { data, error } = await (await adminDb()).from("commercial_materials").select("id, kind, title, url, notes, created_at").order("created_at", { ascending: false }).limit(500);
    if (error && !missingTable(error)) throw new Error("Não foi possível carregar os materiais.");
    return { ready: !error, items: (data ?? []) as { id: string; kind: "biblioteca" | "prova_social"; title: string; url: string | null; notes: string | null; created_at: string }[] };
  });

const materialSchema = z.object({
  kind: z.enum(["biblioteca", "prova_social"]),
  title: z.string().trim().min(1).max(160),
  url: z.string().trim().url().max(1000).refine(u => /^https?:\/\//i.test(u), "Usa um link http(s).").optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional(),
});

export const saveMaterial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => materialSchema.parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_materials").insert({ kind: data.kind, title: data.title, url: data.url || null, notes: data.notes || null, created_by: context.userId });
    if (error) throw new Error(missingTable(error) ? "Os materiais ainda não estão ativos na base de dados." : "Não foi possível guardar.");
    return { ok: true };
  });

export const deleteMaterial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertSuper(context);
    const { error } = await (await adminDb()).from("commercial_materials").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível apagar.");
    return { ok: true };
  });
