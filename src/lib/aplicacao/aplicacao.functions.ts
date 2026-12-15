import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { classificar } from "./config";
import { leadSchema } from "./validation";
import { contactOutcomeStatusPatch, leadUpdateSchema } from "./sale-rules";
import { canScheduleCall } from "./lead-presentation";
import { normEmail, normPhone } from "./duplicate-rules";
import { findPaidSaleForLead } from "./lead-paid-sale";
import { CALL_CHECK_DELAY_MS, CALL_CHECK_WINDOW_MS, needsCallCheck } from "./call-rules";

async function notifyNewLead(leadId: string) {
  const { notifyStaffNewLead } = await import("@/lib/commercial/staff-push.server");
  await notifyStaffNewLead(leadId);
}

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/** Público: guarda o lead parcial ou final. O id funciona como chave da sessão. */
export const saveLead = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => leadSchema.parse(i))
  .handler(async ({ data }) => {
    const db = await admin();
    const { id, final, ...fields } = data;
    const row: Record<string, unknown> = { ...fields, updated_at: new Date().toISOString() };
    if (final) {
      row.classificacao = classificar(fields as Record<string, string | undefined>);
      row.status = "novo";
    }
    if (final) {
      // Não duplicar: se já existe aplicação completa com o mesmo email/telemóvel, atualiza essa.
      const email = normEmail(fields.email as string | null);
      const phone = normPhone(fields.whatsapp as string | null);
      const ors = [email && `email.ilike.${email}`, phone && `whatsapp.like.%${phone}`].filter(Boolean).join(",");
      if (ors) {
        const { data: cands } = await db.from("leads").select("id, email, whatsapp, status, created_at")
          .neq("status", "incompleto").or(ors).order("created_at", { ascending: true }).limit(20);
        const orig = (cands ?? []).find((c) => c.id !== id && ((email && normEmail(c.email) === email) || (phone && normPhone(c.whatsapp) === phone)));
        if (orig) {
          delete row.status;
          const { data: cur } = await db.from("leads").select("submission_count").eq("id", orig.id).maybeSingle();
          row.submission_count = ((cur?.submission_count as number | undefined) ?? 1) + 1;
          const { error } = await db.from("leads").update(row as never).eq("id", orig.id);
          if (error) throw new Error("Não foi possível guardar.");
          if (id) await db.from("leads").delete().eq("id", id).eq("status", "incompleto");
          return { id: orig.id as string, classificacao: (row.classificacao as string) ?? null };
        }
      }
    }
    if (id) {
      const { data: ex } = await db.from("leads").select("id, status").eq("id", id).maybeSingle();
      if (ex) {
        if (!final && ex.status !== "incompleto") delete row.status;
        if (final && ex.status === "incompleto") {
          // Passagem de incompleto para novo feita de forma atómica: só um pedido avisa a equipa.
          const { data: became, error } = await db.from("leads").update(row as never).eq("id", id).eq("status", "incompleto").select("id");
          if (error) throw new Error("Não foi possível guardar.");
          if (became?.length) await notifyNewLead(id);
          else {
            const { error: e2 } = await db.from("leads").update(row as never).eq("id", id);
            if (e2) throw new Error("Não foi possível guardar.");
          }
          return { id, classificacao: (row.classificacao as string) ?? null };
        }
        const { error } = await db.from("leads").update(row as never).eq("id", id);
        if (error) throw new Error("Não foi possível guardar.");
        return { id, classificacao: (row.classificacao as string) ?? null };
      }
    }
    const { data: ins, error } = await db.from("leads").insert({ ...row, status: final ? "novo" : "incompleto" } as never).select("id").single();
    if (error) throw new Error("Não foi possível guardar.");
    if (final) await notifyNewLead(ins.id as string);
    return { id: ins.id as string, classificacao: (row.classificacao as string) ?? null };
  });

// ---------- Admin ----------
async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
}

async function assertCommercial(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (error || !data) throw new Error("Forbidden");
}

export const listApplicationNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const { data: roleRows } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (!canScheduleCall((roleRows ?? []).map((r: { role: string }) => r.role))) return [];
    const { data, error } = await context.supabase.from("leads")
      .select("id, nome, classificacao").not("classificacao", "is", null)
      .order("updated_at", { ascending: false }).limit(2000);
    if (error) throw new Error("Não foi possível consultar as aplicações.");
    return data ?? [];
  });

export const listLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const since = new Date(Date.now() - 90 * 86400_000).toISOString();
    const db = await admin();
    const [{ data: leads }, { data: ag }, { data: cfg }, { data: roleRows }] = await Promise.all([
      context.supabase.from("leads").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(2000),
      context.supabase.from("agendamentos").select("lead_id, data_hora"),
      context.supabase.from("aplicacao_settings").select("slots, blocked_days").eq("id", 1).maybeSingle(),
      db.from("user_roles").select("user_id, role").in("role", ["admin", "sdr", "closer"]),
    ]);
    const myRoles = (roleRows ?? []).filter(r => r.user_id === context.userId).map(r => r.role as string);
    const { hasFullAccessClaims } = await import("@/lib/commercial/super-admin");
    const { visibleLeadsFor } = await import("@/lib/commercial/lead-visibility");
    const superAdmin = hasFullAccessClaims((context as { claims?: unknown }).claims);
    // Super admin vê tudo; SDR vê os leads livres e os seus; closer (e outros admins) só os seus.
    // Valores e comissões de vendas de outros colegas nunca saem do servidor.
    const { leads: visibleLeads, closerOnly } = visibleLeadsFor(leads ?? [], { userId: context.userId, roles: myRoles, superAdmin });
    const visibleIds = new Set(visibleLeads.map(l => l.id));
    const closerIds = [...new Set((roleRows ?? []).filter(r => r.role === "closer").map(r => r.user_id))];
    const { data: closerProfiles } = closerIds.length ? await db.from("profiles").select("id, display_name").in("id", closerIds) : { data: [] };
    const closers = (closerProfiles ?? []).map(p => ({ id: p.id, name: p.display_name ?? "Closer" })).sort((a, b) => a.name.localeCompare(b.name));
    // Links MMpay enviados a partir de cada lead (o mais recente): alimenta a etapa "Proposta enviada" e o valor do negócio.
    const { data: refRows } = await db.from("mmpay_lead_refs").select("lead_id, created_at, mmpay_links(title, custom_amount_cents, total_amount_cents)").gte("created_at", since).order("created_at", { ascending: false }).limit(3000);
    const proposals: Record<string, { amountCents: number | null; title: string; createdAt: string }> = {};
    for (const r of (refRows ?? []) as any[]) {
      if (!visibleIds.has(r.lead_id) || proposals[r.lead_id]) continue;
      proposals[r.lead_id] = { amountCents: r.mmpay_links?.total_amount_cents ?? r.mmpay_links?.custom_amount_cents ?? null, title: r.mmpay_links?.title ?? "Link MMpay", createdAt: r.created_at };
    }
    // Pagamentos MMpay de leads ainda abertos (pelo email), feitos depois de o lead entrar.
    // Só os do Comercial (link de closer ou marcados em "Ver vendas") põem o lead na coluna "Sinal";
    // uma compra direta (lives, link genérico) aparece apenas como nota no cartão.
    const openLeads = visibleLeads.filter(l => l.status !== "fechou" && l.status !== "perdido" && l.status !== "incompleto" && l.email);
    const payments: Record<string, { amountCents: number; paidAt: string; commercial: boolean }> = {};
    if (openLeads.length) {
      const { data: paidRows } = await db.from("mmpay_payments").select("id, email, amount_cents, paid_at, sale_channel").eq("status", "paid").gte("paid_at", since).order("paid_at", { ascending: false }).limit(3000);
      const usedByLead = new Set((leads ?? []).map(l => (l as { sale_payment_id?: string | null }).sale_payment_id).filter(Boolean));
      const byEmail = new Map<string, { amountCents: number; paidAt: string; commercial: boolean }[]>();
      for (const p of (paidRows ?? []) as { id: string; email: string | null; amount_cents: number; paid_at: string; sale_channel: string | null }[]) {
        const e = normEmail(p.email);
        if (!e || usedByLead.has(p.id)) continue;
        const list = byEmail.get(e) ?? [];
        list.push({ amountCents: p.amount_cents, paidAt: p.paid_at, commercial: p.sale_channel === "closer" });
        byEmail.set(e, list);
      }
      for (const l of openLeads) {
        const after = (byEmail.get(normEmail(l.email)) ?? []).filter(p => p.paidAt >= String(l.created_at));
        const hit = after.find(p => p.commercial) ?? after[0];
        if (hit) payments[l.id] = hit;
      }
    }
    const { isRestrictedCloser } = await import("@/lib/commercial/closer-rules");
    const restrictedCloser = isRestrictedCloser(myRoles, superAdmin);
    return { leads: visibleLeads, agendamentos: (ag ?? []).filter(a => !closerOnly || visibleIds.has(a.lead_id)), settings: cfg, me: context.userId, myRoles, restrictedCloser, closers, proposals, payments };
  });

/**
 * "+ Novo lead": lead criado à mão pela equipa (indicação, contacto direto), como no CRM de referência.
 * Entra em "Novo lead" sem dono; criado por um closer fica logo com ele, porque o closer só vê os seus.
 */
export const createManualLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    nome: z.string().trim().min(2).max(120),
    whatsapp: z.string().trim().min(6).max(30).regex(/^[+\d][\d\s().-]+$/, "Telefone inválido."),
    email: z.string().trim().toLowerCase().email().max(200).nullable(),
    instagram: z.string().trim().max(80).nullable(),
  }).strict().parse(i))
  .handler(async ({ context, data }) => {
    await assertCommercial(context);
    const db = await admin();
    const { hasFullAccessClaims } = await import("@/lib/commercial/super-admin");
    const { data: roleRows } = await db.from("user_roles").select("role").eq("user_id", context.userId);
    const roles = ((roleRows ?? []) as { role: string }[]).map(r => String(r.role));
    const { isRestrictedCloser, CLOSER_ONLY_MESSAGE } = await import("@/lib/commercial/closer-rules");
    if (isRestrictedCloser(roles, hasFullAccessClaims((context as { claims?: unknown }).claims))) throw new Error(CLOSER_ONLY_MESSAGE);
    const keep = !hasFullAccessClaims((context as { claims?: unknown }).claims) && !roles.includes("sdr");
    const row: Record<string, unknown> = { nome: data.nome, whatsapp: data.whatsapp, email: data.email, instagram: data.instagram, status: "novo", utm_source: "manual" };
    if (keep) {
      const { data: p } = await db.from("profiles").select("display_name").eq("id", context.userId).maybeSingle();
      row.status = "em_contato"; row.responsavel_id = context.userId; row.responsavel = p?.display_name ?? "Equipa";
    }
    const { data: created, error } = await db.from("leads").insert(row as never).select("id").single();
    if (error || !created) throw new Error("Não foi possível criar o lead.");
    await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.create_lead", entity_type: "lead", entity_id: created.id, after: { source: "manual" } } as never).then(() => null, () => null);
    return { id: created.id as string };
  });

export const updateLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => leadUpdateSchema.parse(i))
  .handler(async ({ context, data }) => {
    await assertCommercial(context);
    const db = await admin();
    const { data: lead } = await db.from("leads").select("responsavel_id, status, sale_closed_by, sale_closed_at, call_scheduled_by, call_scheduled_at, call_booked_at, call_outcome, sale_payment_id, sale_amount_cents").eq("id", data.id).maybeSingle();
    if (!lead) throw new Error("Lead não encontrado.");
    // Closer só regista a call e fecha a venda; ninguém tira um lead de "Call marcada" sem o resultado da call (victor, 15/12).
    const { isRestrictedCloser, statusChangeProblem, CLOSER_ONLY_MESSAGE } = await import("@/lib/commercial/closer-rules");
    const { hasFullAccessClaims: fullAccess } = await import("@/lib/commercial/super-admin");
    const { data: myRoleRows } = await db.from("user_roles").select("role").eq("user_id", context.userId);
    const restrictedCloser = isRestrictedCloser(((myRoleRows ?? []) as { role: string }[]).map(r => String(r.role)), fullAccess((context as { claims?: unknown }).claims));
    if (restrictedCloser && data.assumir) throw new Error(CLOSER_ONLY_MESSAGE);
    // Quem assume um lead novo passa-o logo para "Em contacto" (pedido do victor, 11/12).
    const effectiveStatus = data.status ?? contactOutcomeStatusPatch(lead.status, data.contactOutcome) ?? (data.assumir && lead.status === "novo" ? "em_contato" : undefined);
    const statusProblem = statusChangeProblem(lead, effectiveStatus, { restrictedCloser });
    if (statusProblem) throw new Error(statusProblem);
    const reschedulingOwnCall = data.status === "call_marcada" && lead.status === "call_marcada" && lead.call_scheduled_by === context.userId;
    if (lead.responsavel_id && lead.responsavel_id !== context.userId && !reschedulingOwnCall)
      throw new Error("Este lead já foi assumido por outra pessoa.");
    let closerProfileName: string | null = null;
    if (data.status === "call_marcada") {
      if (!data.closerId) throw new Error("Escolhe um closer válido.");
      const { data: roles } = await db.from("user_roles").select("user_id, role").in("user_id", [context.userId, data.closerId]);
      const mine = (roles ?? []).filter(r => r.user_id === context.userId).map(r => r.role as string);
      if (!mine.includes("admin") && !mine.includes("sdr")) throw new Error("Só o SDR pode marcar calls.");
      if (!(roles ?? []).some(r => r.user_id === data.closerId && r.role === "closer")) throw new Error("Escolhe um closer válido.");
      const { data: cp } = await db.from("profiles").select("display_name").eq("id", data.closerId).maybeSingle();
      closerProfileName = cp?.display_name ?? "Closer";
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (effectiveStatus) patch.status = effectiveStatus;
    if (data.contactOutcome) {
      patch.contact_outcome = data.contactOutcome;
      patch.last_contact_at = new Date().toISOString();
    }
    if (data.status === "call_marcada") {
      if (!data.callScheduledAt || Date.parse(data.callScheduledAt) <= Date.now()) throw new Error("Escolhe uma data e hora futuras.");
      patch.call_scheduled_at = data.callScheduledAt;
      patch.call_scheduled_by = context.userId;
      if (lead.status !== "call_marcada") patch.call_booked_at = new Date().toISOString();
      patch.responsavel_id = data.closerId;
      patch.responsavel = closerProfileName;
    } else if (effectiveStatus) patch.call_scheduled_at = null;
    if (data.status === "perdido") patch.lost_reason = data.lostReason ?? null;
    else if (effectiveStatus) patch.lost_reason = null;
    if (data.status === "fechou" && lead.call_booked_at && !lead.call_outcome) {
      patch.call_outcome = "realizada";
      patch.call_outcome_at = new Date().toISOString();
      patch.call_outcome_by = context.userId;
    }
    let paidSale: Awaited<ReturnType<typeof findPaidSaleForLead>> = null;
    if (data.status === "fechou" && !lead.sale_payment_id) {
      const { data: contact } = await db.from("leads").select("id, email, whatsapp").eq("id", data.id).maybeSingle();
      paidSale = contact ? await findPaidSaleForLead(db, contact) : null;
    }
    if (data.status === "fechou") {
      // Venda já paga (MMpay): usa o valor pago e liga o lead ao pagamento, para não contar duas vezes.
      patch.sale_amount_cents = paidSale ? paidSale.amountCents : lead.sale_payment_id ? lead.sale_amount_cents : data.saleAmountCents;
      if (paidSale) patch.sale_payment_id = paidSale.id;
      patch.sale_closed_by = lead.status === "fechou" && lead.sale_closed_by ? lead.sale_closed_by : context.userId;
      patch.sale_closed_at = lead.status === "fechou" && lead.sale_closed_at ? lead.sale_closed_at : new Date().toISOString();
    }
    if (data.assumir || (data.status === "fechou" && !lead.responsavel_id)) {
      const { data: p } = await db.from("profiles").select("display_name").eq("id", context.userId).maybeSingle();
      patch.responsavel = p?.display_name ?? "Equipa";
      patch.responsavel_id = context.userId;
    }
    let q = db.from("leads").update(patch as never).eq("id", data.id);
    q = reschedulingOwnCall ? q.eq("call_scheduled_by", context.userId) : lead.responsavel_id ? q.eq("responsavel_id", lead.responsavel_id) : q.is("responsavel_id", null);
    const { data: updated, error } = await q.select("*").maybeSingle();
    if (error) throw new Error("Não foi possível atualizar.");
    if (!updated) throw new Error("O lead não foi atualizado. Volta a abrir a aplicação.");
    if (effectiveStatus && (effectiveStatus !== lead.status || patch.call_scheduled_at !== undefined)) {
      // Quem mudou o estado (e a data da call que havia antes) fica registado. Falhar aqui não trava o lead.
      await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.status_change", entity_type: "lead", entity_id: data.id,
        before: { status: lead.status, call_scheduled_at: lead.call_scheduled_at ?? null, responsavel_id: lead.responsavel_id ?? null },
        after: { status: effectiveStatus, call_scheduled_at: (patch.call_scheduled_at as string | null | undefined) ?? null, responsavel_id: (patch.responsavel_id as string | undefined) ?? lead.responsavel_id ?? null } } as never).then(() => null, () => null);
    }
    if (data.contactOutcome) {
      // Cada contacto registado fica no histórico, para contar ligações por pessoa e por dia. Falhar aqui não trava o lead.
      await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.contact", entity_type: "lead", entity_id: data.id, after: { outcome: data.contactOutcome } } as never).then(() => null, () => null);
    }
    if (paidSale) {
      // O pagamento passa a apontar para este lead (e para quem fechou, se ainda não tinha vendedor).
      await db.from("mmpay_payments").update((paidSale.sellerId ? { lead_id: data.id } : { lead_id: data.id, seller_id: context.userId, sale_channel: "closer" }) as never).eq("id", paidSale.id);
    }
    let closerName: string | null = null;
    if (data.status === "fechou") {
      const { data: p } = await db.from("profiles").select("display_name").eq("id", context.userId).maybeSingle();
      closerName = p?.display_name ?? "Equipa";
    }
    if (data.status === "call_marcada" && patch.call_scheduled_at) {
      const { sendCallConfirmation } = await import("./call-confirmation.server");
      await sendCallConfirmation(updated);
    }
    return { ok: true, lead: updated, closerName };
  });

export const listMyCalls = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const { data, error } = await context.supabase.from("leads")
      .select("id, nome, whatsapp, call_scheduled_at")
      .eq("responsavel_id", context.userId).eq("status", "call_marcada")
      .not("call_scheduled_at", "is", null)
      .gte("call_scheduled_at", new Date(Date.now() - 5 * 60_000).toISOString())
      .order("call_scheduled_at", { ascending: true }).limit(100);
    if (error) throw new Error("Não foi possível consultar as calls.");
    return { me: context.userId, calls: (data ?? []).flatMap(call => call.call_scheduled_at ? [{ ...call, call_scheduled_at: call.call_scheduled_at }] : []) };
  });

/** Calls do próprio closer que já passaram há 2 horas e ainda não têm resposta "fez a call?". */
export const listPendingCallChecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCommercial(context);
    const now = Date.now();
    const { data, error } = await context.supabase.from("leads")
      .select("id, nome, whatsapp, status, call_scheduled_at, call_outcome")
      .eq("responsavel_id", context.userId)
      .is("call_outcome", null)
      .not("call_scheduled_at", "is", null)
      .lte("call_scheduled_at", new Date(now - CALL_CHECK_DELAY_MS).toISOString())
      .gte("call_scheduled_at", new Date(now - CALL_CHECK_WINDOW_MS).toISOString())
      .order("call_scheduled_at", { ascending: true }).limit(20);
    if (error) throw new Error("Não foi possível consultar as calls.");
    return { me: context.userId, calls: (data ?? []).filter(l => needsCallCheck(l, now)).map(l => ({ id: l.id, nome: l.nome, whatsapp: l.whatsapp, call_scheduled_at: l.call_scheduled_at as string })) };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      slots: z.array(z.string().regex(/^\d{2}:\d{2}$/)).max(48),
      blocked_days: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(366),
    }).parse(i))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("aplicacao_settings")
      .update({ ...data, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) throw new Error("Não foi possível guardar.");
    return { ok: true };
  });

export const listLeadNotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ leadId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertCommercial(context);
    const { data: rows, error } = await context.supabase.from("lead_notes")
      .select("id, body, created_at, author_id").eq("lead_id", data.leadId)
      .order("created_at", { ascending: false }).limit(200);
    if (error) throw new Error("Não foi possível carregar as notas.");
    const ids = [...new Set((rows ?? []).map((r: { author_id: string }) => r.author_id))];
    const db = await admin();
    const { data: profs } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
    const names = new Map((profs ?? []).map(p => [p.id, p.display_name ?? "Equipa"]));
    return (rows ?? []).map((r: { id: string; body: string; created_at: string; author_id: string }) => ({ ...r, author: names.get(r.author_id) ?? "Equipa" }));
  });

export const addLeadNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ leadId: z.string().uuid(), body: z.string().trim().min(1).max(2000) }).parse(i))
  .handler(async ({ context, data }) => {
    await assertCommercial(context);
    const { error } = await context.supabase.from("lead_notes").insert({ lead_id: data.leadId, body: data.body, author_id: context.userId });
    if (error) throw new Error("Não foi possível guardar a nota.");
    return { ok: true };
  });


/** O closer (ou admin) regista o resultado da call: realizada, cliente faltou ou remarcada. */
export const setCallOutcome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid(), outcome: z.enum(["realizada", "faltou", "remarcada"]) }).parse(i))
  .handler(async ({ context, data }) => {
    await assertCommercial(context);
    const db = await admin();
    const { data: lead } = await db.from("leads").select("id, responsavel_id, call_booked_at").eq("id", data.id).maybeSingle();
    if (!lead) throw new Error("Lead não encontrado.");
    if (!lead.call_booked_at) throw new Error("Este lead ainda não teve call marcada.");
    if (lead.responsavel_id && lead.responsavel_id !== context.userId) {
      const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      if (!isAdmin) throw new Error("Só o closer da call pode registar o resultado.");
    }
    const { data: updated, error } = await db.from("leads").update({ call_outcome: data.outcome, call_outcome_at: new Date().toISOString(), call_outcome_by: context.userId, updated_at: new Date().toISOString() }).eq("id", data.id).select("*").maybeSingle();
    if (error || !updated) throw new Error("Não foi possível registar o resultado.");
    return { ok: true, lead: updated };
  });

/** Antes de fechar: há uma venda MMpay já paga por este lead? Se sim, o ecrã mostra o valor e não pergunta. */
export const leadPaidSale = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertCommercial(context);
    const db = await admin();
    const { data: lead } = await db.from("leads").select("id, email, whatsapp, responsavel_id, sale_payment_id, sale_amount_cents").eq("id", data.id).maybeSingle();
    if (!lead) throw new Error("Lead não encontrado.");
    if (lead.responsavel_id && lead.responsavel_id !== context.userId) return { sale: null };
    if (lead.sale_payment_id) return { sale: { id: lead.sale_payment_id as string, amountCents: (lead.sale_amount_cents as number) ?? 0, paidAt: null, title: null, linked: true } };
    const sale = await findPaidSaleForLead(db, lead);
    return { sale: sale ? { id: sale.id, amountCents: sale.amountCents, paidAt: sale.paidAt, title: sale.title, linked: false } : null };
  });
