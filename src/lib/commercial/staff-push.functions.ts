import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Envia uma notificação de teste para os aparelhos de quem está na app do Comercial. */
export const sendCommercialTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error } = await context.supabase.rpc("has_commercial_access", { _user_id: context.userId });
    if (error || !allowed) throw new Error("Sem permissão.");
    const { sendStaffTestPush } = await import("./staff-push.server");
    return sendStaffTestPush(context.userId);
  });

/** Um aluno acabou de pedir um serviço: avisa admin e SDR. Só o próprio pedido, nos 2 minutos seguintes. */
export const announceServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: req } = await db.from("service_applications").select("id, user_id, created_at").eq("id", data.id).maybeSingle();
    if (!req || req.user_id !== context.userId || Date.now() - Date.parse(req.created_at) > 120_000) return { ok: false };
    const { notifyStaffServiceRequest } = await import("./staff-push.server");
    await notifyStaffServiceRequest(req.id);
    return { ok: true };
  });
