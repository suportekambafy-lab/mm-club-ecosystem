import { APICallError, generateText } from "ai";
import { createMMOpenAIProvider, MM_CHAT_MODEL } from "@/lib/mm-inteligence-openai.server";
import { HELPER_SYSTEM, type Talk } from "./helper";

/** Uma falha que se pode mostrar a quem perguntou. */
export class HelperError extends Error {}

/** Faz a pergunta à IA. Os dados do escritório vão só na última mensagem e nunca ficam guardados aqui. */
export async function askHelper(talk: Talk, facts: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new HelperError("O Max não está ligado neste momento.");
  try {
    const { text } = await generateText({
      model: createMMOpenAIProvider(apiKey)(MM_CHAT_MODEL),
      system: HELPER_SYSTEM,
      messages: talk.map((m, i) => ({
        role: m.role,
        content: i === talk.length - 1 ? `${facts}\n\n${m.text}` : m.text,
      })),
      maxOutputTokens: 1200,
      temperature: 0.4,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(45_000),
    });
    if (!text.trim())
      throw new HelperError("Não consigo ajudar com isso. Pergunta de outra maneira.");
    return text.trim();
  } catch (e) {
    if (e instanceof HelperError) throw e;
    const status = APICallError.isInstance(e) ? e.statusCode : undefined;
    console.error("[office-assistente]", status ?? (e as Error).name);
    throw new HelperError(
      status === 429
        ? "O Max está com muitos pedidos. Tenta daqui a um minuto."
        : "O Max não conseguiu responder agora. Tenta outra vez.",
    );
  }
}
