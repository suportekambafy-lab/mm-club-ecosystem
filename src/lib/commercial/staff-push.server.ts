// Notificações push para a equipa comercial (app do Comercial no telemóvel).
// Só vão para utilizadores com papel admin, sdr ou closer: nunca para alunos.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { soldProduct } from "@/lib/mmpay/order-bump";
import { sendStaffAppPush, type StaffPush } from "@/lib/staff-push-send.server";

/** Só para os aparelhos onde a app MM Comercial está registada (nunca a app dos membros nem a do Atendimento). */
function sendToUsers(userIds: string[], push: StaffPush) {
  return sendStaffAppPush("comercial", userIds, push);
}

/** Leads: quem marca chamadas (admin e SDR). Vendas: toda a equipa comercial. */
const AUDIENCE_ROLES = { sales: ["admin", "sdr", "closer"], leads: ["admin", "sdr"] } as const;

async function staffUserIds(audience: keyof typeof AUDIENCE_ROLES): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("user_id, role")
    .in("role", [...AUDIENCE_ROLES[audience]] as never);
  return [...new Set((data ?? []).map((r) => r.user_id as string))];
}

function euros(cents: number): string {
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

/** Avisa a equipa de uma venda MMpay paga. Nunca lança erro (não pode estragar um pagamento). */
export async function notifyStaffMmpaySale(paymentId: string): Promise<void> {
  try {
    const { data: pay } = await supabaseAdmin
      .from("mmpay_payments")
      .select("*")
      .eq("id", paymentId)
      .maybeSingle();
    if (!pay || pay.status !== "paid") return;
    const { data: link } = await supabaseAdmin.from("mmpay_links").select("title").eq("id", pay.link_id).maybeSingle();
    const amount = pay.currency && pay.currency !== "EUR"
      ? `${(pay.amount_cents / 100).toFixed(2)} ${pay.currency}`
      : euros(pay.amount_cents ?? 0);
    const who = (pay.name as string | null)?.trim() || "Novo cliente";
    const what = soldProduct(link?.title?.trim(), (pay as { bump_title?: string | null }).bump_title);
    await sendToUsers(await staffUserIds("sales"), {
      id: `sale:${pay.id}`,
      title: `💰 Nova venda · ${amount}`,
      body: what ? `${who} · ${what}` : who,
      href: "/comercial/transacoes",
    });
  } catch (e) {
    console.error("[staff-push] venda", paymentId, e);
  }
}

/** Avisa admin e SDR de uma aplicação (lead) nova. Nunca lança erro. */
export async function notifyStaffNewLead(leadId: string): Promise<void> {
  try {
    const { data: lead } = await supabaseAdmin
      .from("leads")
      .select("id, nome, classificacao, status")
      .eq("id", leadId)
      .maybeSingle();
    if (!lead || lead.status === "incompleto") return;
    const who = (lead.nome as string | null)?.trim() || "Novo contacto";
    const tier = lead.classificacao ? ` · Lead ${lead.classificacao}` : "";
    await sendToUsers(await staffUserIds("leads"), {
      id: `lead:${lead.id}`,
      title: "🔥 Nova lead",
      body: `${who}${tier}`,
      href: "/comercial/aplicacoes",
    });
  } catch (e) {
    console.error("[staff-push] lead", leadId, e);
  }
}

/** Notificação de teste só para os aparelhos de quem carregou no botão. */
export async function sendStaffTestPush(userId: string) {
  return sendToUsers([userId], {
    id: `test:${Date.now()}`,
    title: "✅ Notificações ativas",
    body: "Vais receber aqui cada venda e cada lead nova.",
    href: "/comercial",
  });
}

const SERVICE_NAMES: Record<string, string> = {
  loja_pronta: "Loja pronta",
  consultoria_1h: "Consultoria de 1h",
  mentoria_individual: "Mentoria individual",
};

/** Avisa admin e SDR de um pedido de serviço novo (página Serviços). Nunca lança erro. */
export async function notifyStaffServiceRequest(requestId: string): Promise<void> {
  try {
    const { data: req } = await supabaseAdmin
      .from("service_applications")
      .select("id, full_name, service")
      .eq("id", requestId)
      .maybeSingle();
    if (!req) return;
    const service = SERVICE_NAMES[req.service as string] ?? (req.service as string);
    await sendToUsers(await staffUserIds("leads"), {
      id: `service:${req.id}`,
      title: "🔥 Novo pedido de serviço",
      body: `${(req.full_name as string)?.trim() || "Novo contacto"} · ${service}`,
      href: "/comercial/servicos",
    });
  } catch (e) {
    console.error("[staff-push] serviço", requestId, e);
  }
}
