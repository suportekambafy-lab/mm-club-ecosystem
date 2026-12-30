// Envio de notificações push para os aparelhos da equipa (apps MM Comercial e MM Atendimento).
// Cada app tem o seu registo (push_subscriptions.app): um aviso só vai para os aparelhos da sua app.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getWebPushPublicKeyValue, getWebPushPrivateKeyValue } from "@/lib/push.server";
import { sendWebPush } from "@/lib/webpush-edge.server";
import { STAFF_PUSH_HEADER } from "@/lib/staff-push-header";
import type { PushApp } from "@/lib/push-apps";

export type StaffPush = { id: string; title: string; body: string; href: string };
type SubRow = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; failure_count: number };

export async function sendStaffAppPush(app: Exclude<PushApp, "member">, userIds: string[], push: StaffPush): Promise<{ delivered: number; failed: number; devices: number }> {
  if (userIds.length === 0) return { delivered: 0, failed: 0, devices: 0 };
  const { data } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, failure_count")
    .in("user_id", userIds)
    .eq("app", app)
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
        console.warn(`[staff-push:${app}] falhou`, status ?? String(err));
      }
    }),
  );
  return { delivered, failed, devices: subs.length };
}

