import { createFileRoute } from "@tanstack/react-router";

/**
 * Miniatura pequena de uma foto ou vídeo do Supabase Storage (MM Studio).
 * GET /api/public/studio-thumb?u=<url assinado do storage>&w=480
 * O URL assinado já é a credencial (quem o tem já vê o ficheiro), por isso a rota é pública.
 * A resposta fica em cache na CDN e no navegador (o URL assinado não muda).
 */
export const Route = createFileRoute("/api/public/studio-thumb")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const q = new URL(request.url).searchParams;
        const src = q.get("u") ?? "";
        const w = Math.min(960, Math.max(120, Math.round(Number(q.get("w")) || 480)));
        const { isAllowedSource, makeThumb, VIDEO_RE } = await import("@/lib/media-thumb.server");
        if (!isAllowedSource(src)) return new Response("Bad source", { status: 400 });
        const thumb = await makeThumb(src, w);
        if (!thumb) {
          // Vídeo sem frame: nada (o ecrã mostra um fundo escuro com o botão play).
          if (VIDEO_RE.test(new URL(src).pathname)) return new Response("No frame", { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
          // Foto sem miniatura: o navegador carrega o original (comportamento antigo).
          return new Response(null, { status: 302, headers: { Location: src, "Cache-Control": "public, max-age=300" } });
        }
        return new Response(new Blob([thumb.bytes as BlobPart]), {
          headers: {
            "Content-Type": thumb.type,
            "Cache-Control": "public, max-age=31536000, immutable",
            "CDN-Cache-Control": "public, max-age=31536000, immutable",
            "Access-Control-Allow-Origin": "*",
            "Timing-Allow-Origin": "*",
          },
        });
      },
    },
  },
});
