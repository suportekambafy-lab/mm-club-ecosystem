/** Envia a cada pessoa o email do pagamento, com o comprovativo e o PDF das contas. Quem chama confirma a permissão. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendEmail } from "@/lib/email.server";
import { EDA_ID } from "./commission-terms";
import { monthLabel } from "./finance-format";
import {
  paymentEmail,
  paymentEmailPrefix,
  paymentEmailRef,
  sentWithReceipt,
} from "./payment-email";
import { RECEIPT_BUCKET } from "./payout-rules";

const db = supabaseAdmin as any;
const KIND = "team_payment";
/**
 * A EDA não tem conta: o endereço foi dado pelo Victor (31/12/2026). No email_log fica sem user_id,
 * porque essa coluna só aceita contas, e reconhece-se pelo destinatário.
 */
export const EDA_EMAIL = "europadigitalacademy@gmail.com";
type Sent = { user_id: string | null; ref: string; sent_at: string };

/** Emails de pagamento já enviados num mês, do mais recente para o mais antigo. */
export async function loadPaymentEmails(monthKey: string, userId?: string): Promise<Sent[]> {
  let q = db
    .from("email_log")
    .select("user_id, recipient, ref, sent_at")
    .eq("kind", KIND)
    .eq("status", "sent")
    .like("ref", `${monthKey}|%`);
  if (userId === EDA_ID) q = q.is("user_id", null).eq("recipient", EDA_EMAIL);
  else if (userId) q = q.eq("user_id", userId);
  const { data, error } = await q.order("sent_at", { ascending: false }).limit(1000);
  if (error) throw new Error("Não foi possível ver os emails já enviados.");
  return ((data ?? []) as (Sent & { recipient: string })[]).map(({ recipient, ...e }) => ({
    ...e,
    user_id: e.user_id ?? (recipient === EDA_EMAIL ? EDA_ID : null),
  }));
}

/** Para o ecrã: a quem, dos já pagos, seguiu o email, e se levou o comprovativo que lá está agora. */
export async function paymentEmailsOf(month: {
  monthKey: string;
  rows: { id: string; paidAt: string | null }[];
  receipts: Record<string, { uploadedAt: string }>;
}): Promise<Record<string, { sentAt: string; current: boolean }>> {
  const paid = month.rows.filter((r) => r.paidAt);
  if (!paid.length) return {};
  // Se o registo falhar, o Financeiro abre na mesma; ao enviar confirma-se outra vez.
  const sent = await loadPaymentEmails(month.monthKey).catch(() => []);
  return Object.fromEntries(
    paid.flatMap((r) => {
      const prefix = paymentEmailPrefix({ monthKey: month.monthKey, paidAt: r.paidAt! });
      const last = sent.find((e) => e.user_id === r.id && e.ref.startsWith(prefix));
      if (!last) return [];
      const receiptAt = month.receipts[r.id]?.uploadedAt ?? null;
      return [[r.id, { sentAt: last.sent_at, current: sentWithReceipt(last.ref, receiptAt) }]];
    }),
  );
}

export async function sendPaymentEmail(input: {
  monthKey: string;
  userId: string;
  /** Voltar a enviar mesmo que já tenha seguido igual. */
  again: boolean;
}): Promise<{ sent: boolean; withReceipt: boolean }> {
  const { monthKey, userId, again } = input;
  const isEda = userId === EDA_ID;
  const { buildMyMonth } = await import("./payout.server");
  const [month, receipt, account, before] = await Promise.all([
    buildMyMonth(userId, monthKey),
    db
      .from("commercial_team_receipts")
      .select("path, uploaded_at")
      .eq("month_key", monthKey)
      .eq("user_id", userId)
      .maybeSingle(),
    isEda ? null : db.auth.admin.getUserById(userId),
    loadPaymentEmails(monthKey, userId),
  ]);
  const { row } = month;
  if (!row?.paidAt) throw new Error("Este pagamento ainda não está marcado como pago.");
  if (receipt.error) throw new Error("Não foi possível ler o comprovativo.");
  const to = isEda ? EDA_EMAIL : (account?.data?.user?.email as string | undefined);
  if (!to) throw new Error(`${row.name} não tem email na conta.`);
  const file = receipt.data as { path: string; uploaded_at: string } | null;
  const payment = { monthKey, paidAt: row.paidAt, receiptAt: file?.uploaded_at ?? null };
  if (
    !again &&
    before.some(
      (e) =>
        e.ref.startsWith(paymentEmailPrefix(payment)) && sentWithReceipt(e.ref, payment.receiptAt),
    )
  )
    return { sent: false, withReceipt: Boolean(file) };

  const attachments: { filename: string; content: string; content_type?: string }[] = [];
  if (file) {
    const { data, error } = await db.storage.from(RECEIPT_BUCKET).download(file.path);
    // Sem o comprovativo não se envia: a pessoa receberia um email a menos do que devia.
    if (error || !data) throw new Error("Não foi possível abrir o comprovativo.");
    const label = monthLabel(monthKey)
      .toLocaleLowerCase("pt")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(" ", "-");
    attachments.push({
      filename: `comprovativo-${label}.${file.path.split(".").at(-1)}`,
      content: Buffer.from(await (data as Blob).arrayBuffer()).toString("base64"),
    });
  }
  const { financePdf, financePdfName } = await import("./finance-pdf");
  const pdf = await financePdf(
    {
      monthKey,
      rate: month.rate,
      rows: [row],
      bonuses: month.bonuses,
      team: [],
      costs: [],
      inflow: {
        grossCents: 0,
        sales: 0,
        netCents: 0,
        recurringCents: 0,
        overdueCents: 0,
        upcomingCents: 0,
      },
    },
    userId,
    month.sales,
  );
  attachments.push({
    filename: financePdfName(monthKey, row.name),
    content: Buffer.from(pdf).toString("base64"),
    content_type: "application/pdf",
  });

  const result = await sendEmail({
    to,
    ...paymentEmail({ ...row, paidAt: row.paidAt }, monthKey, Boolean(file), isEda),
    userId: isEda ? null : userId,
    kind: KIND,
    ref: paymentEmailRef(payment, crypto.randomUUID().slice(0, 8)),
    attachments,
    // Só sai quando um sócio marca o pagamento ou carrega em enviar, e só para essa pessoa.
    deliverInSafeMode: true,
  });
  if (!result.sent) {
    console.error("[financeiro] email de pagamento", result.error ?? "retido");
    throw new Error("O email não saiu.");
  }
  return { sent: true, withReceipt: Boolean(file) };
}
