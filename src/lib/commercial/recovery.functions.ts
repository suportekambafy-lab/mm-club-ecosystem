import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { groupAbandoned, type Attempt, type Paid } from "./recovery-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };
/** Recuperar checkouts mostra compradores e valores: só o super admin. */
async function assertCommercial(ctx: Ctx) {
  const { assertCommercialSuperAdmin } = await import("./super-admin");
  await assertCommercialSuperAdmin(ctx);
}

/** Checkouts MMpay abandonados dos últimos dias, para ligar. Não envia nada a ninguém. */
export const listAbandonedCheckouts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ days: z.number().int().min(1).max(60) }).parse(d))
  .handler(async ({ context, data }) => {
    await assertCommercial(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();
    const paidSince = new Date(Date.now() - (data.days + 60) * 86_400_000).toISOString();
    const [attempts, paid] = await Promise.all([
      db.from("mmpay_payments").select("email, name, phone, amount_cents, created_at, status, mmpay_links(title)").neq("status", "paid").gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
      db.from("mmpay_payments").select("email, created_at").eq("status", "paid").gte("created_at", paidSince).limit(10000),
    ]);
    if (attempts.error || paid.error) throw new Error("Não foi possível carregar os checkouts.");
    const rows: Attempt[] = (attempts.data ?? []).map((r: any) => ({ email: r.email, name: r.name, phone: r.phone, amount_cents: r.amount_cents, created_at: r.created_at, status: r.status, title: r.mmpay_links?.title ?? null }));
    const contacts = groupAbandoned(rows, (paid.data ?? []) as Paid[], new Date());
    const emails = contacts.map(c => c.email);
    const [{ data: recovery }, { data: leads }] = emails.length ? await Promise.all([
      db.from("checkout_recovery").select("email, outcome, note, contacted_by, contacted_at").in("email", emails),
      db.from("leads").select("id, email, responsavel, status").in("email", emails),
    ]) : [{ data: [] }, { data: [] }];
    const staffIds = [...new Set((recovery ?? []).map((r: any) => r.contacted_by))];
    const { data: staff } = staffIds.length ? await db.from("profiles").select("id, display_name").in("id", staffIds) : { data: [] as any[] };
    return contacts.map(c => {
      const rec = (recovery ?? []).find((r: any) => r.email === c.email) as any;
      const lead = (leads ?? []).find((l: any) => (l.email ?? "").trim().toLowerCase() === c.email) as any;
      return {
        ...c,
        lead: lead ? { id: lead.id as string, responsavel: lead.responsavel as string | null, status: lead.status as string } : null,
        recovery: rec ? { outcome: rec.outcome as string, note: rec.note as string | null, at: rec.contacted_at as string, by: (staff ?? []).find((s: any) => s.id === rec.contacted_by)?.display_name ?? "Equipa" } : null,
      };
    });
  });

export const markCheckoutRecovery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().trim().toLowerCase().email().max(200), outcome: z.enum(["contactado", "nao_atendeu", "vai_comprar", "sem_interesse"]), note: z.string().trim().max(500).optional() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertCommercial(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { error } = await db.from("checkout_recovery").upsert({ email: data.email, outcome: data.outcome, note: data.note || null, contacted_by: context.userId, contacted_at: new Date().toISOString() });
    if (error) throw new Error("Não foi possível guardar.");
    return { ok: true };
  });
