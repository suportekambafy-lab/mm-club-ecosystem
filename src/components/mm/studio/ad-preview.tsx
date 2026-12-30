import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type AdStyleId = "dynamic" | "dynamic_fast" | "price_panel" | "banner_badge";

export type AdPreviewText = {
  brandName?: string;
  logo?: string | null;
  productName?: string;
  oldPrice?: string;
  newPrice?: string;
  priceTag?: string;
  offerTitle?: string;
  offerLine?: string;
  offerSmall?: string;
  cta?: string;
};

export const AD_EXAMPLE_PHOTOS = ["/studio/ad-examples/cinza.jpg", "/studio/ad-examples/azul.jpg", "/studio/ad-examples/castanho.jpg"];

const ACCENT = "#8B1A1E";

/**
 * Pré-visualização animada da edição (no navegador, sem custo): corta entre as fotos das cores ao
 * ritmo do estilo e põe por cima o mesmo desenho que a montagem real (painel, faixa + selo ou nada),
 * acabando no fecho com a marca. Serve de exemplo para escolher a edição.
 */
export function AdPreview({
  photos,
  style,
  text,
  className,
  paused,
  beatMs,
}: {
  photos: string[];
  style: AdStyleId;
  text: AdPreviewText;
  className?: string;
  paused?: boolean;
  /** Duração de uma batida da música escolhida: os cortes seguem-na (como no vídeo final). */
  beatMs?: number;
}) {
  const list = photos.length >= 2 ? photos : AD_EXAMPLE_PHOTOS;
  const fast = style === "dynamic_fast";
  const step = beatMs
    ? ((fast ? [0.5, 1, 2] : [1, 2, 4]).map((k) => k * beatMs).find((d) => d >= (fast ? 220 : 400)) ?? beatMs * 4)
    : fast
      ? 280
      : 450;
  const cuts = Math.round(6500 / step); // ~6,5 s de cortes e depois o fecho
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (paused) return;
    const endTick = cuts;
    const delay = tick === 0 ? 900 : tick === endTick ? 1800 : step;
    const id = setTimeout(() => setTick((t) => (t >= endTick ? 0 : t + 1)), delay);
    return () => clearTimeout(id);
  }, [tick, step, cuts, paused]);

  const ending = tick === cuts;
  const photo = list[tick % list.length];
  const brand = (text.brandName || "A TUA MARCA").toUpperCase();

  return (
    <div className={cn("relative aspect-[9/16] w-full overflow-hidden bg-neutral-900 font-sans [container-type:inline-size]", className)}>
      {list.map((p) => (
        <img
          key={p}
          src={p}
          alt=""
          referrerPolicy="no-referrer"
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-transform duration-[2000ms] ease-out",
            p === photo && !ending ? "opacity-100" : "opacity-0",
            tick % 2 ? "scale-[1.06]" : "scale-100",
          )}
        />
      ))}

      {!ending && style === "price_panel" && (
        <div className="absolute inset-y-0 left-0 flex w-[38%] flex-col items-center bg-white/95 px-[5%] pt-[12%] text-center text-neutral-900">
          {text.logo ? (
            <img src={text.logo} alt="" referrerPolicy="no-referrer" className="max-h-[7%] w-[80%] object-contain" />
          ) : (
            <div className="w-full truncate text-[clamp(6px,3.6cqw,16px)] font-black tracking-[0.1em]">{brand}</div>
          )}
          <img src={list[0]} alt="" referrerPolicy="no-referrer" className="mt-[18%] aspect-square w-[86%] rounded-sm object-cover" />
          {text.productName && <div className="mt-[10%] line-clamp-2 text-[clamp(6px,4.2cqw,18px)] font-bold uppercase leading-tight">{text.productName}</div>}
          {text.priceTag && (
            <div className="mt-[8%] rounded-sm px-1.5 py-0.5 text-[clamp(5px,3.4cqw,14px)] font-black uppercase text-white" style={{ background: ACCENT }}>
              {text.priceTag}
            </div>
          )}
          {text.oldPrice && <div className="mt-[8%] text-[clamp(7px,5cqw,22px)] font-bold text-neutral-500 line-through">{text.oldPrice}</div>}
          {text.newPrice && (
            <div className="text-[clamp(10px,8cqw,34px)] font-black" style={{ color: ACCENT }}>
              {text.newPrice}
            </div>
          )}
        </div>
      )}

      {!ending && style === "banner_badge" && (
        <>
          <div className="absolute inset-x-0 top-0 py-[4%] text-center text-white" style={{ background: ACCENT }}>
            <div className="text-[clamp(9px,6.4cqw,28px)] font-black uppercase tracking-wide">{text.offerTitle || "Promoção"}</div>
            {text.offerLine && <div className="text-[clamp(6px,4.2cqw,18px)] font-bold uppercase">{text.offerLine}</div>}
          </div>
          {(text.newPrice || text.oldPrice) && (
            <div
              className="absolute bottom-[8%] right-[6%] flex aspect-square w-[30%] flex-col items-center justify-center rounded-full text-white shadow-lg"
              style={{ background: ACCENT }}
            >
              {text.oldPrice && <div className="text-[clamp(6px,4.2cqw,18px)] font-bold line-through opacity-80">{text.oldPrice}</div>}
              {text.newPrice && <div className="text-[clamp(9px,6.4cqw,28px)] font-black">{text.newPrice}</div>}
            </div>
          )}
        </>
      )}

      {ending && (
        <div className="absolute inset-0 flex animate-in fade-in flex-col items-center justify-center gap-[3%] bg-white px-[8%] text-center text-neutral-900 duration-500">
          {text.logo ? (
            <img src={text.logo} alt="" referrerPolicy="no-referrer" className="max-h-[10%] w-[60%] object-contain" />
          ) : (
            <div className="text-[clamp(11px,8cqw,36px)] font-black tracking-[0.14em]">{brand}</div>
          )}
          {style !== "dynamic" && style !== "dynamic_fast" && text.offerTitle && (
            <div className="mt-[4%] text-[clamp(9px,6.4cqw,28px)] font-black uppercase">{text.offerTitle}</div>
          )}
          {text.offerLine && <div className="text-[clamp(7px,5cqw,22px)] font-bold uppercase">{text.offerLine}</div>}
          {text.offerSmall && <div className="text-[clamp(5px,3.4cqw,14px)] font-semibold uppercase tracking-[0.3em] text-neutral-500">{text.offerSmall}</div>}
          <div className="mt-[5%] rounded-sm px-[8%] py-[2.5%] text-[clamp(6px,4.2cqw,18px)] font-black uppercase text-white" style={{ background: "#111" }}>
            {text.cta || "Comprar agora"}
          </div>
        </div>
      )}
    </div>
  );
}
