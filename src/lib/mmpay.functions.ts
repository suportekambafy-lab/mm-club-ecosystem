/**
 * MMpay — superfície de API para a área comercial (criar/gerir links) e para
 * a página pública de pagamento (/pagar/:code). Pagamentos via Stripe.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { secured } from "@/lib/security/gate";
import { cardTokenSchema } from "@/lib/mmpay/card-link";
import {
  confirmKlarnaOrderSchema,
  confirmMmpayPaymentSchema,
  createMmpayLinkSchema,
  reportKlarnaOutcomeSchema,
  startKlarnaPaymentSchema,
  startMmpayCheckoutSchema,
  uploadMmpayCoverSchema,
  updateMmpayLinkSchema,
  vivaOrderCodeSchema,
} from "@/lib/mmpay/rules";

type MmpayCtx = { supabase: any; userId: string; claims?: unknown };

/** Prestações e gestão total do MMpay: acesso total ao Comercial ou o cargo Webinar (o MMpay também está no /webinar). */
async function requireCommercial(context: MmpayCtx) {
  const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
  await assertWebinarAccess(context, "Sem permissão para gerir links de pagamento.");
}

/**
 * Links MMpay: o super admin gere tudo; o closer (é ele que vende, victor 09/12) vê os links
 * para enviar, cria os seus e só altera ou apaga os que criou. As vendas dos links dos outros não lhe chegam.
 */
async function mmpayAccess(context: MmpayCtx): Promise<{ superAdmin: boolean }> {
  const { hasFullAccessClaims, hasWebinarClaims } = await import("@/lib/commercial/super-admin");
  if (hasWebinarClaims(context.claims)) return { superAdmin: true };
  const { data: allowed } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
  if (allowed === true && hasFullAccessClaims(context.claims)) return { superAdmin: true };
  const { data: closer } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "closer" });
  if (allowed !== true || closer !== true) throw new Error("Sem permissão para gerir links de pagamento.");
  return { superAdmin: false };
}

async function requireOwnLink(context: MmpayCtx, linkId: string) {
  const { superAdmin } = await mmpayAccess(context);
  if (superAdmin) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("mmpay_links").select("created_by").eq("id", linkId).maybeSingle();
  if (!data || data.created_by !== context.userId) throw new Error("Só podes alterar os links que criaste.");
}

export const listMmpayLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { superAdmin } = await mmpayAccess(context);
    const { listMmpayLinks: list } = await import("@/lib/billing/mmpay.server");
    const links = await list();
    if (superAdmin) return links;
    return links
      .filter((l) => l.active || l.createdBy === context.userId)
      .map((l) => (l.createdBy === context.userId ? l : { ...l, paidCount: 0 }));
  });

export const uploadMmpayCover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => uploadMmpayCoverSchema.parse(input))
  .handler(async ({ context, data }) => {
    await mmpayAccess(context);
    const { uploadMmpayCover: upload } = await import("@/lib/billing/mmpay.server");
    return { url: await upload(data.mime, data.base64) };
  });

export const createMmpayLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createMmpayLinkSchema.parse(input))
  .handler(async ({ context, data }) => {
    await mmpayAccess(context);
    const { createMmpayLink: create } = await import("@/lib/billing/mmpay.server");
    const link = await create({
      createdBy: context.userId,
      title: data.title,
      description: data.description ?? null,
      amountCents: data.amountCents,
      coverUrl: data.coverUrl ?? null,
      billing: data.billing,
      paymentMethods: data.paymentMethods,
      orderBump: data.orderBump,
      kind: data.kind,
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.create_link",
      entity_type: "mmpay_link",
      entity_id: link.id,
      after: { code: link.code, title: link.title, amountCents: link.amountCents, orderBump: link.orderBump, kind: link.kind },
    });
    return link;
  });

export const updateMmpayLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateMmpayLinkSchema.parse(input))
  .handler(async ({ context, data }) => {
    await requireOwnLink(context, data.id);
    const { updateMmpayLink: update } = await import("@/lib/billing/mmpay.server");
    const link = await update({ ...data, description: data.description ?? null, coverUrl: data.coverUrl ?? null });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.update_link",
      entity_type: "mmpay_link",
      entity_id: link.id,
      after: { code: link.code, title: link.title, amountCents: link.amountCents, orderBump: link.orderBump, kind: link.kind },
    });
    return link;
  });

export const setMmpayLinkActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), active: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireOwnLink(context, data.id);
    const { setMmpayLinkActive: set } = await import("@/lib/billing/mmpay.server");
    await set(data.id, data.active);
    return { ok: true };
  });

export const deleteMmpayLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await requireOwnLink(context, data.id);
    const { deleteMmpayLink: del } = await import("@/lib/billing/mmpay.server");
    await del(data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.delete_link",
      entity_type: "mmpay_link",
      entity_id: data.id,
    });
    return { ok: true };
  });

/** Vista pública de um link (página /pagar/:code). */
export const getMmpayLink = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ code: z.string().min(8).max(8) }).parse(input))
  .handler(async ({ data }) => {
    const { getPublicMmpayLink } = await import("@/lib/billing/mmpay.server");
    const link = await getPublicMmpayLink(data.code);
    if (!link || !link.active) return { found: false as const };
    return { found: true as const, link };
  });

/** País de quem abre o checkout, pelo IP (cabeçalho da Vercel). Só o código, nunca o IP. */
export const getVisitorCountry = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const country = getRequest().headers.get("x-vercel-ip-country");
    return { country: country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null };
  } catch {
    return { country: null };
  }
});

/** Inicia o pagamento de um link (visitante, sem conta). */
export const startMmpayCheckout = createServerFn({ method: "POST" })
  .middleware([
    ...secured({
      name: "mmpay.startCheckout",
      write: true,
      auth: false,
      emergency: "block",
    }),
  ])
  .inputValidator((input: unknown) => startMmpayCheckoutSchema.parse(input))
  .handler(async ({ data }) => {
    const { startMmpayCheckout: start } = await import("@/lib/billing/mmpay.server");
    return start({
      code: data.code,
      email: data.email,
      name: data.name,
      phone: data.phone,
      origin: data.origin,
      method: data.method,
      ref: data.ref,
      bump: data.bump,
    });
  });

/** Inicia um pagamento Klarna direto (visitante, sem conta). */
export const startKlarnaMmpayPayment = createServerFn({ method: "POST" })
  .middleware([
    ...secured({
      name: "mmpay.startKlarna",
      write: true,
      auth: false,
      emergency: "block",
    }),
  ])
  .inputValidator((input: unknown) => startKlarnaPaymentSchema.parse(input))
  .handler(async ({ data }) => {
    const { startKlarnaMmpayPayment: start } = await import("@/lib/billing/mmpay.server");
    return start({ code: data.code, email: data.email, name: data.name, phone: data.phone, ref: data.ref, bump: data.bump });
  });

/** Conclui o pagamento Klarna com o authorization_token do widget. */
export const confirmKlarnaMmpayOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => confirmKlarnaOrderSchema.parse(input))
  .handler(async ({ data }) => {
    const { confirmKlarnaMmpayOrder: confirm } = await import("@/lib/billing/mmpay.server");
    return confirm(data);
  });

/** Regista porque é que a Klarna não avançou (resposta da janela da Klarna no navegador). */
export const reportKlarnaOutcome = createServerFn({ method: "POST" })
  .middleware([
    ...secured({
      name: "mmpay.reportKlarna",
      write: true,
      auth: false,
      emergency: "block",
    }),
  ])
  .inputValidator((input: unknown) => reportKlarnaOutcomeSchema.parse(input))
  .handler(async ({ data }) => {
    const { reportKlarnaClientOutcome } = await import("@/lib/billing/mmpay.server");
    return reportKlarnaClientOutcome(data);
  });

/** Confirma o pagamento quando o cliente regressa do Stripe. */
export const confirmMmpayPayment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => confirmMmpayPaymentSchema.parse(input))
  .handler(async ({ data }) => {
    const { confirmMmpayPayment: confirm } = await import("@/lib/billing/mmpay.server");
    return confirm(data.code, data.sessionId);
  });

/** Página de retorno da Viva: descobre o link da ordem. */
export const resolveVivaReturn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ orderCode: vivaOrderCodeSchema }).parse(input))
  .handler(async ({ data }) => {
    const { resolveVivaReturn: resolve } = await import("@/lib/billing/mmpay.server");
    return resolve(data.orderCode);
  });

/** Equipa: cria o link para o cliente trocar o cartão de uma assinatura. */
export const createMmpayCardLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await requireCommercial(context);
    const { createCardLink } = await import("@/lib/billing/mmpay-card-link.server");
    const link = await createCardLink(data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId, action: "mmpay.create_card_link", entity_type: "mmpay_subscription", entity_id: data.id, after: { mode: link.mode },
    } as never);
    return link;
  });

/** Página pública /cartao/:token. */
export const getMmpayCardLink = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ token: z.string().max(120) }).parse(input))
  .handler(async ({ data }) => {
    const { getCardLink } = await import("@/lib/billing/mmpay-card-link.server");
    return getCardLink(data.token);
  });

/** O cliente abre a Viva para pôr o cartão novo (visitante, sem conta). */
export const startMmpayCardUpdate = createServerFn({ method: "POST" })
  .middleware([
    ...secured({
      name: "mmpay.startCardUpdate",
      write: true,
      auth: false,
      emergency: "block",
      limit: { bucket: "mmpay-card-update", max: 20, windowSeconds: 3600, scope: "ip" },
    }),
  ])
  .inputValidator((input: unknown) =>
    z.object({ token: cardTokenSchema, mode: z.enum(["pay", "verify"]), amountCents: z.number().int().min(0) }).strict().parse(input),
  )
  .handler(async ({ data }) => {
    const { startCardUpdate } = await import("@/lib/billing/mmpay-card-link.server");
    return startCardUpdate(data.token, { mode: data.mode, amountCents: data.amountCents });
  });

/** O aluno com o acesso suspenso paga a prestação em atraso com um cartão novo. */
export const startMyOverduePayment = createServerFn({ method: "POST" })
  .middleware([
    ...secured({ name: "mmpay.startOverduePayment", write: true, emergency: "block", limit: { bucket: "mmpay-overdue-pay", max: 20, windowSeconds: 3600 } }),
  ])
  .inputValidator((input: unknown) => z.object({ amountCents: z.number().int().positive() }).strict().parse(input))
  .handler(async ({ context, data }) => {
    const email = (context as unknown as { claims?: { email?: string } }).claims?.email;
    if (!email) throw new Error("Sessão sem email.");
    const { startOverduePayment } = await import("@/lib/billing/mmpay-overdue.server");
    return startOverduePayment(email, data.amountCents);
  });

export const listMmpaySubscriptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    { const { assertSalesReader, hasWebinarClaims } = await import("@/lib/commercial/super-admin"); if (!hasWebinarClaims((context as MmpayCtx).claims)) await assertSalesReader(context); }
    const { listSubscriptions } = await import("@/lib/billing/mmpay-subscriptions.server");
    return listSubscriptions();
  });

export const listMmpaySubscriptionCharges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    { const { assertSalesReader, hasWebinarClaims } = await import("@/lib/commercial/super-admin"); if (!hasWebinarClaims((context as MmpayCtx).claims)) await assertSalesReader(context); }
    const { listSubscriptionCharges } = await import("@/lib/billing/mmpay-subscriptions.server");
    return listSubscriptionCharges(data.id);
  });

export const chargeMmpaySubscriptionNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), amountCents: z.number().int().min(100).max(10_000_000).nullable() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireCommercial(context);
    const { chargeSubscriptionNow } = await import("@/lib/billing/mmpay-subscriptions.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let error: string | null = null;
    try {
      await chargeSubscriptionNow(data.id, data.amountCents ?? undefined);
    } catch (e) {
      error = e instanceof Error ? e.message : "Erro desconhecido";
    }
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.charge_subscription_now",
      entity_type: "mmpay_subscription",
      entity_id: data.id,
      after: { amount_cents: data.amountCents, ok: !error, error },
    } as never);
    if (error) throw new Error(error);
    return { ok: true };
  });

/** Só o super admin: marca a próxima prestação como paga fora do MMpay, sem cobrar o cartão. */
export const markMmpaySubscriptionChargePaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), amountCents: z.number().int().min(100).max(10_000_000).nullable() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
    await assertWebinarAccess(context, "Só o super admin pode marcar prestações como pagas.");
    const { markNextChargePaid } = await import("@/lib/billing/mmpay-subscriptions.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await markNextChargePaid(data.id, data.amountCents ?? undefined);
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.mark_subscription_charge_paid",
      entity_type: "mmpay_subscription",
      entity_id: data.id,
      after: { cycle: result.cycle, amount_cents: result.amountCents, status: result.status },
    } as never);
    return { ok: true, ...result };
  });

/** Só o super admin: apaga uma assinatura concluída ou cancelada (ex.: testes) e o seu histórico. */
export const deleteMmpaySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
    await assertWebinarAccess(context, "Só o super admin pode apagar assinaturas.");
    const { deleteSubscription } = await import("@/lib/billing/mmpay-subscriptions.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sub = await deleteSubscription(data.id);
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.delete_subscription",
      entity_type: "mmpay_subscription",
      entity_id: data.id,
      before: { status: sub.status, product_title: sub.product_title, charges_count: sub.charges_count },
    } as never);
    return { ok: true };
  });

/** Só o super admin: adiciona à mão uma assinatura antiga ou paga por fora (sem cartão guardado). */
export const createManualMmpaySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().toLowerCase().email().max(200),
      phone: z.string().trim().max(30).nullable(),
      productTitle: z.string().trim().min(2).max(120),
      amountCents: z.number().int().min(100).max(10_000_000),
      interval: z.enum(["week", "month", "year"]),
      totalCycles: z.number().int().min(1).max(600).nullable(),
      paidCycles: z.number().int().min(0).max(600),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).strict()
      .refine(v => v.totalCycles == null || v.paidCycles <= v.totalCycles, "As prestações pagas não podem ser mais do que o total.")
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
    await assertWebinarAccess(context, "Só o super admin pode adicionar assinaturas à mão.");
    // Meio-dia UTC: o dia fica o mesmo em Lisboa, no inverno e no verão.
    const startedAt = new Date(`${data.startDate}T12:00:00.000Z`);
    const now = Date.now();
    if (Number.isNaN(startedAt.getTime()) || startedAt.toISOString().slice(0, 10) !== data.startDate) throw new Error("Data da primeira prestação inválida.");
    if (startedAt.getTime() < Date.UTC(2020, 0, 1) || startedAt.getTime() > now + 366 * 864e5) throw new Error("A data da primeira prestação tem de estar entre 2020 e daqui a um ano.");
    const { createManualSubscription } = await import("@/lib/billing/mmpay-subscriptions.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await createManualSubscription({
      name: data.name, email: data.email, phone: data.phone || null, productTitle: data.productTitle,
      amountCents: data.amountCents, interval: data.interval, totalCycles: data.totalCycles, paidCycles: data.paidCycles, startedAt,
    });
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.create_manual_subscription",
      entity_type: "mmpay_subscription",
      entity_id: result.id,
      after: { product_title: data.productTitle, amount_cents: data.amountCents, interval: data.interval, total_cycles: data.totalCycles, paid_cycles: result.paidCycles, start_date: data.startDate, status: result.status },
    } as never);
    return { ok: true, ...result };
  });

/** Divide o que falta pagar em mais ou menos prestações. Fica registado o plano anterior. */
export const changeMmpaySubscriptionPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      id: z.string().uuid(), installments: z.number().int().min(1).max(36), firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      expected: z.object({ chargesCount: z.number().int().min(0), leftCents: z.number().int() }),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireCommercial(context);
    const { changeSubscriptionPlan } = await import("@/lib/billing/mmpay-subscriptions.server");
    const { before, after, ...result } = await changeSubscriptionPlan(data);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId, action: "mmpay.change_subscription_plan", entity_type: "mmpay_subscription", entity_id: data.id, before, after,
    } as never);
    return result;
  });

export const cancelMmpaySubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().max(300).nullable() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await requireCommercial(context);
    const { cancelSubscription } = await import("@/lib/billing/mmpay-subscriptions.server");
    await cancelSubscription(data.id, data.reason || null);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_action_log").insert({
      actor_id: context.userId,
      action: "mmpay.cancel_subscription",
      entity_type: "mmpay_subscription",
      entity_id: data.id,
      after: { reason: data.reason },
    });
    return { ok: true };
  });
