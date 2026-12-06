import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { createFileRoute } from "@tanstack/react-router";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import { HUMAN_MARKER, textOf } from "@/lib/support-messages";
import { parseChatMessages } from "@/lib/security/chat-input";
import { QUEUE_NOTICE, routeMemberMessage } from "@/lib/support-routing";

type SupportRequestBody = { messages?: unknown };

/** Resposta sem IA: só o aviso (se houver), já gravado com o mesmo id. */
function noticeResponse(notice: { id: string; text: string } | null): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({
        type: "start",
        messageId: notice?.id ?? crypto.randomUUID(),
        messageMetadata: { kind: "system" },
      });
      if (notice) {
        writer.write({ type: "text-start", id: "notice" });
        writer.write({ type: "text-delta", id: "notice", delta: notice.text });
        writer.write({ type: "text-end", id: "notice" });
      }
      writer.write({ type: "finish" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

export const Route = createFileRoute("/api/support")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { requireRequestUser } = await import("@/lib/api-auth.server");
        const auth = await requireRequestUser(request);
        if ("denied" in auth) return auth.denied;

        const { messages: rawMessages } = (await request.json()) as SupportRequestBody;
        let messages: UIMessage[];
        try {
          messages = parseChatMessages(rawMessages);
        } catch {
          return new Response("Mensagem inválida.", { status: 400 });
        }

        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        const lastUserText = lastUser ? textOf(lastUser) : "";
        if (!lastUser || !lastUserText) return new Response("Mensagem inválida.", { status: 400 });

        const store = await import("@/lib/support-store.server");
        const user = { id: auth.user.id, email: auth.user.email ?? null };
        const thread = await store.ensureThread(user.id, user.email);

        // Guarda logo a pergunta (id estável: re-tentativas não duplicam).
        // Só a última mensagem do membro vem do browser; o resto do histórico
        // é lido da base.
        // Gravar a mensagem e ler a presença da equipa ao mesmo tempo (mais rápido).
        const [, agents] = await Promise.all([
          store.insertMessage({
            threadId: thread.id,
            userId: user.id,
            clientId: String(lastUser.id || `user-${Date.now()}`),
            role: "user",
            content: lastUserText,
          }),
          store.listAgentPresence(),
        ]);
        const now = new Date().toISOString();
        const basePatch = { last_message_at: now, last_member_message_at: now, email: user.email };

        const route = routeMemberMessage(thread, agents);

        const push = await import("@/lib/support-push.server");

        if (route.kind === "agent") {
          await Promise.all([
            store.updateThread(thread.id, basePatch),
            store.refreshMessageCount(thread.id),
            // App MM Atendimento: avisa só o atendente desta conversa.
            thread.assigned_agent_id
              ? push.notifySupportTeamQuick(
                  { kind: "agent_message", threadId: thread.id, agentId: thread.assigned_agent_id },
                  user.id,
                  lastUserText,
                )
              : Promise.resolve(),
          ]);
          return noticeResponse(null);
        }

        if (route.kind === "queue") {
          const notice = route.announce
            ? { id: `system-${crypto.randomUUID()}`, text: QUEUE_NOTICE }
            : null;
          await Promise.all([
            store.updateThread(thread.id, {
              ...basePatch,
              status: "queued",
              assigned_agent_id: null,
              ...(route.resetQueue ? { queued_at: now, ai_fallback_at: null, handled: false } : {}),
            }),
            notice
              ? store.insertMessage({
                  threadId: thread.id,
                  userId: user.id,
                  clientId: notice.id,
                  role: "system",
                  content: notice.text,
                })
              : Promise.resolve(),
          ]);
          void store.refreshMessageCount(thread.id);
          // App MM Atendimento: avisa quem está de turno.
          await push.notifySupportTeamQuick(
            { kind: route.announce ? "queued" : "queue_message", threadId: thread.id },
            user.id,
            lastUserText,
          );
          return noticeResponse(notice);
        }

        // A IA responde.
        await store.updateThread(thread.id, {
          ...basePatch,
          ...(route.keepQueued
            ? {
                status: "queued",
                assigned_agent_id: null,
                queued_at: thread.queued_at ?? now,
                ai_fallback_at: thread.ai_fallback_at ?? now,
              }
            : { status: "bot", assigned_agent_id: null }),
        });

        const { aiKey, buildSupportSystem, SUPPORT_MODEL, toModelMessages } =
          await import("@/lib/support-ai.server");
        const key = aiKey();
        if (!key) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        const history = await store.loadMessages(thread.id, 60);
        const { buildSupportTools } = await import("@/lib/support-tools.server");
        const origin = new URL(request.url).origin;
        const gateway = createLovableAiGatewayProvider(key);
        const result = streamText({
          model: gateway(SUPPORT_MODEL),
          system: await buildSupportSystem(user, lastUserText, key),
          messages: toModelMessages(history),
          tools: buildSupportTools(user, origin),
          stopWhen: stepCountIs(5),
          // Falhas transitórias do gateway (429/5xx) são re-tentadas com backoff.
          maxRetries: 3,
          onError: (err) => {
            console.error("[api.support] streamText failed", err);
          },
        });

        return result.toUIMessageStreamResponse({
          generateMessageId: () => crypto.randomUUID(),
          onEnd: async ({ responseMessage }) => {
            try {
              const text = textOf(responseMessage);
              if (!text) return;
              await store.insertMessage({
                threadId: thread.id,
                userId: user.id,
                clientId: responseMessage.id,
                role: "assistant",
                content: text.replace(HUMAN_MARKER, ""),
              });
              const at = new Date().toISOString();
              await store.updateThread(thread.id, {
                last_message_at: at,
                ...(text.includes(HUMAN_MARKER) ? { escalated: true, handled: false } : {}),
              });
              if (text.includes(HUMAN_MARKER) && thread.status !== "queued" && thread.status !== "active") {
                // App MM Atendimento: o membro pediu uma pessoa.
                await push.notifySupportTeam({ kind: "escalated", threadId: thread.id }, user.id, lastUserText);
              }
              if (text.includes(HUMAN_MARKER)) {
                // Passou para humano: fica na fila do portal; a IA continua até alguém pegar.
                const fresh = await store.getThreadById(thread.id);
                if (fresh && (fresh.status === "bot" || fresh.status === "closed")) {
                  await store.updateThread(thread.id, {
                    status: "queued",
                    queued_at: at,
                    ai_fallback_at: at,
                  });
                }
              }
              await store.refreshMessageCount(thread.id);
            } catch (err) {
              console.error("[api.support] persist reply failed", err);
            }
          },
        });
      },
    },
  },
});
