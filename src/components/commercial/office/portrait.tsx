import { createContext, useContext, useEffect, useRef, useState } from "react";
import { HELPER } from "@/lib/commercial/office/helper";
import type { Look } from "@/lib/commercial/office/look";
import { AV_H, AV_W, avatarSprite, bellSprite, BELL_W, robotSprite } from "./pixel";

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

/** A foto de perfil de cada pessoa. Sem isto (na demonstração) mostra-se a cara do boneco. */
export const Photos = createContext<((id: string) => string | null | undefined) | null>(null);

/** A cara de uma pessoa nos painéis: a foto real ou, a quem não tem foto, as iniciais. */
export function PersonPhoto({ p }: { p: { id: string; name: string; look: Look } }) {
  const photoOf = useContext(Photos);
  const [broken, setBroken] = useState<string | null>(null);
  if (p.id === HELPER.id) return <RobotFace />;
  if (!photoOf) return <Portrait look={p.look} />;
  const src = photoOf(p.id);
  if (src && src !== broken)
    return <img className="of-photo" src={src} alt="" onError={() => setBroken(src)} />;
  const words = p.name.trim().split(/\s+/);
  const initials = (words[0]?.[0] ?? "?") + (words.length > 1 ? words[words.length - 1][0] : "");
  return (
    <span className="of-photo of-initials" aria-hidden="true">
      {initials.toUpperCase()}
    </span>
  );
}

/** A cara do robô assistente. */
function RobotFace() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current?.getContext("2d")?.drawImage(robotSprite("down", 0, false), 0, 0);
  }, []);
  return (
    <span className="of-photo of-robot" aria-hidden="true">
      <canvas ref={ref} width={AV_W} height={20} />
    </span>
  );
}

/** O mesmo sino que está na entrada do escritório. */
export function BellIcon() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current?.getContext("2d")?.drawImage(bellSprite(0), -4, 0);
  }, []);
  return <canvas ref={ref} width={BELL_W - 8} height={29} className="of-bell" aria-hidden="true" />;
}
