// Notificações push para a equipa comercial (app do Comercial no telemóvel).
// Só vão para utilizadores com papel admin, sdr ou closer: nunca para alunos.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getWebPushPublicKeyValue, getWebPushPrivateKeyValue } from "@/lib/push.server";
import { sendWebPush } from "@/lib/webpush-edge.server";
import { STAFF_PUSH_HEADER } from "@/lib/staff-push-header";

type StaffPush = { id: string; title: string; body: string; href: string };
type SubRow = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; failure_count: number };

/** Leads: quem marca chamadas (admin e SDR). Vendas: toda a equipa comercial. */
const AUDIENCE_ROLES = { sales: ["admin", "sdr", "closer"], leads: ["admin", "sdr"] } as const;

async function staffUserIds(audience: keyof typeof AUDIENCE_ROLES): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("user_id, role")
    .in("role", [...AUDIENCE_ROLES[audience]] as never);
  return [...new Set((data ?? []).map((r) => r.user_id as string))];
}

async function sendToUsers(userIds: string[], push: StaffPush): Promise<{ delivered: number; failed: number; devices: number }> {
  if (userIds.length === 0) return { delivered: 0, failed: 0, devices: 0 };
  const { data } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, failure_count")
    .in("user_id", userIds)
    .is("revoked_at", null);
  const subs = (data ?? []) as SubRow[];
  const publicKey = getWebPushPublicKeyValue();
  const privateKey = getWebPushPrivateKeyValue();
  const payload = JSON.stringify(push);
  let delivered = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendWebPush({
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
          payload,
          ttl: 3_600,
          urgency: "high",
          subject: "mailto:geral@mmclub.pt",
          publicKey,
          privateKey,
          // The marker only matters to the off-Lovable outbound shim, which strips it.
          extraHeaders: process.env.OFF_LOVABLE === "1" ? { [STAFF_PUSH_HEADER]: "1" } : undefined,
        });
        delivered += 1;
        if (sub.failure_count > 0) {
          await supabaseAdmin.from("push_subscriptions").update({ failed_at: null, failure_count: 0 }).eq("id", sub.id);
        }
      } catch (err) {
        failed += 1;
        const status = typeof err === "object" && err && "statusCode" in err ? Number((err as { statusCode?: unknown }).statusCode) : undefined;
        const gone = status === 404 || status === 410 || status === 403;
        await supabaseAdmin
          .from("push_subscriptions")
          .update({
            failure_count: sub.failure_count + 1,
            failed_at: new Date().toISOString(),
            revoked_at: gone ? new Date().toISOString() : null,
          })
          .eq("id", sub.id);
        console.warn("[staff-push] falhou", status ?? String(err));
      }
    }),
  );
  return { delivered, failed, devices: subs.length };
}

function euros(cents: number): string {
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

/** Avisa a equipa de uma venda MMpay paga. Nunca lança erro (não pode estragar um pagamento). */
export async function notifyStaffMmpaySale(paymentId: string): Promise<void> {
  try {
    const { data: pay } = await supabaseAdmin
      .from("mmpay_payments")
      .select("id, amount_cents, currency, name, link_id, status")
      .eq("id", paymentId)
      .maybeSingle();
    if (!pay || pay.status !== "paid") return;
    const { data: link } = await supabaseAdmin.from("mmpay_links").select("title").eq("id", pay.link_id).maybeSingle();
    const amount = pay.currency && pay.currency !== "EUR"
      ? `${(pay.amount_cents / 100).toFixed(2)} ${pay.currency}`
      : euros(pay.amount_cents ?? 0);
    const who = (pay.name as string | null)?.trim() || "Novo cliente";
    const what = (link?.title as string | undefined)?.trim();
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
