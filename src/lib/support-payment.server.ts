/**
 * Links de pagamento no chat de suporte (server-only).
 * Cada envio cria uma referência (?ref=) ligada à conversa: se o membro pagar,
 * a venda fica no canal "suporte", com o atendente que enviou ou com a IA.
 */
import { generateLeadRef } from "@/lib/commercial/sales-channel-rules";
import type { SupportPayLink } from "@/lib/support-payment";

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Todos os links MMpay ativos, do mais recente para o mais antigo. */
export async function activeSupportPayLinks(): Promise<SupportPayLink[]> {
  const { listMmpayLinks } = await import("@/lib/billing/mmpay.server");
  const links = await listMmpayLinks();
  return links
    .filter((l) => l.active && l.amountCents >= 100)
    .map((l) => {
      const n = l.billing?.type === "subscription" ? (l.billing.totalCycles ?? null) : null;
      return {
        id: l.id,
        code: l.code,
        title: l.title,
        totalCents: l.totalCents,
        installmentCents: n && n > 1 ? l.amountCents : null,
        installments: n && n > 1 ? n : null,
        coverUrl: l.coverUrl,
      };
    });
}

/** Cria a referência da conversa para este link. agentId null = enviado pela IA. */
export async function createSupportPaymentRef(input: {
  linkId: string;
  threadId: string;
  agentId: string | null;
}): Promise<string> {
  const db = await admin();
  for (let attempt = 0; attempt < 5; attempt++) {
    const token = generateLeadRef();
    const { error } = await db.from("support_payment_refs").insert({
      token,
      link_id: input.linkId,
      thread_id: input.threadId,
      agent_id: input.agentId,
      sent_by_ai: input.agentId === null,
    });
    if (!error) return token;
    if (error.code !== "23505") {
      console.error("[support-payment] ref insert failed", error.message);
      throw new Error("Não foi possível preparar o link. Tenta novamente.");
    }
  }
  throw new Error("Não foi possível preparar o link. Tenta novamente.");
}
