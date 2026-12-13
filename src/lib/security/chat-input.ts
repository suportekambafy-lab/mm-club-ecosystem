import { z } from "zod";
import type { UIMessage } from "ai";

/** Maximum length of the member's new message (the last one). */
export const MAX_NEW_MESSAGE_CHARS = 20000;
/** Older messages in the history are cut to this length, never rejected. */
const MAX_HISTORY_PART_CHARS = 20000;

const message = z.object({
  id: z.string().min(1).max(200),
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.object({ type: z.string().max(100), text: z.string().max(200000).optional() }).passthrough()).max(200),
});

/**
 * Conversation is untrusted text, never system instructions or tool results.
 * There is no limit on how many messages a conversation can have: long
 * conversations are kept whole, and only the model input is trimmed later
 * (see trimForModel).
 */
export function parseChatMessages(input: unknown): UIMessage[] {
  const rows = z.array(message).min(1).parse(input);
  const lastIndex = rows.length - 1;
  const clean: UIMessage[] = rows.map((row, index) => ({
    id: row.id,
    role: row.role,
    parts: row.parts.flatMap((part) => {
      if (part.type !== "text" || typeof part.text !== "string") return [];
      if (index === lastIndex) {
        if (part.text.length > MAX_NEW_MESSAGE_CHARS) throw new Error("Mensagem demasiado longa.");
        return [{ type: "text" as const, text: part.text }];
      }
      return [{ type: "text" as const, text: part.text.slice(0, MAX_HISTORY_PART_CHARS) }];
    }),
  }));
  if (clean.at(-1)?.role !== "user" || clean.at(-1)?.parts.length === 0) throw new Error("Mensagem inválida.");
  return clean;
}

function textLength(m: UIMessage): number {
  return m.parts.reduce((n, p) => n + (p.type === "text" ? p.text.length : 0), 0);
}

/**
 * Keeps only the most recent part of a long conversation for the model, so a
 * conversation can grow without limit and still fit the model's context.
 * Always keeps the last message (the member's new question).
 */
export function trimForModel(
  messages: UIMessage[],
  { maxMessages = 40, maxChars = 60000 }: { maxMessages?: number; maxChars?: number } = {},
): UIMessage[] {
  const out: UIMessage[] = [];
  let chars = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.parts.length === 0) continue;
    const len = textLength(m);
    if (out.length > 0 && (out.length >= maxMessages || chars + len > maxChars)) break;
    out.unshift(m);
    chars += len;
  }
  // The model expects the conversation to start with the member.
  while (out.length > 1 && out[0].role !== "user") out.shift();
  return out;
}
