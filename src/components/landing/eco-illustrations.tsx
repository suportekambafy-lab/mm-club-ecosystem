import type { LucideIcon } from "lucide-react";

/**
 * Painel sóbrio do ecossistema: azul-marinho, linhas finas douradas e um ícone
 * de traço fino. Sem fotos nem desenhos de cenas (o victor achou-os infantis).
 */
export function EcoPanel({ icon: Icon, index }: { icon: LucideIcon; index: number }) {
  const id = `eco-${index}`;
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0B2540]">
      <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <radialGradient id={`${id}-g`} cx="0.5" cy="0.5" r="0.55">
            <stop offset="0" stopColor="#B9915B" stopOpacity="0.16" />
            <stop offset="1" stopColor="#B9915B" stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}-p`} width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0 L0 0 0 24" fill="none" stroke="#FFFFFF" strokeOpacity="0.045" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="400" height="200" fill={`url(#${id}-p)`} />
        <rect width="400" height="200" fill={`url(#${id}-g)`} />
        {[34, 58, 86].map((r, i) => (
          <circle key={r} cx="200" cy="100" r={r} fill="none" stroke="#B9915B" strokeOpacity={0.5 - i * 0.15} strokeWidth="0.8" />
        ))}
        <line x1="0" y1="100" x2="400" y2="100" stroke="#B9915B" strokeOpacity="0.12" strokeWidth="0.8" />
        <circle cx={200 + 86 * Math.cos(-0.7 + index)} cy={100 + 86 * Math.sin(-0.7 + index)} r="2.5" fill="#B9915B" />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <Icon className="h-10 w-10 text-[#D9BC8C]" strokeWidth={1.1} />
      </div>
      <span className="absolute left-6 top-5 font-display text-xs tracking-[0.3em] text-white/45">
        {String(index + 1).padStart(2, "0")}
      </span>
    </div>
  );
}
