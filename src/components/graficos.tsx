"use client";

import { euros } from "@/lib/formato";

const OUROS = ["#eebb58", "#0a0b0c", "#b59049", "#fcd48d", "#77726a", "#d9d2c3", "#5c4a1c"];

/** Linha acumulada do período, com o período anterior a tracejado. */
export function LinhaAcumulada({ atual, anterior, rotulos, ate }: { atual: number[]; anterior: number[]; rotulos: string[]; ate: number }) {
  const W = 720, H = 220, L = 54, R = 10, T = 10, B = 26;
  const n = Math.max(atual.length, 2);
  const max = Math.max(1, ...atual, ...anterior) * 1.1;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const caminho = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const visivel = atual.slice(0, ate + 1);
  const passo = Math.max(1, Math.round(n / 10));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Faturamento acumulado do período comparado com o anterior">
      <defs><linearGradient id="g-ouro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eebb58" stopOpacity="0.28" /><stop offset="1" stopColor="#eebb58" stopOpacity="0" /></linearGradient></defs>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="#e8e3d8" strokeWidth="1" />
          <text x={L - 8} y={y(max * f) + 4} textAnchor="end" fontSize="10.5" fill="#77726a">{euros(max * f)}</text>
        </g>
      ))}
      {anterior.length > 1 && <path d={caminho(anterior)} fill="none" stroke="#b9b3a6" strokeWidth="1.5" strokeDasharray="4 4" />}
      {visivel.length > 1 && (
        <>
          <path d={`${caminho(visivel)} L${x(visivel.length - 1).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#g-ouro)" />
          <path d={caminho(visivel)} fill="none" stroke="#d9a53c" strokeWidth="2.2" strokeLinejoin="round" />
        </>
      )}
      {rotulos.map((r, i) => (i % passo === 0 ? <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#77726a">{r}</text> : null))}
    </svg>
  );
}

export function Donut({ itens, centro, sub }: { itens: { nome: string; valor: number }[]; centro: string; sub: string }) {
  const total = itens.reduce((s, i) => s + i.valor, 0);
  const r = 52, c = 2 * Math.PI * r;
  const fracoes = itens.map((i) => (total > 0 ? i.valor / total : 0));
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 140 140" className="h-[150px] w-[150px] shrink-0" role="img" aria-label="Vendas por produto">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#efeadf" strokeWidth="16" />
        {fracoes.map((f, i) => {
          const antes = fracoes.slice(0, i).reduce((s, v) => s + v, 0);
          return <circle key={itens[i].nome} cx="70" cy="70" r={r} fill="none" stroke={OUROS[i % OUROS.length]} strokeWidth="16" strokeDasharray={`${f * c} ${c}`} strokeDashoffset={-antes * c} transform="rotate(-90 70 70)" />;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="15" fontWeight="800" fill="#151515">{centro}</text>
        <text x="70" y="84" textAnchor="middle" fontSize="9.5" fill="#77726a">{sub}</text>
      </svg>
      <ul className="min-w-0 flex-1 space-y-1.5 text-[13px]">
        {itens.length === 0 && <li className="text-muted">Sem vendas neste período.</li>}
        {itens.map((i, k) => (
          <li key={i.nome} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: OUROS[k % OUROS.length] }} />
            <span className="min-w-0 flex-1 truncate">{i.nome}</span>
            <span className="num font-bold">{euros(i.valor)}</span>
            <span className="num w-10 text-right text-muted">{total > 0 ? Math.round((i.valor / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Barras({ itens, formato = euros }: { itens: { nome: string; a: number; b?: number }[]; formato?: (v: number) => string }) {
  const max = Math.max(1, ...itens.flatMap((i) => [i.a, i.b ?? 0]));
  return (
    <div className="flex h-[190px] items-end gap-3">
      {itens.map((i) => (
        <div key={i.nome} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <div className="flex h-[150px] w-full items-end justify-center gap-1">
            <div className="ouro w-1/3 max-w-[26px] rounded-t" style={{ height: `${(i.a / max) * 100}%` }} title={formato(i.a)} />
            {i.b !== undefined && <div className="w-1/3 max-w-[26px] rounded-t bg-ink" style={{ height: `${(i.b / max) * 100}%` }} title={formato(i.b)} />}
          </div>
          <span className="w-full truncate text-center text-[11.5px] text-muted">{i.nome}</span>
        </div>
      ))}
    </div>
  );
}
