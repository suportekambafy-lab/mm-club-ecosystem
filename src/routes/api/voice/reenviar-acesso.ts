// Agente de voz da CloudTalk: POST /api/voice/reenviar-acesso (pedido do victor, 12/12/2026).
// Authorization: Bearer <VOICE_AGENT_API_TOKEN>. Corpo: { nome?, email, telefone? }.
// Resposta só com { ok, status }. Regras em src/lib/voice/.
import { createFileRoute } from "@tanstack/react-router";
import {
  HTTP_STATUS, bearerFrom, clientIpFrom, normalizeVoiceEmail, tokenMatches, voiceBody, type VoiceStatus,
} from "@/lib/voice/voice-access-rules";

function reply(status: VoiceStatus): Response {
  return new Response(JSON.stringify(voiceBody(status)), {
    status: HTTP_STATUS[status],
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/voice/reenviar-acesso")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!tokenMatches(bearerFrom(request.headers.get("authorization")), process.env.VOICE_AGENT_API_TOKEN)) {
          console.warn(`[voice.reenviar-acesso] ${new Date().toISOString()} status=nao_autorizado`);
          return reply("nao_autorizado");
        }
        const ip = clientIpFrom(request.headers);
        let email: string | null = null;
        let status: VoiceStatus = "erro";
        const voice = await import("@/lib/voice/voice-access.server");
        try {
          const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
          email = normalizeVoiceEmail(body?.email);
          if (await voice.overVoiceLimit(email, ip)) status = "limite";
          else if (!email) status = "email_invalido";
          else status = await voice.resendAccessForVoice(email);
        } catch {
          status = "erro";
        }
        await voice.logVoiceRequest({ email, status, ip }).catch(() => {});
        return reply(status);
      },
    },
  },
});
