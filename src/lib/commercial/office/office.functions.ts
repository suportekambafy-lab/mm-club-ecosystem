import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { monthlyGoalEurCents, monthlyWindow } from "../goal-rules";
import { officeFacts, recentTalk, talkSchema } from "./claude";
import type { RosterRow } from "./roster";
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

async function goalFor(ctx: Ctx): Promise<GoalView> {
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
}

/**
 * Meta do mês para a barra do escritório. Toda a equipa recebe a percentagem;
 * os euros e o número de vendas só seguem na resposta de quem tem acesso total.
 */
export const officeGoal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GoalView> => {
    const ctx = context as unknown as Ctx;
    return goalFor(ctx);
  });

/**
 * Servidores que ajudam dois navegadores a encontrarem-se. O TURN da Cloudflare faz falta em redes de
 * empresa e em algum 4G; sem as chaves dele fica o STUN, que chega para a maioria das casas.
 */
export const officeIce = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ iceServers: IceServer[] }> => {
    const stun: IceServer[] = [
      { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] },
    ];
    const { data: member } = await (context as unknown as Ctx).supabase.rpc("office_can_enter", {
      _zone: "geral",
    });
    if (member !== true) throw new Error("Só a equipa usa a voz do escritório.");
    const id = process.env.CLOUDFLARE_TURN_KEY_ID,
      token = process.env.CLOUDFLARE_TURN_API_TOKEN;
    if (!id || !token) return { iceServers: stun };
    try {
      const res = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ttl: 86_400 }),
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!res.ok) throw new Error(String(res.status));
      const { iceServers } = (await res.json()) as { iceServers: IceServer[] };
      // Os navegadores bloqueiam a porta 53: esses endereços só atrasavam a ligação.
      const usable = (iceServers ?? [])
        .map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) }))
        .filter((s) => s.urls.length);
      if (!usable.length) throw new Error("resposta sem servidores");
      return { iceServers: usable };
    } catch (err) {
      console.error("[office] TURN indisponível:", (err as Error).message);
      return { iceServers: stun };
    }
  });
/** Regista se a voz ligou ou porque falhou: só tipos de caminho, nunca nomes nem endereços. */
export const officeVoiceReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        ok: z.boolean(),
        tries: z.number().int().max(1000),
        answered: z.boolean(),
        ice: z.string().max(20),
        mine: z.string().max(80),
        theirs: z.string().max(80),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    console[data.ok ? "log" : "warn"]("[office-voz]", JSON.stringify(data));
    return { ok: true };
  });
const ASKS_PER_WINDOW = 30,
  ASK_WINDOW_MS = 10 * 60_000;
const asks = new Map<string, number[]>();
/** Trava quem carregar sem parar: cada resposta custa dinheiro. O teto a sério é o limite de gastos da conta. */
function tooMany(userId: string, now = Date.now()) {
  const recent = (asks.get(userId) ?? []).filter((t) => t > now - ASK_WINDOW_MS);
  if (recent.length >= ASKS_PER_WINDOW) return true;
  asks.set(userId, [...recent, now]);
  return false;
}
/** Conversa com o Claude do escritório. Vê o mesmo que quem pergunta vê, e nada fica guardado. */
export const officeAskClaude = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => talkSchema.parse(d))
  .handler(async ({ context, data }): Promise<{ text: string } | { error: string }> => {
    const ctx = context as unknown as Ctx;
    // As funções da base respondem com a conta de quem pergunta: quem não é da equipa não passa daqui.
    const { data: roster, error } = await ctx.supabase.rpc("office_roster");
    if (error || !roster) throw new Error("Só a equipa fala com o Claude do escritório.");
    if (tooMany(ctx.userId))
      return { error: "Fizeste muitas perguntas seguidas. Volta daqui a uns minutos." };
    const now = new Date();
    const [goal, calls] = await Promise.all([
      goalFor(ctx).catch(() => null),
      ctx.supabase
        .from("leads")
        .select("nome, call_scheduled_at")
        .eq("responsavel_id", ctx.userId)
        .eq("status", "call_marcada")
        .gte("call_scheduled_at", now.toISOString())
        .order("call_scheduled_at", { ascending: true })
        .limit(15),
    ]);
    const { askClaude, ClaudeError } = await import("./claude.server");
    const facts = officeFacts({
      me: ctx.userId,
      now,
      people: (roster as { people: RosterRow[] }).people,
      goal,
      calls: calls.error ? null : calls.data,
    });
    try {
      return { text: await askClaude(recentTalk(data.messages), facts) };
    } catch (e) {
      if (e instanceof ClaudeError) return { error: e.message };
      throw e;
    }
  });
type IceServer = { urls: string | string[]; username?: string; credential?: string };
