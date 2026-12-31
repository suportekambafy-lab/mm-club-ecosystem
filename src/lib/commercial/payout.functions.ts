/** Financeiro de cada colaborador: os seus pagamentos e como quer receber; e os comprovativos, que os sócios carregam. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  PAYOUT_METHODS,
  RECEIPT_BUCKET,
  RECEIPT_TYPES,
  cleanAccount,
  isReceiptPath,
  receiptPath,
} from "./payout-rules";

type Ctx = { supabase: any; userId: string; claims?: unknown };
const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const optional = (max: number) => z.string().trim().max(max).optional();

/** Qualquer pessoa da equipa do Comercial ou do suporte, sempre só para os dados da própria conta. */
async function memberDb(context: Ctx) {
  const { assertSalesReader } = await import("./super-admin");
  await assertSalesReader(context, "Sem permissão para ver isto.");
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}
async function partnerDb(context: Ctx) {
  const { assertCommercialPartner } = await import("./super-admin");
  await assertCommercialPartner(context);
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}
async function fail(error: { code?: string; message?: string } | null, message: string) {
  if (!error) return;
  const { notReady } = await import("./commission-terms.server");
  console.error("[financeiro]", error.code, error.message);
  throw new Error(notReady(error) ? "Falta ativar esta parte na base de dados." : message);
}
async function log(db: any, actor: string, action: string, entityId: string, after: unknown) {
  const { error } = await db.from("admin_action_log").insert({
    actor_id: actor,
    action: `commercial.finance_${action}`,
    entity_type: "commercial_finance",
    entity_id: entityId,
    after,
  });
  if (error) console.error("[financeiro] registo", error.message);
}

export const myFinance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ monthKey }).parse(d))
  .handler(async ({ context, data }) => {
    await memberDb(context as Ctx);
    const { buildMyMonth } = await import("./payout.server");
    return buildMyMonth(context.userId, data.monthKey);
  });

const payoutInput = z.object({
  method: z.enum(PAYOUT_METHODS),
  holder: z.string().trim().min(2, "Falta o nome do titular.").max(120),
  account: z.string().max(200),
  bank: optional(120),
  note: optional(300),
});
async function storePayout(
  db: any,
  actor: string,
  userId: string,
  data: z.infer<typeof payoutInput>,
) {
  const clean = cleanAccount(data.method, data.account);
  if ("error" in clean) throw new Error(clean.error);
  const { error } = await db.from("commercial_payout_details").upsert({
    user_id: userId,
    method: data.method,
    holder: data.holder,
    account: clean.account,
    bank: data.bank || null,
    note: data.note || null,
    updated_at: new Date().toISOString(),
  });
  await fail(error, "Não foi possível guardar os dados.");
  // O registo diz quem mudou e o final da conta, nunca os dados completos.
  await log(db, actor, "payout_changed", userId, {
    method: data.method,
    ending: clean.account.replace(/\s/g, "").slice(-4),
  });
  return { ok: true };
}

export const saveMyPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => payoutInput.parse(d))
  .handler(async ({ context, data }) => {
    const db = await memberDb(context as Ctx);
    return storePayout(db, context.userId, context.userId, data);
  });

/** Os sócios preenchem os dados de outra pessoa da equipa (Victor, 31/12/2026). */
export const savePayoutFor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => payoutInput.extend({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data: { userId, ...data } }) => {
    const db = await partnerDb(context as Ctx);
    const { loadPeople } = await import("./finance.server");
    // Quem já saiu também conta: pode ter o último mês por pagar.
    const person = (await loadPeople([userId])).find((p) => p.id === userId);
    if (!person || person.founder || person.manager)
      throw new Error("Esta pessoa não recebe por aqui.");
    return storePayout(db, context.userId, userId, data);
  });

const receiptOf = z.object({ monthKey, userId: z.string().uuid() });

/** O ficheiro vai direto do navegador para o arquivo privado, com uma autorização que só serve para ele. */
export const startReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    receiptOf
      .extend({ type: z.string().refine((t) => t in RECEIPT_TYPES, "Usa um PDF ou uma imagem.") })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const path = receiptPath(data.userId, data.monthKey, crypto.randomUUID(), data.type);
    const { data: signed, error } = await db.storage
      .from(RECEIPT_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !signed) {
      console.error("[financeiro] comprovativo", error?.message);
      throw new Error("Não foi possível carregar o comprovativo.");
    }
    return { path, token: signed.token as string };
  });

export const finishReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    receiptOf
      .extend({ path: z.string().max(200), name: z.string().trim().min(1).max(200) })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    if (!isReceiptPath(data.path, data.userId, data.monthKey))
      throw new Error("Este ficheiro não é deste pagamento.");
    const { error: missing } = await db.storage.from(RECEIPT_BUCKET).createSignedUrl(data.path, 60);
    if (missing) throw new Error("O comprovativo não chegou. Tenta outra vez.");
    const row = {
      month_key: data.monthKey,
      user_id: data.userId,
      path: data.path,
      name: data.name,
      uploaded_by: context.userId,
      uploaded_at: new Date().toISOString(),
    };
    const { error } = await db.from("commercial_team_receipts").upsert(row);
    await fail(error, "Não foi possível guardar o comprovativo.");
    await log(db, context.userId, "receipt", data.userId, row);
    return { ok: true };
  });

/**
 * Email à pessoa com o total pago, o comprovativo e o PDF das contas (Victor, 31/12/2026).
 * O ecrã chama isto depois de marcar como pago (já com o comprovativo guardado), ou quando o sócio carrega em enviar.
 */
export const emailPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => receiptOf.extend({ again: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await partnerDb(context as Ctx);
    const { sendPaymentEmail } = await import("./payment-email.server");
    const result = await sendPaymentEmail({ ...data, again: data.again ?? false });
    if (result.sent)
      await log(db, context.userId, "payment_email", data.userId, {
        month_key: data.monthKey,
        with_receipt: result.withReceipt,
      });
    return result;
  });
