import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { monthlyGoalEurCents, monthlyWindow } from "../goal-rules";
import { goalView, type GoalView } from "./rules";

type Ctx = { supabase: SupabaseClient; userId: string; claims?: unknown };

const CACHE_MS = 30_000;
let cached: {
  key: string;
  at: number;
  value: Promise<{ revenueCents: number; sales: number }>;
} | null = null;
/** Quinze pessoas a olhar para a mesma barra fazem uma conta, não quinze. */
async function monthRevenue(key: string, startIso: string, endIso: string) {
  if (cached?.key === key && Date.now() - cached.at < CACHE_MS) return cached.value;
  const { commercialRevenue } = await import("../commercial-month.server");
  const value = commercialRevenue(startIso, endIso);
  cached = { key, at: Date.now(), value };
  value.catch(() => {
    cached = null;
  });
  return value;
}

/**
 * Meta do mês para a barra do escritório. Toda a equipa recebe a percentagem;
 * os euros e o número de vendas só seguem na resposta de quem tem acesso total.
 */
export const officeGoal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GoalView> => {
    const ctx = context as unknown as Ctx;
    const { assertSalesReader, hasFullAccessClaims } = await import("../super-admin");
    await assertSalesReader(ctx, "Só a equipa vê o escritório.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const now = new Date(),
      month = monthlyWindow(now);
    const [{ revenueCents, sales }, goal] = await Promise.all([
      monthRevenue(month.monthKey, month.startIso, month.endIso),
      db
        .from("commercial_goals")
        .select("revenue_goal_cents")
        .eq("month_key", month.monthKey)
        .maybeSingle(),
    ]);
    const { data: team } = await ctx.supabase.rpc("has_commercial_access", {
      _user_id: ctx.userId,
    });
    return goalView({
      revenueCents,
      sales,
      baseGoalCents: Number(goal.data?.revenue_goal_cents ?? monthlyGoalEurCents(month.monthKey)),
      daysLeft: Math.ceil((Date.parse(month.endIso) - now.getTime()) / 86_400_000),
      full: team === true && hasFullAccessClaims(ctx.claims),
    });
  });
