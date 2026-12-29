import Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_SYSTEM, type Talk } from "./claude";

/** Uma falha que se pode mostrar a quem perguntou. */
export class ClaudeError extends Error {}

/** Faz a pergunta ao Claude. Os dados do escritório vão só na última mensagem e nunca ficam guardados. */
export async function askClaude(talk: Talk, facts: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey)
    throw new ClaudeError("O Claude ainda não está ligado: falta a chave dele na Vercel.");
  const client = new Anthropic({ apiKey, timeout: 50_000, maxRetries: 1 });
  try {
    const res = await client.beta.messages.create({
      model: "claude-opus-5-6",
      max_tokens: 8000,
      output_config: { effort: "low" },
      // Se um filtro recusar por engano, outro modelo do Claude responde.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: CLAUDE_SYSTEM,
      messages: talk.map((m, i) => ({
        role: m.role,
        content: i === talk.length - 1 ? `${facts}\n\n${m.text}` : m.text,
      })),
    });
    const text = res.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
    if (res.stop_reason === "refusal" || !text)
      throw new ClaudeError("Não consigo ajudar com isso. Pergunta de outra maneira.");
    return text;
  } catch (e) {
    if (e instanceof ClaudeError) throw e;
    if (
      e instanceof Anthropic.AuthenticationError ||
      e instanceof Anthropic.PermissionDeniedError
    ) {
      console.error("[office-claude] chave recusada", e.status);
      throw new ClaudeError("A chave do Claude não foi aceite. É preciso vê-la na Vercel.");
    }
    if (e instanceof Anthropic.RateLimitError)
      throw new ClaudeError("O Claude está com muitos pedidos. Tenta daqui a um minuto.");
    if (e instanceof Anthropic.APIError)
      console.error("[office-claude]", e.status, e.name, e.message.slice(0, 200));
    else console.error("[office-claude]", (e as Error).name);
    throw new ClaudeError("O Claude não conseguiu responder agora. Tenta outra vez.");
  }
}
