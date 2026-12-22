// Jade, agente de voz da ElevenLabs: POST /api/voice/enviar-replay (pedido do victor, 14/12/2026).
// Authorization: Bearer <VOICE_AGENT_API_TOKEN>. Corpo: { nome, email }.
// Resposta { estado: "enviado" | "email_invalido" | "limite" | "erro" }, sempre 200 para a Jade
// conseguir ler o estado; só um token em falta ou errado dá 401, sem corpo. Regras em src/lib/voice/.
import { createFileRoute } from "@tanstack/react-router";
import {
  bearerFrom, cleanName, normalizeVoiceEmail, replayBody, replayUrlFrom, replayUrlProblem, tokenMatches, type ReplayStatus,
} from "@/lib/voice/voice-replay-rules";

function reply(estado: ReplayStatus, detalhe?: string): Response {
  return new Response(JSON.stringify(replayBody(estado, detalhe)), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/voice/enviar-replay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!tokenMatches(bearerFrom(request.headers.get("authorization")), process.env.VOICE_AGENT_API_TOKEN)) {
          console.warn(`[voice.enviar-replay] ${new Date().toISOString()} estado=nao_autorizado`);
          return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
        }
        const voice = await import("@/lib/voice/voice-replay.server");
        let email: string | null = null;
        let estado: ReplayStatus = "erro";
        let detalhe: string | undefined;
        try {
          const body = (await request.json().catch(() => null)) as { nome?: unknown; email?: unknown } | null;
          email = normalizeVoiceEmail(body?.email);
          const replayUrl = replayUrlFrom(process.env.REPLAY_WORKSHOP_URL);
          if (!email) estado = "email_invalido";
          else if (!replayUrl) {
            estado = "erro";
            detalhe = "replay_nao_configurado";
            console.error(`[voice.enviar-replay] REPLAY_WORKSHOP_URL ${replayUrlProblem(process.env.REPLAY_WORKSHOP_URL)} (tamanho ${process.env.REPLAY_WORKSHOP_URL?.length ?? 0})`);
          } else {
            // Quem respondeu à pergunta do investimento recebe o replay do seu grupo.
            const { ownReplayForEmail } = await import("@/lib/workshop/segments.server");
            const own = await ownReplayForEmail(email).catch(() => null);
            estado = await voice.sendReplayForVoice({ email, name: cleanName(body?.nome), replayUrl: own ?? replayUrl });
          }
        } catch {
          estado = "erro";
        }
        await voice.logReplayRequest({ email, estado, detalhe }).catch(() => {});
        return reply(estado, detalhe);
      },
    },
  },
});
