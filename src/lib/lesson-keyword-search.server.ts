/**
 * Backup for the lesson search: finds transcript excerpts by the words of the question.
 * Used when embeddings (OpenAI) are unavailable, so MM Inteligence still knows the lessons.
 */
export type KeywordChunk = {
  course_id: string;
  lesson_id: string;
  course_title: string | null;
  lesson_title: string | null;
  content: string;
  start_seconds: number | null;
};

const STOPWORDS = new Set(
  ("para como mais mas pelo pela pelos pelas este esta isto esse essa isso aquele aquela aquilo quando onde qual quais quem " +
    "porque porquê sobre entre depois antes ainda também tambem muito muita minha meus minhas tenho tens temos fazer faço faco " +
    "quero queres podes posso pode seria sera estou está esta estao são sao uma uns umas dos das nos nas com sem que não nao sim " +
    "aula aulas curso cursos modulo módulo explica explicar ajuda ajudar diz dizer saber preciso resumo obrigado obrigada bom dia tarde noite ola olá")
    .split(" ")
    .map(plain),
);

function plain(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Up to 8 meaningful words of the question, without accents. */
export function searchWords(query: string): string[] {
  const words = plain(query).match(/[a-z0-9]{3,}/g) ?? [];
  return [...new Set(words)].filter((w) => !STOPWORDS.has(w)).slice(-8);
}

/** Best excerpts first: words that few excerpts mention count more. */
export function rankChunks<T extends { content: string }>(chunks: T[], words: string[], count: number): T[] {
  const texts = chunks.map((c) => plain(c.content));
  const weight = words.map((w) => {
    const hits = texts.filter((t) => t.includes(w)).length;
    return hits ? Math.log(1 + chunks.length / hits) : 0;
  });
  return chunks
    .map((chunk, i) => ({ chunk, score: words.reduce((s, w, k) => s + (texts[i].includes(w) ? weight[k] : 0), 0) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((r) => r.chunk);
}

export async function searchLessonsByKeyword(query: string, count: number): Promise<KeywordChunk[]> {
  const words = searchWords(query);
  if (!words.length) return [];
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // "_" stands for any letter: "trafego" also finds "tráfego".
    const filter = words.map((w) => `content.ilike.%${w.replace(/[aeiouc]/g, "_")}%`).join(",");
    const { data, error } = await supabaseAdmin
      .from("lesson_transcript_chunks")
      .select("course_id,lesson_id,course_title,lesson_title,content,start_seconds")
      .or(filter)
      .limit(600);
    if (error) throw new Error(error.message);
    return rankChunks((data ?? []) as KeywordChunk[], words, count);
  } catch (e) {
    console.error("[lesson-keyword-search] failed", e instanceof Error ? e.message : "error");
    return [];
  }
}
