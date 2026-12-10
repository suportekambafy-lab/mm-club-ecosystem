"use client";

import { useEffect, useMemo, useState } from "react";
import { X, type LucideIcon } from "lucide-react";
import { iso } from "@/lib/formato";
import { PERIODOS, intervaloDe, type ChavePeriodo, type Intervalo } from "@/lib/periodo";

export const campo =
  "h-10 w-full rounded-xl border border-line bg-white px-3 text-[14px] text-text placeholder:text-muted/70 focus:border-gold disabled:opacity-60";
export const area = campo.replace("h-10", "min-h-[84px] py-2");

type Variante = "primario" | "ouro" | "secundario" | "fantasma" | "perigo";
const VARIANTES: Record<Variante, string> = {
  primario: "bg-ink text-white hover:bg-ink-3",
  ouro: "ouro text-ink hover:brightness-105",
  secundario: "border border-line bg-white text-text hover:bg-black/[0.03]",
  fantasma: "text-muted hover:bg-black/[0.05] hover:text-text",
  perigo: "border border-danger/40 bg-white text-[#b5372b] hover:bg-danger/10",
};
export function Botao({
  variante = "secundario", icone: Icone, pequeno, className = "", children, ...resto
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; icone?: LucideIcon; pequeno?: boolean }) {
  return (
    <button
      type="button"
      {...resto}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        pequeno ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]"
      } ${VARIANTES[variante]} ${className}`}
    >
      {Icone && <Icone size={pequeno ? 14 : 16} strokeWidth={2} />}
      {children}
    </button>
  );
}

export function Campo({ rotulo, dica, children, className = "" }: { rotulo: string; dica?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[13px] font-semibold">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-[12px] text-muted">{dica}</span>}
    </label>
  );
}

function useEscape(aberto: boolean, onFechar: () => void) {
  useEffect(() => {
    if (!aberto) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [aberto, onFechar]);
}

export function Modal({
  aberto, onFechar, titulo, sub, children, rodape, largo,
}: { aberto: boolean; onFechar: () => void; titulo: string; sub?: string; children: React.ReactNode; rodape?: React.ReactNode; largo?: boolean }) {
  useEscape(aberto, onFechar);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/55 p-4" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`flex max-h-[92vh] w-full flex-col rounded-2xl bg-white shadow-2xl ${largo ? "max-w-[640px]" : "max-w-[480px]"}`}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold">{titulo}</h2>
            {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5">
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
        {rodape && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{rodape}</div>}
      </div>
    </div>
  );
}

export function Gaveta({ aberto, onFechar, titulo, children }: { aberto: boolean; onFechar: () => void; titulo: string; children: React.ReactNode }) {
  useEscape(aberto, onFechar);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-40 bg-ink/45" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div role="dialog" aria-label={titulo} className="absolute right-0 top-0 h-full w-full max-w-[520px] overflow-y-auto bg-paper shadow-2xl">
        {children}
      </div>
    </div>
  );
}

export function Abas<T extends string>({ itens, valor, onChange, className = "" }: { itens: readonly (readonly [T, string])[]; valor: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={`inline-flex flex-wrap rounded-2xl border border-line bg-white p-1 ${className}`}>
      {itens.map(([chave, nome]) => (
        <button
          key={chave} type="button" role="tab" aria-selected={valor === chave} onClick={() => onChange(chave)}
          className={`h-8 rounded-xl px-3 text-[13px] font-semibold transition-colors ${valor === chave ? "bg-gold-wash text-gold-deep" : "text-muted hover:text-text"}`}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

const TONS = {
  verde: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  azul: "bg-sky-50 text-sky-700 ring-sky-200",
  ambar: "bg-gold-wash text-gold-deep ring-gold-line",
  cinza: "bg-black/[0.04] text-muted ring-line",
  vermelho: "bg-red-50 text-red-700 ring-red-200",
  preto: "bg-ink text-white ring-ink",
} as const;
export type Tom = keyof typeof TONS;
export function Chip({ tom = "cinza", children, className = "" }: { tom?: Tom; children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset ${TONS[tom]} ${className}`}>{children}</span>;
}

export function Avatar({ nome, tamanho = 28 }: { nome?: string | null; tamanho?: number }) {
  const iniciais = (nome ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-ink font-bold text-gold" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.38 }} aria-hidden>
      {iniciais || "?"}
    </span>
  );
}

export function Kpi({ titulo, valor, nota, tom, className = "" }: { titulo: string; valor: React.ReactNode; nota?: React.ReactNode; tom?: "ouro" | "destaque" | "mau"; className?: string }) {
  const base = tom === "ouro" ? "ouro text-ink shadow-[0_10px_30px_-14px_rgba(238,187,88,0.9)]" : tom === "destaque" ? "border border-gold-line bg-gold-wash" : "border border-line bg-white";
  return (
    <div className={`rounded-2xl p-4 ${base} ${className}`}>
      <p className={`text-[11px] font-bold uppercase tracking-[0.08em] ${tom === "ouro" ? "text-ink/80" : tom === "destaque" ? "text-gold-deep" : "text-muted"}`}>{titulo}</p>
      <p className={`num mt-2 text-[24px] font-extrabold leading-tight ${tom === "destaque" ? "text-gold-deep" : tom === "mau" ? "text-[#b5372b]" : ""}`}>{valor}</p>
      {nota && <p className={`mt-1 text-[12.5px] leading-snug ${tom === "ouro" ? "text-ink/75" : "text-muted"}`}>{nota}</p>}
    </div>
  );
}

export function Vazio({ icone: Icone, titulo, texto, children }: { icone?: LucideIcon; titulo: string; texto?: string; children?: React.ReactNode }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-line bg-white px-6 py-12 text-center">
      {Icone && <span className="grid h-11 w-11 place-items-center rounded-full bg-gold-wash text-gold-deep"><Icone size={20} strokeWidth={1.8} /></span>}
      <p className="mt-3 text-[15px] font-bold">{titulo}</p>
      {texto && <p className="mt-1 max-w-md text-[13.5px] leading-relaxed text-muted">{texto}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function Cabecalho({ titulo, sub, children }: { titulo: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">{titulo}</h1>
        {sub && <p className="mt-1 text-[14px] text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Cartao({ titulo, sub, acao, children, className = "" }: { titulo?: string; sub?: string; acao?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-white ${className}`}>
      {(titulo || acao) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div>
            {titulo && <h3 className="text-[15px] font-bold">{titulo}</h3>}
            {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
          </div>
          {acao}
        </div>
      )}
      <div className="p-5 pt-3">{children}</div>
    </section>
  );
}

export const Th = ({ children, direita }: { children?: React.ReactNode; direita?: boolean }) => (
  <th className={`whitespace-nowrap px-4 py-2.5 text-[12px] font-semibold text-muted ${direita ? "text-right" : "text-left"}`}>{children}</th>
);
export const Td = ({ children, direita, className = "" }: { children?: React.ReactNode; direita?: boolean; className?: string }) => (
  <td className={`px-4 py-3 text-[13.5px] ${direita ? "num text-right" : ""} ${className}`}>{children}</td>
);
export function Tabela({ cabecalho, children }: { cabecalho: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white">
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-line">{cabecalho}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const Titulo2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-3 mt-9 text-[12px] font-bold uppercase tracking-[0.14em] text-muted">{children}</h2>
);

/** Estado do seletor de período, partilhado pelos ecrãs com números. */
export function usePeriodo(hoje: Date, inicial: ChavePeriodo = "este-mes") {
  const [chave, setChave] = useState<ChavePeriodo>(inicial);
  const [de, setDe] = useState(iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)));
  const [ate, setAte] = useState(iso(hoje));
  const [mes, setMes] = useState("");
  const intervalo: Intervalo = useMemo(() => intervaloDe(chave, hoje, { de, ate, mes }), [chave, hoje, de, ate, mes]);
  return { chave, setChave, de, setDe, ate, setAte, mes, setMes, intervalo, hoje };
}

export function SeletorPeriodo({ p }: { p: ReturnType<typeof usePeriodo> }) {
  const meses = useMemo(() => {
    const lista: { valor: string; nome: string }[] = [];
    for (let i = 0; i < 12; i += 1) {
      const d = new Date(p.hoje.getFullYear(), p.hoje.getMonth() - i, 1);
      lista.push({ valor: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, nome: new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" }).format(d).replace(/^./, (c) => c.toUpperCase()).replace(" de ", " ") });
    }
    return lista;
  }, [p.hoje]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Abas itens={PERIODOS.map((x) => [x.chave, x.nome] as const)} valor={p.chave} onChange={(c) => { p.setChave(c); p.setMes(""); }} />
      <select
        aria-label="Escolher mês" value={p.mes}
        onChange={(e) => { p.setMes(e.target.value); p.setChave(e.target.value ? "mes" : "este-mes"); }}
        className={`${campo} !w-auto ${p.chave === "mes" ? "!border-gold-line text-gold-deep" : ""}`}
      >
        <option value="">Escolher mês…</option>
        {meses.map((m) => <option key={m.valor} value={m.valor}>{m.nome}</option>)}
      </select>
      {p.chave === "personalizado" && (
        <span className="flex items-center gap-2 text-[13px] text-muted">
          De <input type="date" aria-label="Data inicial" value={p.de} max={p.ate} onChange={(e) => p.setDe(e.target.value)} className={`${campo} !w-auto`} />
          a <input type="date" aria-label="Data final" value={p.ate} min={p.de} onChange={(e) => p.setAte(e.target.value)} className={`${campo} !w-auto`} />
        </span>
      )}
    </div>
  );
}
