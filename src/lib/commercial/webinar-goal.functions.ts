import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { monthlyWindow } from "./goal-rules";

/**
 * Meta do mês do /webinar, separada da meta do Comercial (pedido do victor, 18/12/2026: "meta do painel do
 * webinar deve ser diferente do comercial"). O Comercial continua com commercial_goals; o Webinar guarda a sua
 * num ficheiro JSON privado no Storage ({ "AAAA-MM": cêntimos }), para não precisar de migração.
 * Mês sem meta própria = 0 (o banner mostra "Sem meta definida" e o botão para a definir).
 */
const BUCKET = "app-settings";
const FILE = "webinar-goals.json";

type Goals = Record<string, number>;
type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

let bucketReady = false;
async function ensureBucket(db: Admin) {
  if (bucketReady) return;
  const { data } = await db.storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await db.storage.createBucket(BUCKET, { public: false });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

export async function readGoals(db: Admin): Promise<Goals> {
  await ensureBucket(db);
  const { data, error } = await db.storage.from(BUCKET).download(FILE);
  if (error || !data) return {};
  try {
    const parsed = JSON.parse(await data.text()) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number.isInteger(v) && (v as number) >= 0)) as Goals;
  } catch { return {}; }
}

const monthKey = z.string().regex(/^\d{4}-\d{2}$/);

export const getWebinarGoal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ monthKey: monthKey.optional() }).parse(i ?? {}))
  .handler(async ({ context, data }) => {
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const key = data.monthKey ?? monthlyWindow(new Date()).monthKey;
    const goals = await readGoals(supabaseAdmin);
    return { monthKey: key, goalCents: goals[key] ?? 0, isSet: key in goals };
  });

export const saveWebinarGoal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ monthKey, goalCents: z.number().int().min(0).max(1_000_000_000) }).parse(i))
  .handler(async ({ context, data }) => {
    const { assertWebinarAccess } = await import("./super-admin");
    await assertWebinarAccess(context, "Sem permissão para mudar a meta.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const goals = await readGoals(db);
    const before = goals[data.monthKey] ?? null;
    goals[data.monthKey] = data.goalCents;
    const body = new Blob([JSON.stringify(goals, null, 2)], { type: "application/json" });
    const { error } = await db.storage.from(BUCKET).upload(FILE, body, { upsert: true, contentType: "application/json", cacheControl: "0" });
    if (error) throw new Error("Não foi possível guardar a meta.");
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "webinar.set_goal", entity_type: "webinar_goal", entity_id: data.monthKey, before: { goalCents: before }, after: { goalCents: data.goalCents } });
    return { ok: true };
  });
