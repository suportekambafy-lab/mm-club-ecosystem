/**
 * Ilustrações do ecossistema (sem fotos de pessoas), desenhadas em SVG na
 * paleta das páginas dos programas: azul-marinho, branco e dourado.
 */
const N = "#0B2540"; // azul-marinho
const N2 = "#16365A";
const N3 = "#24507F";
const G = "#B9915B"; // dourado
const G2 = "#D9BC8C";
const W = "#FFFFFF";
const L = "#EEF2F7"; // linhas claras

export type EcoKind = "academia" | "ia" | "comunidade" | "lives" | "studio" | "servicos";

function Frame({ children, id }: { children: React.ReactNode; id: string }) {
  return (
    <svg viewBox="0 0 400 200" className="h-full w-full" role="img" aria-hidden preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={N2} />
          <stop offset="1" stopColor={N} />
        </linearGradient>
        <radialGradient id={`glow-${id}`} cx="0.7" cy="0.25" r="0.6">
          <stop offset="0" stopColor={G} stopOpacity="0.35" />
          <stop offset="1" stopColor={G} stopOpacity="0" />
        </radialGradient>
        <pattern id={`dots-${id}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill={W} opacity="0.07" />
        </pattern>
      </defs>
      <rect width="400" height="200" fill={`url(#bg-${id})`} />
      <rect width="400" height="200" fill={`url(#dots-${id})`} />
      <rect width="400" height="200" fill={`url(#glow-${id})`} />
      {children}
    </svg>
  );
}

function Academia() {
  return (
    <Frame id="ac">
      {/* ecrã com aula */}
      <rect x="70" y="34" width="190" height="122" rx="10" fill={W} />
      <rect x="80" y="44" width="170" height="86" rx="6" fill={N3} />
      <circle cx="165" cy="87" r="18" fill={G} />
      <path d="M159 78 L175 87 L159 96 Z" fill={N} />
      <rect x="80" y="138" width="170" height="5" rx="2.5" fill={L} />
      <rect x="80" y="138" width="110" height="5" rx="2.5" fill={G} />
      {/* lista de módulos */}
      <g>
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(278 ${46 + i * 36})`}>
            <rect width="80" height="28" rx="6" fill={W} opacity={i === 2 ? 0.55 : 1} />
            <circle cx="14" cy="14" r="7" fill={i < 2 ? G : L} />
            {i < 2 && <path d="M10.5 14 L13 16.5 L17.5 11.5" stroke={N} strokeWidth="2" fill="none" strokeLinecap="round" />}
            <rect x="27" y="9" width="44" height="4" rx="2" fill={N} opacity="0.7" />
            <rect x="27" y="16" width="30" height="3" rx="1.5" fill={N} opacity="0.3" />
          </g>
        ))}
      </g>
      {/* certificado */}
      <g transform="translate(30 120) rotate(-8)">
        <rect width="58" height="42" rx="4" fill={G2} />
        <rect x="6" y="7" width="34" height="4" rx="2" fill={N} opacity="0.6" />
        <rect x="6" y="15" width="24" height="3" rx="1.5" fill={N} opacity="0.35" />
        <circle cx="44" cy="30" r="8" fill={G} />
        <path d="M40 37 L38 46 L44 42 L50 46 L48 37" fill={G} />
      </g>
    </Frame>
  );
}

function Ia() {
  return (
    <Frame id="ia">
      {/* conversa */}
      <rect x="60" y="34" width="150" height="34" rx="12" fill={W} />
      <rect x="74" y="46" width="96" height="5" rx="2.5" fill={N} opacity="0.65" />
      <rect x="74" y="55" width="60" height="4" rx="2" fill={N} opacity="0.3" />
      <rect x="130" y="80" width="170" height="52" rx="12" fill={G} />
      <rect x="144" y="93" width="130" height="5" rx="2.5" fill={N} opacity="0.75" />
      <rect x="144" y="103" width="110" height="4" rx="2" fill={N} opacity="0.5" />
      <rect x="144" y="112" width="80" height="4" rx="2" fill={N} opacity="0.5" />
      <rect x="60" y="144" width="110" height="28" rx="12" fill={W} opacity="0.9" />
      <circle cx="82" cy="158" r="3.5" fill={N} opacity="0.5" />
      <circle cx="96" cy="158" r="3.5" fill={N} opacity="0.5" />
      <circle cx="110" cy="158" r="3.5" fill={N} opacity="0.5" />
      {/* faísca da IA */}
      <g transform="translate(330 52)">
        <circle r="30" fill={W} opacity="0.08" />
        <path d="M0 -22 C3 -6 6 -3 22 0 C6 3 3 6 0 22 C-3 6 -6 3 -22 0 C-6 -3 -3 -6 0 -22 Z" fill={G2} />
        <path d="M22 -24 C23 -19 24 -18 29 -17 C24 -16 23 -15 22 -10 C21 -15 20 -16 15 -17 C20 -18 21 -19 22 -24 Z" fill={W} />
      </g>
    </Frame>
  );
}

function Avatar({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill={fill} />
      <circle cy={-r * 0.22} r={r * 0.34} fill={N} opacity="0.55" />
      <path d={`M${-r * 0.6} ${r * 0.62} C${-r * 0.5} ${r * 0.1} ${r * 0.5} ${r * 0.1} ${r * 0.6} ${r * 0.62}`} fill={N} opacity="0.55" />
    </g>
  );
}

function Comunidade() {
  const nodes: [number, number, number, string][] = [
    [200, 100, 30, G],
    [110, 60, 20, W],
    [100, 145, 18, G2],
    [295, 55, 19, G2],
    [305, 145, 21, W],
    [200, 30, 14, W],
    [200, 172, 14, G2],
  ];
  return (
    <Frame id="co">
      {nodes.slice(1).map(([x, y], i) => (
        <line key={i} x1="200" y1="100" x2={x} y2={y} stroke={G} strokeOpacity="0.55" strokeWidth="2" strokeDasharray="4 5" />
      ))}
      <line x1="110" y1="60" x2="100" y2="145" stroke={W} strokeOpacity="0.2" strokeWidth="2" />
      <line x1="295" y1="55" x2="305" y2="145" stroke={W} strokeOpacity="0.2" strokeWidth="2" />
      {nodes.map(([x, y, r, f], i) => (
        <Avatar key={i} x={x} y={y} r={r} fill={f} />
      ))}
      {/* bolhas */}
      <g transform="translate(40 28)">
        <rect width="44" height="24" rx="10" fill={W} />
        <path d="M14 24 L12 32 L22 24 Z" fill={W} />
        <path d="M22 8 C19 5 15 7 15 10 C15 14 22 18 22 18 C22 18 29 14 29 10 C29 7 25 5 22 8 Z" fill={G} />
      </g>
      <g transform="translate(320 92)">
        <rect width="52" height="22" rx="10" fill={G} />
        <rect x="10" y="9" width="32" height="4" rx="2" fill={N} opacity="0.7" />
      </g>
    </Frame>
  );
}

function Lives() {
  return (
    <Frame id="li">
      {/* ecrã da live */}
      <rect x="60" y="30" width="200" height="130" rx="12" fill={N3} stroke={W} strokeOpacity="0.25" />
      <rect x="74" y="42" width="44" height="16" rx="8" fill="#E5484D" />
      <circle cx="84" cy="50" r="3" fill={W} />
      <rect x="91" y="47" width="20" height="6" rx="3" fill={W} />
      {/* microfone */}
      <g transform="translate(160 66)">
        <rect x="-14" y="0" width="28" height="46" rx="14" fill={G} />
        <rect x="-8" y="10" width="16" height="2" rx="1" fill={N} opacity="0.4" />
        <rect x="-8" y="17" width="16" height="2" rx="1" fill={N} opacity="0.4" />
        <rect x="-8" y="24" width="16" height="2" rx="1" fill={N} opacity="0.4" />
        <path d="M-22 30 C-22 52 22 52 22 30" stroke={W} strokeWidth="3" fill="none" strokeLinecap="round" />
        <rect x="-1.5" y="50" width="3" height="16" fill={W} />
        <rect x="-14" y="64" width="28" height="4" rx="2" fill={W} />
      </g>
      {/* ondas */}
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${208 + i * 12} ${86 - i * 6} C${220 + i * 14} ${100} ${220 + i * 14} ${110} ${208 + i * 12} ${126 + i * 6}`} stroke={G2} strokeWidth="3" fill="none" strokeLinecap="round" opacity={1 - i * 0.25} />
      ))}
      {/* episódios do podcast */}
      <g transform="translate(280 40)">
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(0 ${i * 40})`}>
            <rect width="88" height="32" rx="8" fill={W} opacity={i === 0 ? 1 : 0.75} />
            <rect x="6" y="6" width="20" height="20" rx="5" fill={i === 0 ? G : N3} />
            <path d="M13 11 L21 16 L13 21 Z" fill={i === 0 ? N : W} />
            <rect x="32" y="10" width="44" height="4" rx="2" fill={N} opacity="0.65" />
            <rect x="32" y="18" width="30" height="3" rx="1.5" fill={N} opacity="0.3" />
          </g>
        ))}
      </g>
    </Frame>
  );
}

function Studio() {
  return (
    <Frame id="st">
      {/* produto */}
      <g transform="translate(70 40)">
        <rect width="120" height="120" rx="12" fill={W} />
        <rect x="10" y="10" width="100" height="100" rx="8" fill={L} />
        <path d="M42 40 L78 40 L84 92 L36 92 Z" fill={G} />
        <rect x="50" y="30" width="20" height="12" rx="3" fill={N} />
        <rect x="46" y="58" width="28" height="12" rx="2" fill={W} opacity="0.85" />
      </g>
      {/* varinha de IA */}
      <g transform="translate(196 92) rotate(-30)">
        <rect x="0" y="-3" width="56" height="6" rx="3" fill={G2} />
        <rect x="44" y="-3" width="12" height="6" rx="3" fill={W} />
      </g>
      <path d="M248 58 C249 64 250 65 256 66 C250 67 249 68 248 74 C247 68 246 67 240 66 C246 65 247 64 248 58 Z" fill={W} />
      <path d="M232 40 C233 44 234 45 238 46 C234 47 233 48 232 52 C231 48 230 47 226 46 C230 45 231 44 232 40 Z" fill={G2} />
      {/* resultados gerados */}
      <g transform="translate(266 40)">
        <rect width="54" height="54" rx="8" fill={N3} stroke={G} strokeWidth="2" />
        <path d="M20 16 L36 16 L39 40 L17 40 Z" fill={G} />
        <rect x="62" width="54" height="54" rx="8" fill={W} />
        <path d="M82 16 L98 16 L101 40 L79 40 Z" fill={G} />
        <rect y="62" width="116" height="58" rx="8" fill={W} opacity="0.92" />
        <rect x="10" y="74" width="36" height="34" rx="5" fill={N3} />
        <path d="M24 84 L34 91 L24 98 Z" fill={G2} />
        <rect x="54" y="78" width="52" height="5" rx="2.5" fill={N} opacity="0.65" />
        <rect x="54" y="88" width="36" height="4" rx="2" fill={N} opacity="0.3" />
        <rect x="54" y="98" width="28" height="8" rx="4" fill={G} />
      </g>
    </Frame>
  );
}

function Servicos() {
  return (
    <Frame id="se">
      {/* loja pronta */}
      <g transform="translate(56 44)">
        <rect width="140" height="112" rx="10" fill={W} />
        <path d="M0 10 C0 4 4 0 10 0 L130 0 C136 0 140 4 140 10 L140 22 L0 22 Z" fill={N3} />
        <circle cx="12" cy="11" r="3" fill={G2} />
        <circle cx="22" cy="11" r="3" fill={W} opacity="0.5" />
        <path d="M14 34 L126 34 L120 50 L20 50 Z" fill={G} />
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${14 + i * 40} 60)`}>
            <rect width="32" height="40" rx="5" fill={L} />
            <rect x="8" y="8" width="16" height="16" rx="3" fill={i === 1 ? G : N3} />
            <rect x="6" y="30" width="20" height="4" rx="2" fill={N} opacity="0.5" />
          </g>
        ))}
      </g>
      {/* agenda / mentoria */}
      <g transform="translate(222 36)">
        <rect width="120" height="96" rx="10" fill={W} />
        <rect width="120" height="24" rx="10" fill={G} />
        <rect y="14" width="120" height="10" fill={G} />
        <rect x="22" y="-6" width="6" height="16" rx="3" fill={N} />
        <rect x="92" y="-6" width="6" height="16" rx="3" fill={N} />
        {Array.from({ length: 12 }).map((_, i) => (
          <rect key={i} x={12 + (i % 4) * 26} y={34 + Math.floor(i / 4) * 20} width="18" height="12" rx="3" fill={i === 6 ? N : L} />
        ))}
      </g>
      {/* aperto de mãos simplificado: selo */}
      <g transform="translate(330 150)">
        <circle r="24" fill={G2} />
        <circle r="17" fill="none" stroke={N} strokeOpacity="0.5" strokeWidth="2" />
        <path d="M-8 0 L-2 6 L9 -6" stroke={N} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </Frame>
  );
}

export function EcoIllustration({ kind }: { kind: EcoKind }) {
  switch (kind) {
    case "academia":
      return <Academia />;
    case "ia":
      return <Ia />;
    case "comunidade":
      return <Comunidade />;
    case "lives":
      return <Lives />;
    case "studio":
      return <Studio />;
    case "servicos":
      return <Servicos />;
  }
}
