import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles } from "lucide-react";
import { getStudioShowcase, type ShowcaseItem, type StudioShowcase } from "@/lib/studio-showcase.functions";
import { cn } from "@/lib/utils";
import { isVideoUrl, Thumb, thumbSrc } from "@/components/mm/studio/media-thumb";

export type ShowcaseTool = keyof StudioShowcase;
export type { ShowcaseItem };

/** Exemplos da equipa MM Club (iguais para todos os membros). */
export function useStudioShowcase() {
  const fetchShowcase = useServerFn(getStudioShowcase);
  return useQuery({
    queryKey: ["studio", "showcase"],
    queryFn: () => fetchShowcase({ data: undefined as never }),
    staleTime: 5 * 60_000,
  });
}

const TILE: Record<ShowcaseTool, string> = {
  photo: "aspect-[4/5] w-[38%] sm:w-[24%] lg:w-[17%]",
  video: "aspect-[9/16] w-[30%] sm:w-[19%] lg:w-[13%]",
  swap: "aspect-[9/16] w-[30%] sm:w-[19%] lg:w-[13%]",
  logo: "aspect-square w-[38%] sm:w-[24%] lg:w-[17%]",
  avatar: "aspect-[3/4] w-[36%] sm:w-[22%] lg:w-[15%]",
  thumbnail: "aspect-video w-[62%] sm:w-[40%] lg:w-[28%]",
};

const TITLE: Record<ShowcaseTool, string> = {
  photo: "Fotos feitas no MM Studio",
  video: "Vídeos feitos no MM Studio",
  swap: "Vídeos com pessoa trocada",
  logo: "Logotipos feitos no MM Studio",
  avatar: "Avatares feitos no MM Studio",
  thumbnail: "Thumbnails feitas no MM Studio",
};

/** Faixa de exemplos no topo de cada ferramenta, para a página não começar vazia. */
export function ToolShowcase({ tool, className }: { tool: ShowcaseTool; className?: string }) {
  const { data } = useStudioShowcase();
  const items = data?.[tool] ?? [];
  if (items.length === 0) return null;
  return (
    <section className={cn("space-y-3", className)}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5 text-primary" /> {TITLE[tool]}
      </p>
      <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:scroll-px-0 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        {items.map((it) => (
          <ShowcaseTile key={it.id} item={it} className={TILE[tool]} />
        ))}
      </div>
    </section>
  );
}

export function ShowcaseMedia({ item, className }: { item: ShowcaseItem; className?: string }) {
  if (item.video) {
    return (
      <video
        src={item.url}
        poster={thumbSrc(item.thumb && !isVideoUrl(item.thumb) ? item.thumb : item.url)}
        muted
        autoPlay
        loop
        playsInline
        preload="metadata"
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }
  return <Thumb src={item.thumb ?? item.url} className={className} />;
}

function ShowcaseTile({ item, className }: { item: ShowcaseItem; className?: string }) {
  return (
    <div className={cn("relative shrink-0 snap-start overflow-hidden rounded-[18px] bg-surface-2 ring-1 ring-border", className)}>
      <ShowcaseMedia item={item} />
    </div>
  );
}
