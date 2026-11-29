import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const MM_CHAT_MODEL = "gpt-4.1";
export const MM_EMBEDDING_MODEL = "text-embedding-3-small";
export const MM_TRANSCRIPTION_MODEL = "gpt-4o-mini-transcribe";

export function createMMOpenAIProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "openai-direct",
    baseURL: OPENAI_BASE_URL,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
}