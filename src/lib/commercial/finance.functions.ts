/** Financeiro do Comercial (pedido do Victor, 22/12/2026). Tudo aqui é só para os sócios; o servidor confirma em cada pedido. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dayBefore, type Salary } from "./finance-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };
const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Data inválida.");
const id = z.object({ id: z.string().uuid() });
const note = z.string().trim().max(300).optional();

async function partnerDb(context: Ctx) {
  const { assertCommercialPartner } = await import("./super-admin");
  await assertCommercialPartner(context);
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}
async function fail(error: { code?: string; message?: string } | null, message: string) {
  if (!error) return;
  const { notReady } = await import("./finance.server");
  console.error("[financeiro]", error.code, error.message);
  throw new Error(notReady(error) ? "Falta ativar o Financeiro na base de dados." : message);
}
async function log(
  db: any,
  actor: string,
  action: string,
  entityId: string,
  change: { before?: unknown; after?: unknown },
) {
  const { error } = await db.from("admin_action_log").insert({
    actor_id: actor,
    action: `commercial.finance_${action}`,
    entity_type: "commercial_finance",
    entity_id: entityId,
    ...change,
  });
  if (error) console.error("[financeiro] registo", error.message);
}
async function remove(context: Ctx, table: string, rowId: string, action: string) {
  const db = await partnerDb(context);
  const { data, error } = await db.from(table).delete().eq("id", rowId).select("*").maybeSingle();
  await fail(error, "Não foi possível apagar.");
  if (data) await log(db, context.userId, action, rowId, { before: data });
  return { ok: true };
}

export const financeMonth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ monthKey }).parse(d))
  .handler(async ({ context, data }) => {
    await partnerDb(context as Ctx);
    const { buildMonth } = await import("./finance.server");
    const { paymentEmailsOf } = await import("./payment-email.server");
    const month = await buildMonth(data.monthKey);
    return { ...month, emails: await paymentEmailsOf(month) };
  });

/** A venda por trás de cada comissão (produto, tipo, método e pagamentos), para o PDF individual. */
export const financeSaleDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ keys: z.array(z.string().max(200)).max(2000) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await partnerDb(context as Ctx);
    const { loadSaleDetails } = await import("./sale-detail.server");
    return loadSaleDetails(data.keys);
  });

export const financeYear = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ year: z.number().int().min(2024).max(2100) }).parse(d))
  .handler(async ({ context, data }) => {
    await partnerDb(context as Ctx);
    const { buildYear } = await import("./finance.server");
    return buildYear(data.year);
  });

/** Marcar como pago: as contas fazem-se aqui, não se aceitam valores do navegador. */
export const markTeamPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ monthKey, userId: z.string().uuid(), expectedCents: z.number().int() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const { buildMonth } = await import("./finance.server");
    const row = (await buildMonth(data.monthKey)).rows.find((r) => r.id === data.userId);
    if (!row) throw new Error("Essa pessoa não está nos pagamentos deste mês.");
    if (row.paidAt) throw new Error("Este pagamento já estava marcado.");
    if (row.totalCents !== data.expectedCents)
      throw new Error("As contas mudaram entretanto. Confirma o novo total e marca outra vez.");
    const {
      fixed,
      fixedEurCents,
      commissions,
      commissionsEurCents,
      commissionCount,
      scaleCents,
      bonusCents,
    } = row;
    const payment = {
      month_key: data.monthKey,
      user_id: data.userId,
      total_cents: row.totalCents,
      eur_brl_rate: row.rate,
      breakdown: {
        fixed,
        fixedEurCents,
        commissions,
        commissionsEurCents,
        commissionCount,
        scaleCents,
        bonusCents,
      },
      paid_by: context.userId,
    };
    const { error } = await db.from("commercial_team_payments").insert(payment);
    if (error?.code === "23505") throw new Error("Este pagamento já estava marcado.");
    await fail(error, "Não foi possível marcar como pago.");
    await log(db, context.userId, "paid", data.userId, { after: payment });
    return { ok: true };
  });

export const unmarkTeamPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ monthKey, userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const { data: before, error } = await db
      .from("commercial_team_payments")
      .delete()
      .eq("month_key", data.monthKey)
      .eq("user_id", data.userId)
      .select("*")
      .maybeSingle();
    await fail(error, "Não foi possível anular.");
    if (before) await log(db, context.userId, "unpaid", data.userId, { before });
    return { ok: true };
  });

/** Um novo fixo fecha o anterior na véspera do início. Com o mesmo início, corrige o que já lá está. */
export const saveSalary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        amountCents: z.number().int().min(0).max(100_000_000),
        currency: z.enum(["EUR", "BRL"]),
        startsOn: day,
        note,
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const { data: existing, error: readError } = await db
      .from("commercial_team_salaries")
      .select("id, starts_on, ends_on, amount_cents, currency, note")
      .eq("user_id", data.userId)
      .order("starts_on");
    await fail(readError, "Não foi possível guardar o fixo.");
    const rows = (existing ?? []) as Pick<Salary, "id" | "starts_on" | "ends_on" | "note">[];
    const same = rows.find((r) => r.starts_on === data.startsOn);
    if (same) {
      const change = {
        amount_cents: data.amountCents,
        currency: data.currency,
        note: data.note || same.note,
      };
      const { error: changeError } = await db
        .from("commercial_team_salaries")
        .update(change)
        .eq("id", same.id);
      await fail(changeError, "Não foi possível guardar o fixo.");
      await log(db, context.userId, "salary_changed", same.id, { before: same, after: change });
      return { ok: true };
    }
    const next = rows.find((r) => r.starts_on > data.startsOn);
    const row = {
      user_id: data.userId,
      amount_cents: data.amountCents,
      currency: data.currency,
      starts_on: data.startsOn,
      ends_on: next ? dayBefore(next.starts_on) : null,
      note: data.note || null,
      created_by: context.userId,
    };
    const { data: made, error } = await db
      .from("commercial_team_salaries")
      .insert(row)
      .select("id")
      .single();
    await fail(error, "Não foi possível guardar o fixo.");
    const previous = rows.filter(
      (r) => r.starts_on < data.startsOn && (!r.ends_on || r.ends_on >= data.startsOn),
    );
    if (previous.length) {
      const { error: closeError } = await db
        .from("commercial_team_salaries")
        .update({ ends_on: dayBefore(data.startsOn) })
        .in(
          "id",
          previous.map((r) => r.id),
        );
      await fail(
        closeError,
        "O fixo novo ficou guardado, mas o anterior não fechou. Tenta outra vez.",
      );
    }
    await log(db, context.userId, "salary_added", made.id, { before: previous, after: row });
    return { ok: true };
  });
export const deleteSalary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(({ context, data }) =>
    remove(context as Ctx, "commercial_team_salaries", data.id, "salary_deleted"),
  );

/** Percentagem própria de uma venda e mês em que se paga. Voltar ao normal apaga o ajuste. */
export const saveCommissionOverride = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        entryKey: z.string().min(1).max(200),
        userId: z.string().uuid(),
        sourceMonth: monthKey,
        payMonth: monthKey,
        percentBp: z.number().int().min(0).max(10000).nullable(),
      })
      .refine((v) => v.payMonth >= v.sourceMonth, "Não se pode pagar antes do mês da venda.")
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { assertCommercialFounder } = await import("./super-admin");
    await assertCommercialFounder(context as any, "Só o fundador altera comissões.");
    const db = await partnerDb(context as Ctx);
    const { buildMonth } = await import("./finance.server");
    const person = (await buildMonth(data.sourceMonth)).rows.find((r) => r.id === data.userId);
    if (
      ![...(person?.entries ?? []), ...(person?.movedOut ?? [])].some(
        (e) => e.key === data.entryKey && e.sourceMonth === data.sourceMonth,
      )
    )
      throw new Error("Essa venda já não está nas comissões desta pessoa.");
    const { data: before, error: readError } = await db
      .from("commercial_commission_overrides")
      .select("*")
      .eq("entry_key", data.entryKey)
      .maybeSingle();
    await fail(readError, "Não foi possível guardar.");
    // Um mês já pago fica como foi pago: primeiro anula-se o pagamento.
    const { data: paid, error: paidError } = await db
      .from("commercial_team_payments")
      .select("month_key")
      .eq("user_id", data.userId)
      .in("month_key", [...new Set([data.payMonth, before?.pay_month ?? data.sourceMonth])]);
    await fail(paidError, "Não foi possível guardar.");
    if (paid?.length)
      throw new Error(
        "Esta pessoa já está marcada como paga nesse mês. Anula primeiro o pagamento.",
      );
    const table = db.from("commercial_commission_overrides");
    const normal = data.percentBp === null && data.payMonth === data.sourceMonth;
    const row = {
      entry_key: data.entryKey,
      user_id: data.userId,
      source_month: data.sourceMonth,
      pay_month: data.payMonth,
      percent_bp: data.percentBp,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    };
    const { error } = normal
      ? await table.delete().eq("entry_key", data.entryKey)
      : await table.upsert(row);
    await fail(error, "Não foi possível guardar.");
    await log(db, context.userId, "commission_adjusted", data.entryKey, {
      before,
      after: normal ? null : row,
    });
    return { ok: true };
  });

/** Percentagem sobre tudo o que é pago no Comercial, a partir de um dia. null = volta a contar só as vendas da pessoa. */
export const saveTotalCommission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        percentBp: z.number().int().min(0).max(10000).nullable(),
        startsOn: day,
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { assertCommercialFounder } = await import("./super-admin");
    await assertCommercialFounder(context as any, "Só o fundador altera comissões.");
    const db = await partnerDb(context as Ctx);
    const table = () => db.from("commercial_total_commissions");
    const { data: before, error: readError } = await table()
      .select("starts_on, percent_bp")
      .eq("user_id", data.userId)
      .order("starts_on");
    await fail(readError, "Não foi possível guardar a comissão.");
    const row = {
      user_id: data.userId,
      starts_on: data.startsOn,
      percent_bp: data.percentBp,
      created_by: context.userId,
    };
    const { error } = await table().upsert(row);
    await fail(error, "Não foi possível guardar a comissão.");
    await log(db, context.userId, "total_commission", data.userId, { before, after: row });
    return { ok: true };
  });

export const saveBonus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        monthKey,
        amountCents: z
          .number()
          .int()
          .min(-10_000_000)
          .max(10_000_000)
          .refine((v) => v !== 0, "Indica um valor."),
        note,
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const row = {
      user_id: data.userId,
      month_key: data.monthKey,
      amount_cents: data.amountCents,
      note: data.note || null,
      created_by: context.userId,
    };
    const { data: made, error } = await db
      .from("commercial_team_bonuses")
      .insert(row)
      .select("id")
      .single();
    await fail(error, "Não foi possível guardar o bónus.");
    await log(db, context.userId, "bonus_added", made.id, { after: row });
    return { ok: true };
  });
export const deleteBonus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(({ context, data }) =>
    remove(context as Ctx, "commercial_team_bonuses", data.id, "bonus_deleted"),
  );

export const saveCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(120),
        amountCents: z.number().int().min(0).max(100_000_000),
        currency: z.enum(["EUR", "BRL", "USD"]),
        period: z.enum(["mes", "ano"]),
        category: z.string().trim().min(1).max(60),
        billingDay: z.number().int().min(1).max(31).nullable(),
        paymentMethod: z.string().trim().max(120).optional(),
        startsOn: day.nullable(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const row = {
      name: data.name,
      amount_cents: data.amountCents,
      currency: data.currency,
      period: data.period,
      category: data.category,
      billing_day: data.billingDay,
      payment_method: data.paymentMethod || null,
      starts_on: data.startsOn,
    };
    if (data.id) {
      const { data: before } = await db
        .from("commercial_fixed_costs")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      if (!before) throw new Error("Esse custo já não existe.");
      const { error } = await db.from("commercial_fixed_costs").update(row).eq("id", data.id);
      await fail(error, "Não foi possível guardar o custo.");
      await log(db, context.userId, "cost_changed", data.id, { before, after: row });
      return { ok: true };
    }
    const { data: made, error } = await db
      .from("commercial_fixed_costs")
      .insert({ ...row, created_by: context.userId })
      .select("id")
      .single();
    await fail(error, "Não foi possível guardar o custo.");
    await log(db, context.userId, "cost_added", made.id, { after: row });
    return { ok: true };
  });
/** Terminar um custo (conta até ao mês indicado, inclusive) ou voltar a ativá-lo. O histórico fica. */
export const endCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), endedOn: day.nullable() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const { error } = await db
      .from("commercial_fixed_costs")
      .update({ ended_on: data.endedOn })
      .eq("id", data.id);
    await fail(error, "Não foi possível guardar.");
    await log(db, context.userId, "cost_ended", data.id, { after: { ended_on: data.endedOn } });
    return { ok: true };
  });
export const deleteCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(({ context, data }) =>
    remove(context as Ctx, "commercial_fixed_costs", data.id, "cost_deleted"),
  );
