import { createFileRoute } from "@tanstack/react-router";
import { MM_EMBEDDING_MODEL, OPENAI_BASE_URL } from "@/lib/mm-inteligence-openai.server";

export const Route = createFileRoute("/api/knowledge/search")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { requireRequestUser } = await import("@/lib/api-auth.server");
        const auth = await requireRequestUser(request);
        if ("denied" in auth) return auth.denied;

        try {
          const { query, match_count } = (await request.json()) as {
            query?: string;
            match_count?: number;
          };
          const q = (query ?? "").trim();
          if (!q) return Response.json({ results: [] });

          const key = process.env['OPENAI_API_KEY'];
          if (!key) return new Response("A pesquisa está temporariamente indisponível.", { status: 503 });

          const embRes = await fetch(`${OPENAI_BASE_URL}/embeddings`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
            body: JSON.stringify({ model: MM_EMBEDDING_MODEL, input: q }),
          });
          if (!embRes.ok) return Response.json({ results: [] });
          const embJson = (await embRes.json()) as { data: Array<{ embedding: number[] }> };
          const emb = embJson.data[0]?.embedding;
          if (!emb) return Response.json({ results: [] });

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: matches } = await supabaseAdmin.rpc("match_lesson_chunks", {
            query_embedding: emb as unknown as string,
            match_count: Math.min(Math.max(match_count ?? 6, 1), 10),
            min_similarity: 0.3,
          });

          // Nome do curso/módulo vem do catálogo (course_title costuma vir vazio).
          const { loadEffectiveCourses, describeLessonRef } = await import("@/lib/jade-catalog.server");
          const catalog = Array.isArray(matches) && matches.length ? await loadEffectiveCourses() : [];
          const results = Array.isArray(matches)
            ? matches.map((m: any) => ({
                course: catalog.find((c) => c.id === m.course_id)?.title ?? m.course_title ?? null,
                lesson: describeLessonRef(catalog, m),
                content: m.content ?? "",
              }))
            : [];
          return Response.json({ results });
        } catch (e) {
          return Response.json({ results: [] });
        }
      },
    },
  },
});
