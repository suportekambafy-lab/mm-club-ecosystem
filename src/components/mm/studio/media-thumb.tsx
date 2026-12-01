import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const VIDEO_RE = /\.(mp4|mov|webm|m4v)(?:$|\?)/i;

/** Ficheiro do nosso Supabase Storage (só esses passam pela rota de miniaturas). */
function isStorageUrl(src: string): boolean {
  return /^https:\/\/[^/]+\/storage\/v1\/object\//.test(src);
}

export function isVideoUrl(src: string | null | undefined): boolean {
  if (!src) return false;
  try {
    return VIDEO_RE.test(new URL(src).pathname);
  } catch {
    return VIDEO_RE.test(src);
  }
}

/**
 * URL de uma miniatura pequena (WebP) em vez do ficheiro original.
 * As fotos do Studio têm ~2300×3500 px (1–2 MB); a miniatura de 480 px tem ~30–60 KB.
 * Para vídeos devolve uma imagem do primeiro segundo.
 */
export function thumbSrc(src: string | null | undefined, w = 480): string | undefined {
  if (!src) return undefined;
  if (!isStorageUrl(src)) return src;
  return `/api/public/studio-thumb?w=${w}&u=${encodeURIComponent(src)}`;
}

/**
 * Imagem leve para grelhas. `src` pode ser uma foto ou um vídeo (mostra um frame).
 * Se a miniatura falhar: foto → carrega o original; vídeo → fica o fundo escuro.
 */
export function Thumb({
  src,
  w = 480,
  className,
  alt = "",
  eager = false,
}: {
  src: string | null | undefined;
  w?: number;
  className?: string;
  alt?: string;
  eager?: boolean;
}) {
  const video = isVideoUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src) return null;
  // Vídeo ainda por criar (o "url" guarda um id do serviço): fundo escuro.
  if (!/^(https?:|blob:|data:|\/)/.test(src) || (failed && video)) return <span className={cn("block h-full w-full bg-black", className)} />;
  return (
    <img
      src={failed ? src : thumbSrc(src, w)}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("h-full w-full object-cover", className)}
    />
  );
}

/**
 * Vídeo de exemplo que só descarrega e toca quando está no ecrã (e pára quando sai).
 * Até lá mostra só a miniatura.
 */
export function LazyAutoplayVideo({ src, poster, className }: { src: string; poster?: string | null; className?: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (visible) setSeen(true);
  }, [visible]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (visible) v.play().catch(() => {});
    else v.pause();
  }, [visible, seen]);
  return (
    <video
      ref={ref}
      src={seen ? src : undefined}
      poster={thumbSrc(poster && !isVideoUrl(poster) ? poster : src, 480)}
      muted
      loop
      playsInline
      autoPlay={visible}
      preload="none"
      className={cn("h-full w-full object-cover", className)}
    />
  );
}
