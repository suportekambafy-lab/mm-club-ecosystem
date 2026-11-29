import { createFileRoute } from "@tanstack/react-router";
import { MM_TRANSCRIPTION_MODEL, OPENAI_BASE_URL } from "@/lib/mm-inteligence-openai.server";

const MAX_BYTES = 25 * 1024 * 1024;

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { requireRequestUser } = await import("@/lib/api-auth.server");
        const auth = await requireRequestUser(request);
        if ("denied" in auth) return auth.denied;

        const key = process.env['OPENAI_API_KEY'];
        if (!key) return new Response("A transcrição está temporariamente indisponível.", { status: 503 });

        const form = await request.formData();
        const file = form.get("file");
        if (!(file instanceof File) || file.size === 0) {
          return new Response("Audio file is required", { status: 400 });
        }
        if (file.size > MAX_BYTES) {
          return new Response("Audio too large (max 25MB)", { status: 413 });
        }

        const mime = (file.type || "audio/webm").split(";")[0];
        const extMap: Record<string, string> = {
          "audio/webm": "webm",
          "audio/mp4": "mp4",
          "audio/mpeg": "mp3",
          "audio/wav": "wav",
          "audio/x-wav": "wav",
          "audio/ogg": "ogg",
          "audio/aac": "aac",
          "audio/flac": "flac",
        };
        const ext = extMap[mime] ?? "webm";

        const upstream = new FormData();
        upstream.append("model", MM_TRANSCRIPTION_MODEL);
        upstream.append("file", file, `recording.${ext}`);

        const res = await fetch(`${OPENAI_BASE_URL}/audio/transcriptions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}` },
          body: upstream,
        });

        if (!res.ok) {
          console.error(`Transcription failed [${res.status}]`);
          return new Response("Não foi possível transcrever o áudio. Tenta novamente.", {
            status: res.status,
          });
        }

        const data = (await res.json()) as { text?: string };
        return Response.json({ text: data.text ?? "" });
      },
    },
  },
});
