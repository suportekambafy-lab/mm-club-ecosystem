import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { groupAbandoned, type Attempt, type Paid } from "./recovery-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };
/** Recuperar checkouts mostra compradores e valores: só o super admin. */
async function assertCommercial(ctx: Ctx) {
  // Acesso total ao Comercial, ou o cargo Webinar: a página também está no CRM do Webinar (Victor, 16/12/2026).
  const { assertWebinarAccess } = await import("./super-admin");
  await assertWebinarAccess(ctx);
}

/**
 * Toda a gente que já comprou, para sair da lista: vendas pagas no MMpay (Viva, Klarna e links
 * do Stripe entram todos em mmpay_payments) desde sempre, leads com venda fechada no Comercial e
 * pagamentos do checkout do site (billing_payments, ligados à conta com o mesmo email).
 */
async function loadBuyers(db: any, attempts: Attempt[]): Promise<Paid[]> {
  const out: Paid[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("mmpay_payments").select("email, phone").or("status.eq.paid,paid_at.not.is.null").order("id").range(from, from + 999);
    if (error) throw new Error("Não foi possível carregar as vendas.");
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const { data: closed } = await db.from("leads").select("email, whatsapp").eq("status", "fechou").limit(10000);
  for (const l of closed ?? []) out.push({ email: l.email, phone: l.whatsapp });

  const emails = new Set(attempts.map(a => (a.email ?? "").trim().toLowerCase()).filter(Boolean));
  if (emails.size) {
    const users = new Map<string, string>();
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) break;
      for (const u of data?.users ?? []) { const e = (u.email ?? "").trim().toLowerCase(); if (emails.has(e)) users.set(u.id, e); }
      if ((data?.users ?? []).length < 1000) break;
    }
    if (users.size) {
      const { data: billed } = await db.from("billing_payments").select("user_id").in("user_id", [...users.keys()]).not("paid_at", "is", null);
      for (const b of billed ?? []) out.push({ email: users.get(b.user_id) });
    }
  }
  return out;
}

/** Checkouts MMpay abandonados dos últimos dias, para ligar. Não envia nada a ninguém. */
export const listAbandonedCheckouts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ days: z.number().int().min(1).max(60) }).parse(d))
  .handler(async ({ context, data }) => {
    await assertCommercial(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();
    const attempts = await db.from("mmpay_payments").select("email, name, phone, amount_cents, created_at, status, mmpay_links(title)").neq("status", "paid").is("paid_at", null).gte("created_at", since).order("created_at", { ascending: false }).limit(5000);
    if (attempts.error) throw new Error("Não foi possível carregar os checkouts.");
    const rows: Attempt[] = (attempts.data ?? []).map((r: any) => ({ email: r.email, name: r.name, phone: r.phone, amount_cents: r.amount_cents, created_at: r.created_at, status: r.status, title: r.mmpay_links?.title ?? null }));
    const paid = await loadBuyers(db, rows);
    const contacts = groupAbandoned(rows, paid, new Date());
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
