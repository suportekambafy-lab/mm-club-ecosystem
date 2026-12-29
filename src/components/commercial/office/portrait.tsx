import { useEffect, useRef } from "react";
import type { Look } from "@/lib/commercial/office/look";
import { AV_H, AV_W, avatarSprite } from "./pixel";

/** O boneco de uma pessoa: só a cara (painéis) ou o corpo inteiro (editor). */
export function Portrait({
  look,
  full,
  className,
}: {
  look: Look;
  full?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const h = full ? AV_H : 19;
  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, AV_W, AV_H);
    g.drawImage(avatarSprite(look, "down", 0, false), 0, full ? 0 : -3);
  }, [look, full]);
  return <canvas ref={ref} width={AV_W} height={h} className={className} aria-hidden="true" />;
}
