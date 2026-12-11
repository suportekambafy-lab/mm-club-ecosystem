import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dayWindow } from "./goal-rules";
import { callTotals } from "./performance-rules";
import { CONTACT_ACTION, DAY_CLOSED_ACTION, answeredOutcome, canCloseDay, lisbonDayOf } from "./day-close-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };
async function setup(context: Ctx) {
  const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
  if (error || allowed !== true) throw new Error("Sem permissão.");
  const { hasFullAccessClaims } = await import("./super-admin");
  const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
  return { db, full: hasFullAccessClaims(context.claims) };
}
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const windowOf = (day: string) => { const w = dayWindow(new Date(`${day}T12:00:00Z`)); return { from: w.startIso, to: w.endIso }; };

type Person = { id: string; name: string; role: "sdr" | "closer" };
async function teamPeople(db: any, only?: string): Promise<Person[]> {
  let q = db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]);
  if (only) q = q.eq("user_id", only);
  const { data: roles, error } = await q;
  if (error) throw new Error("Não foi possível carregar a equipa.");
  const ids = [...new Set(((roles ?? []) as { user_id: string }[]).map(r => r.user_id))];
  const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
  const name = (id: string) => ((profiles ?? []) as { id: string; display_name: string | null }[]).find(p => p.id === id)?.display_name ?? "Membro";
  return ((roles ?? []) as { user_id: string; role: "sdr" | "closer" }[]).map(r => ({ id: r.user_id, name: name(r.user_id), role: r.role })).sort((a, b) => a.name.localeCompare(b.name, "pt"));
}

async function dayRows(db: any, day: string, people: Person[]) {
  const { from, to } = windowOf(day);
  const ids = people.map(p => p.id);
  if (!ids.length) return [];
  const [contacts, closed, booked, calls, sales] = await Promise.all([
    db.from("admin_action_log").select("actor_id, after").eq("action", CONTACT_ACTION).in("actor_id", ids).gte("created_at", from).lt("created_at", to).limit(5000),
    db.from("admin_action_log").select("actor_id, created_at, after").eq("action", DAY_CLOSED_ACTION).in("actor_id", ids).gte("created_at", from).lt("created_at", new Date(Date.parse(to) + 6 * 3600_000).toISOString()).limit(500),
    db.from("leads").select("call_scheduled_by").in("call_scheduled_by", ids).gte("call_booked_at", from).lt("call_booked_at", to).limit(5000),
    db.from("leads").select("responsavel_id, call_outcome, status, call_scheduled_at").in("responsavel_id", ids).gte("call_scheduled_at", from).lt("call_scheduled_at", to).limit(5000),
    db.from("leads").select("sale_closed_by").eq("status", "fechou").in("sale_closed_by", ids).gte("sale_closed_at", from).lt("sale_closed_at", to).limit(5000),
  ]);
  if (contacts.error || closed.error || booked.error || calls.error || sales.error) throw new Error("Não foi possível carregar o fecho do dia.");
  return people.map(p => {
    const mine = ((contacts.data ?? []) as { actor_id: string; after: { outcome?: unknown } | null }[]).filter(c => c.actor_id === p.id);
    const confirmed = ((closed.data ?? []) as { actor_id: string; created_at: string; after: { day?: unknown } | null }[]).find(c => c.actor_id === p.id && c.after?.day === day);
    const dayCalls = callTotals(((calls.data ?? []) as { responsavel_id: string; call_outcome: string | null; status: string; call_scheduled_at: string }[]).filter(c => c.responsavel_id === p.id));
    return {
      ...p,
      confirmedAt: confirmed?.created_at ?? null,
      contacts: mine.length,
      answered: mine.filter(c => answeredOutcome(c.after?.outcome)).length,
      booked: ((booked.data ?? []) as { call_scheduled_by: string }[]).filter(b => b.call_scheduled_by === p.id).length,
      calls: { calls: dayCalls.calls, held: dayCalls.held, noShow: dayCalls.noShow, pending: dayCalls.pending, upcoming: dayCalls.upcoming },
      sales: ((sales.data ?? []) as { sale_closed_by: string }[]).filter(s => s.sale_closed_by === p.id).length,
    };
  });
}

/** Fecho do dia: quem tem acesso total vê a equipa toda; cada pessoa da equipa vê só a sua linha. */
export const dayCloseStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ day: DAY }).parse(d))
  .handler(async ({ context, data }) => {
    const { db, full } = await setup(context as Ctx);
    const people = await teamPeople(db, full ? undefined : context.userId);
    return { day: data.day, team: full, rows: await dayRows(db, data.day, people) };
  });

/** "Fechei o meu dia": fica registado uma vez por dia. O closer só fecha com as calls de hoje todas com resultado. */
export const closeMyDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { db } = await setup(context as Ctx);
    const day = lisbonDayOf(new Date());
    const [me] = await dayRows(db, day, await teamPeople(db, context.userId));
    if (!me) throw new Error("O fecho do dia é para SDR e closers.");
    if (me.confirmedAt) return { ok: true, day, already: true };
    const check = canCloseDay(me.role, me.calls);
    if (!check.ok) throw new Error(check.reason ?? "Ainda não dá para fechar o dia.");
    const { error } = await db.from("admin_action_log").insert({ actor_id: context.userId, action: DAY_CLOSED_ACTION, entity_type: "commercial_day", entity_id: day, after: { day, role: me.role, contacts: me.contacts, answered: me.answered, booked: me.booked, calls: me.calls, sales: me.sales } });
    if (error) throw new Error("Não foi possível fechar o dia.");
    return { ok: true, day, already: false };
  });

/** Contactos registados num período: a equipa toda para quem tem acesso total, os próprios para os outros. */
export const contactStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data }) => {
    const { db, full } = await setup(context as Ctx);
    let q = db.from("admin_action_log").select("after").eq("action", CONTACT_ACTION).gte("created_at", data.fromIso).lt("created_at", data.toIso).limit(10000);
    if (!full) q = q.eq("actor_id", context.userId);
    const { data: rows, error } = await q;
    if (error) throw new Error("Não foi possível carregar os contactos.");
    const list = (rows ?? []) as { after: { outcome?: unknown } | null }[];
    return { contacts: list.length, answered: list.filter(r => answeredOutcome(r.after?.outcome)).length };
  });
