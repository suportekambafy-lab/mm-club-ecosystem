import { useState } from "react";
import { Play } from "lucide-react";

/** Depoimentos em vídeo (YouTube Shorts). O vídeo só carrega quando a pessoa toca. */
export const TESTIMONIAL_VIDEOS = ["-bQOzQ-RZ1o", "M3LaE_ata1E", "mQR4PPzSH_s", "_NMZ5Q_xL7M"];

const THUMBS = ["oardefault", "maxresdefault", "hqdefault"];

function VideoCard({ id, index }: { id: string; index: number }) {
  const [playing, setPlaying] = useState(false);
  const [thumb, setThumb] = useState(0);

  return (
    <div className="relative aspect-[9/16] w-[calc((100%-12px)/2.15)] shrink-0 snap-start overflow-hidden rounded-xl bg-[#072135] ring-1 ring-border sm:w-auto sm:rounded-2xl">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`}
          title={`Depoimento ${index + 1} de aluno MM Club`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Ver depoimento ${index + 1}`}
          className="group absolute inset-0 h-full w-full"
        >
          <img
            src={`https://i.ytimg.com/vi/${id}/${THUMBS[thumb]}.jpg`}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setThumb((t) => Math.min(t + 1, THUMBS.length - 1))}
            className="h-full w-full scale-[1.01] object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#072135]/70 via-transparent to-transparent" />
          <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform group-hover:scale-110 sm:h-16 sm:w-16">
            <Play className="ml-0.5 h-6 w-6 fill-current" />
          </span>
        </button>
      )}
    </div>
  );
}

export function VideoTestimonialsGrid() {
  return (
    <div className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
      {TESTIMONIAL_VIDEOS.map((id, i) => (
        <VideoCard key={id} id={id} index={i} />
      ))}
    </div>
  );
}
