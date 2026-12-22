import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { monthlyWindow } from "./goal-rules";
import type { CommissionRule } from "./commission-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };

async function assertAdmin(ctx: Ctx) {
  const { assertCommercialSuperAdmin } = await import("./super-admin");
  await assertCommercialSuperAdmin(ctx as any, "Só o super admin vê as comissões da equipa.");
}

async function assertFounder(ctx: Ctx) {
  const { assertCommercialFounder } = await import("./super-admin");
  await assertCommercialFounder(ctx as any, "Só o fundador altera comissões e o câmbio.");
}

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/** Comissões de toda a equipa e câmbio EUR→BRL (só admin). */
export const listCommissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const db = await admin();
    const [{ data: rows, error }, { data: settings }] = await Promise.all([
      db.from("commercial_commissions").select("user_id, kind, percent_bp, fixed_cents, currency"),
      db.from("commercial_settings").select("eur_brl_rate").eq("id", 1).maybeSingle(),
    ]);
    if (error) throw new Error("Não foi possível carregar as comissões.");
    const rules: Record<string, CommissionRule> = {};
    for (const r of rows ?? []) rules[r.user_id] = { kind: r.kind as CommissionRule["kind"], percentBp: r.percent_bp, fixedCents: r.fixed_cents, currency: r.currency as CommissionRule["currency"] };
    return { rules, eurBrlRate: Number(settings?.eur_brl_rate ?? 6) };
  });

const ruleSchema = z.object({
  userId: z.string().uuid(),
  kind: z.enum(["percent", "fixed"]),
  percentBp: z.number().int().min(0).max(10000).nullable(),
  fixedCents: z.number().int().min(0).max(100_000_000).nullable(),
  currency: z.enum(["EUR", "BRL"]),
  /** Dia a partir do qual vale. Sem data: desde o início do mês, ou da última mudança feita neste mês. */
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(d => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Data inválida.").optional(),
}).refine(r => (r.kind === "percent" ? r.percentBp !== null : r.fixedCents !== null), "Indica o valor da comissão.");

/** Guarda a comissão de uma pessoa a partir de um dia e recalcula as vendas dela desde esse dia. */
export const saveCommission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ruleSchema.parse(i))
  .handler(async ({ context, data }) => {
    await assertFounder(context as Ctx);
    const db = await admin();
    const { loadCommissionTerms } = await import("./commission-terms.server");
    const { lisbonDay, ruleOn } = await import("./commission-terms");
    const terms = await loadCommissionTerms();
    if (!terms.ready && data.startsOn) throw new Error("Falta ativar o Financeiro na base de dados.");
    const { startIso, monthKey } = monthlyWindow(new Date());
    const monthStart = `${monthKey}-01`, today = lisbonDay(new Date());
    const mine = terms.periods.filter(p => p.userId === data.userId);
    const startsOn = data.startsOn ?? mine.filter(p => p.startsOn >= monthStart && p.startsOn <= today).at(-1)?.startsOn ?? monthStart;
    const rule: CommissionRule = {
      kind: data.kind,
      percentBp: data.kind === "percent" ? data.percentBp : null,
      fixedCents: data.kind === "fixed" ? data.fixedCents : null,
      currency: data.currency,
    };
    let current: CommissionRule | null = rule;
    if (terms.ready) {
      const row = (day: string, r: CommissionRule) => ({ user_id: data.userId, starts_on: day, kind: r.kind, percent_bp: r.percentBp, fixed_cents: r.fixedCents, currency: r.currency, created_by: context.userId });
      const rows = [row(startsOn, rule)];
      // Primeira mudança com data: a taxa que a pessoa já tinha fica a valer do início do mês até à véspera.
      if (!mine.length && startsOn > monthStart) {
        const { data: old } = await db.from("commercial_commissions").select("kind, percent_bp, fixed_cents, currency").eq("user_id", data.userId).maybeSingle();
        if (old) rows.push(row(monthStart, { kind: old.kind as CommissionRule["kind"], percentBp: old.percent_bp, fixedCents: old.fixed_cents, currency: old.currency as CommissionRule["currency"] }));
      }
      const { error } = await (db as any).from("commercial_commission_rates").upsert(rows);
      if (error) throw new Error("Não foi possível guardar a comissão.");
      // A taxa "atual" (a que se grava nos leads ao fechar) é a que vale hoje, não a que só começa mais tarde.
      current = ruleOn([...mine.filter(p => p.startsOn !== startsOn), { userId: data.userId, startsOn, rule }], data.userId, today);
    }
    let updated: number | null = 0;
    if (current) {
      const { error } = await db.from("commercial_commissions").upsert({
        user_id: data.userId, kind: current.kind, percent_bp: current.percentBp, fixed_cents: current.fixedCents,
        currency: current.currency, updated_by: context.userId, updated_at: new Date().toISOString(),
      });
      if (error) throw new Error("Não foi possível guardar a comissão.");
      if (current === rule) ({ data: updated } = await db.rpc("recompute_lead_commissions", { _user: data.userId, _from: terms.ready ? `${startsOn}T00:00:00Z` : startIso }));
    }
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.set_commission", entity_type: "user", entity_id: data.userId, before: mine as any, after: { ...data, startsOn } });
    return { ok: true, recomputed: Number(updated ?? 0) };
  });

/** Apaga uma taxa com data: volta a valer a anterior. A última que resta não se apaga, só se muda. */
export const deleteCommissionPeriod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ userId: z.string().uuid(), startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(i))
  .handler(async ({ context, data }) => {
    await assertFounder(context as Ctx);
    const db = await admin();
    const { loadCommissionTerms } = await import("./commission-terms.server");
    const { lisbonDay, ruleOn } = await import("./commission-terms");
    const mine = (await loadCommissionTerms()).periods.filter(p => p.userId === data.userId);
    const left = mine.filter(p => p.startsOn !== data.startsOn);
    if (left.length === mine.length) return { ok: true };
    if (!left.length) throw new Error("É a única taxa desta pessoa. Muda-a em vez de a apagares.");
    const { error } = await (db as any).from("commercial_commission_rates").delete().eq("user_id", data.userId).eq("starts_on", data.startsOn);
    if (error) throw new Error("Não foi possível apagar a taxa.");
    const current = ruleOn(left, data.userId, lisbonDay(new Date()));
    if (current) {
      const { error: failed } = await db.from("commercial_commissions").upsert({
        user_id: data.userId, kind: current.kind, percent_bp: current.percentBp, fixed_cents: current.fixedCents,
        currency: current.currency, updated_by: context.userId, updated_at: new Date().toISOString(),
      });
      if (failed) throw new Error("A taxa foi apagada, mas a atual não ficou guardada. Guarda-a outra vez.");
    }
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.delete_commission_period", entity_type: "user", entity_id: data.userId, before: mine as any, after: left as any });
    return { ok: true };
  });

/** Câmbio EUR→BRL usado nas comissões em percentagem pagas em reais. */
export const saveEurBrlRate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ rate: z.number().positive().max(100) }).parse(i))
  .handler(async ({ context, data }) => {
    await assertFounder(context as Ctx);
    const db = await admin();
    const { error } = await db.from("commercial_settings").upsert({ id: 1, eur_brl_rate: data.rate, updated_by: context.userId, updated_at: new Date().toISOString() });
    if (error) throw new Error("Não foi possível guardar o câmbio.");
    await db.rpc("recompute_lead_commissions", { _user: null, _from: monthlyWindow(new Date()).startIso });
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.set_eur_brl_rate", entity_type: "commercial_settings", entity_id: "1", after: data });
    return { ok: true };
  });
