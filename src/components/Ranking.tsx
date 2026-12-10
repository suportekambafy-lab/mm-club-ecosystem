"use client";

import { euros } from "@/lib/formato";
import { resumo, type Base } from "@/lib/metricas";
import type { Intervalo } from "@/lib/periodo";
import type { Perfil } from "@/lib/db";
import { Avatar, Cartao } from "./ui";

export function rankingDe(b: Base, i: Intervalo, equipa: Perfil[]) {
  const r = resumo(b, i);
  const closers = equipa
    .map((p) => {
      const vs = r.fechadas.filter((v) => v.closer_id === p.id);
      return { p, vendas: vs.length, bruto: vs.reduce((s, v) => s + v.valor, 0), calls: b.calls.filter((c) => c.closer_id === p.id && c.estado === "realizada" && new Date(c.inicio) >= i.inicio && new Date(c.inicio) < new Date(i.fim.getTime() + 86400000)).length };
    })
    .filter((x) => x.vendas > 0 || x.calls > 0)
    .sort((a, z) => z.bruto - a.bruto || z.vendas - a.vendas);
  const sdrs = equipa
    .map((p) => {
      const vs = r.fechadas.filter((v) => v.sdr_id === p.id);
      const calls = b.calls.filter((c) => c.sdr_id === p.id && c.estado !== "cancelada" && new Date(c.inicio) >= i.inicio && new Date(c.inicio) < new Date(i.fim.getTime() + 86400000)).length;
      return { p, vendas: vs.length, bruto: vs.reduce((s, v) => s + v.valor, 0), calls };
    })
    .filter((x) => x.vendas > 0 || x.calls > 0)
    .sort((a, z) => z.vendas - a.vendas || z.calls - a.calls);
  return { closers, sdrs };
}

const MEDALHA = ["bg-gold text-ink", "bg-[#d5d5d8] text-ink", "bg-[#cf9b6b] text-ink"];

function Lista({ linhas }: { linhas: { p: Perfil; sub: string; valor: string }[] }) {
  if (!linhas.length) return <p className="py-6 text-center text-[13px] text-muted">Ainda sem resultados neste período.</p>;
  return (
    <ol className="space-y-2">
      {linhas.map((l, i) => (
        <li key={l.p.id} className={`flex items-center gap-3 rounded-xl px-3 ${i === 0 ? "border border-gold-line bg-gold-wash py-3" : i < 3 ? "border border-line py-2.5" : "py-1"}`}>
          <span className={`num grid shrink-0 place-items-center rounded-full font-bold ${i < 3 ? `${MEDALHA[i]} ${i === 0 ? "h-9 w-9 text-[14px]" : "h-8 w-8 text-[13px]"}` : "h-6 w-6 text-[12px] text-muted"}`}>{i + 1}º</span>
          <Avatar nome={l.p.nome} tamanho={i === 0 ? 34 : 28} />
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-bold ${i === 0 ? "text-[15px]" : "text-[13.5px]"}`}>{l.p.nome}</span>
            <span className="block truncate text-[12px] text-muted">{l.sub}</span>
          </span>
          <span className={`num font-extrabold ${i === 0 ? "text-[18px]" : "text-[14px]"}`}>{l.valor}</span>
        </li>
      ))}
    </ol>
  );
}

const pl = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

export function Ranking({ base, intervalo, equipa, porCalls }: { base: Base; intervalo: Intervalo; equipa: Perfil[]; porCalls?: boolean }) {
  const { closers, sdrs } = rankingDe(base, intervalo, equipa);
  const ordenados = porCalls ? [...sdrs].sort((a, z) => z.calls - a.calls) : sdrs;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Cartao titulo="Closers" sub="Por faturamento bruto">
        <Lista linhas={closers.map((c) => ({ p: c.p, sub: `${pl(c.vendas, "venda", "vendas")} · ${pl(c.calls, "call", "calls")}`, valor: euros(c.bruto) }))} />
      </Cartao>
      <Cartao titulo="SDRs" sub={porCalls ? "Por calls marcadas" : "Por vendas das calls que marcaram"}>
        <Lista linhas={ordenados.map((s) => ({ p: s.p, sub: `${euros(s.bruto)} · ${pl(s.calls, "call marcada", "calls marcadas")}`, valor: porCalls ? pl(s.calls, "call", "calls") : pl(s.vendas, "venda", "vendas") }))} />
      </Cartao>
    </div>
  );
}
