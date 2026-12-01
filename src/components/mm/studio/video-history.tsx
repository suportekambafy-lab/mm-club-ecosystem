import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, Play, X } from "lucide-react";
import { listAssets } from "@/lib/studio.functions";
import { VideoPlaylist } from "@/components/mm/video-playlist";
import { MergedDownloadButton } from "@/components/mm/merged-download-button";
import { directDownloadUrl } from "@/lib/download-url";
import { thumbSrc } from "@/components/mm/studio/media-thumb";

type Row = {
  id: string;
  url: string | null;
  thumb_url?: string | null;
  created_at: string;
  metadata?: { status?: string; segments?: Array<{ url?: string }> } | null;
};

function urlsOf(r: Row): string[] {
  const segs = (r.metadata?.segments ?? []).map((s) => s.url).filter((u): u is string => !!u);
  return segs.length > 0 ? segs : r.url ? [r.url] : [];
}

/** All the member's videos, newest first, to watch again or download. */
export function VideoHistory() {
  const list = useServerFn(listAssets);
  const { data = [], isLoading } = useQuery({
    queryKey: ["studio", "assets", "video"],
    queryFn: () => list({ data: { kind: "video" } }) as Promise<Row[]>,
  });
  const [open, setOpen] = useState<Row | null>(null);
  const rows = (data as Row[]).filter((r) => r.metadata?.status !== "failed");

  if (!isLoading && rows.length === 0) return null;

  return (
    <section className="mx-auto max-w-5xl">
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-display text-xl text-foreground">Os teus vídeos</h3>
        {rows.length > 0 && <span className="text-xs text-muted-foreground">{rows.length} vídeo(s)</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {isLoading
          ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="aspect-[9/16] animate-pulse rounded-[18px] bg-surface-2 ring-1 ring-border" />)
          : rows.map((r) => {
              const ready = r.metadata?.status === "ready" || !r.metadata?.status;
              const first = urlsOf(r)[0];
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={!ready || !first}
                  onClick={() => setOpen(r)}
                  className="group relative aspect-[9/16] overflow-hidden rounded-[18px] bg-black ring-1 ring-border transition hover:ring-primary/50"
                >
                  {ready && first ? (
                    <>
                      <video src={first} poster={thumbSrc(first)} muted playsInline preload="none" className="h-full w-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition group-hover:scale-110">
                          <Play className="h-5 w-5 fill-current" />
                        </span>
                      </span>
                    </>
                  ) : (
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-white/70">
                      <Loader2 className="h-5 w-5 animate-spin" /> A criar…
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pt-6 text-left text-[11px] text-white/80">
                    {new Date(r.created_at).toLocaleDateString("pt-PT", { day: "2-digit", month: "short" })}
                  </span>
                </button>
              );
            })}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur" onClick={() => setOpen(null)}>
          <div className="relative w-full max-w-sm space-y-3 rounded-[28px] bg-surface-1 p-4 ring-1 ring-border" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="overflow-hidden rounded-2xl bg-black">
              <VideoPlaylist urls={urlsOf(open)} poster={thumbSrc(urlsOf(open)[0], 720)} className="max-h-[70vh] w-full" />
            </div>
            {urlsOf(open).length > 1 ? (
              <MergedDownloadButton urls={urlsOf(open)} filename={`mm-studio-${open.id}.mp4`} />
            ) : (
              <a
                href={directDownloadUrl(urlsOf(open)[0], `mm-studio-${open.id}.mp4`)}
                download={`mm-studio-${open.id}.mp4`}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
              >
                <Download className="h-4 w-4" /> Descarregar vídeo (MP4)
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
