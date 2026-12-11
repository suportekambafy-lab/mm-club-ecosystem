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
}).refine(r => (r.kind === "percent" ? r.percentBp !== null : r.fixedCents !== null), "Indica o valor da comissão.");

/** Guarda a comissão de uma pessoa e recalcula as vendas dela deste mês. */
export const saveCommission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ruleSchema.parse(i))
  .handler(async ({ context, data }) => {
    await assertFounder(context as Ctx);
    const db = await admin();
    const { error } = await db.from("commercial_commissions").upsert({
      user_id: data.userId, kind: data.kind,
      percent_bp: data.kind === "percent" ? data.percentBp : null,
      fixed_cents: data.kind === "fixed" ? data.fixedCents : null,
      currency: data.currency, updated_by: context.userId, updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Não foi possível guardar a comissão.");
    const { data: updated } = await db.rpc("recompute_lead_commissions", { _user: data.userId, _from: monthlyWindow(new Date()).startIso });
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.set_commission", entity_type: "user", entity_id: data.userId, after: data });
    return { ok: true, recomputed: Number(updated ?? 0) };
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
