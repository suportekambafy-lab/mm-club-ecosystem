/**
 * Disparo manual de SMS aos inscritos de hoje (victor, 20/12/2026 20:21: "dispare já").
 * GET ?k=<INTEGRAX_TOKEN>&preset=comecamos|ao_vivo[&acao=contar]. Só aceita o token da IntegraX (fica no servidor).
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/sms-manual")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const { smsConfig, manualSmsTargets, sendManualSms } = await import("@/lib/workshop/sms.server");
        const { SMS_MANUAL_PRESETS } = await import("@/lib/workshop/sms-rules");
        const token = smsConfig().token;
        if (!token || url.searchParams.get("k") !== token) return new Response("forbidden", { status: 403 });
        if (url.searchParams.get("acao") === "contar") return Response.json({ count: (await manualSmsTargets()).length });
        const preset = SMS_MANUAL_PRESETS.find((p) => p.id === url.searchParams.get("preset"));
        if (!preset) return Response.json({ ok: false, error: "preset" }, { status: 400 });
        return Response.json(await sendManualSms(preset.text));
      },
    },
  },
});
