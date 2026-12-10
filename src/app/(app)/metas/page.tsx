"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, X } from "lucide-react";
import { supabase, type Perfil } from "@/lib/db";
import { euros, eurosCentimos, iso, mesPorExtenso, paraNumero, percentagem } from "@/lib/formato";
import { recebidoPorVenda } from "@/lib/metricas";
import type { Intervalo } from "@/lib/periodo";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { useMetaDoMes } from "@/components/Moldura";
import { Botao, Cabecalho, Campo, Cartao, Modal, Tabela, Td, Th, area, campo } from "@/components/ui";
import { Ranking } from "@/components/Ranking";

type Meta = { id: string; pessoa_id: string | null; metrica: string; alvo: number; desde: string; terminada_em: string | null };
type Recorde = { titulo: string; valor: string; detalhe: string } | null;
const METRICAS = ["Faturamento por mês", "Vendas por mês", "Calls marcadas por mês", "Calls realizadas por mês"];

const chaveMes = (d: string) => d.slice(0, 7);
const nomeMes = (k: string) => new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" }).format(new Date(`${k}-01T00:00:00`));

/** O grupo com o maior valor, entre os que têm pelo menos uma entrada. */
function melhor<T>(itens: T[], grupo: (x: T) => string, valor: (xs: T[]) => number) {
  const m = new Map<string, T[]>();
  for (const x of itens) m.set(grupo(x), [...(m.get(grupo(x)) ?? []), x]);
  let top: { k: string; v: number; xs: T[] } | null = null;
  for (const [k, xs] of m) { const v = valor(xs); if (v > 0 && (!top || v > top.v)) top = { k, v, xs }; }
  return top;
}

export default function Metas() {
  const crm = useCrm();
  const { perfil } = useSessao();
  const gestao = perfil?.papel === "fundador" || perfil?.papel === "gestor";
  const m = useMetaDoMes();
  const [mes, setMes] = useState(() => new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), 1));
  const [metas, setMetas] = useState<Meta[]>([]);
  const [bonus, setBonus] = useState<string | null>(null);
  const [editarBonus, setEditarBonus] = useState<string | null>(null);
  const [nova, setNova] = useState<{ pessoa: string; metrica: string; alvo: string } | null>(null);
  const intervalo: Intervalo = { inicio: mes, fim: new Date(mes.getFullYear(), mes.getMonth() + 1, 0) };
  const mesAtual = iso(new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), 1));

  const carregar = useCallback(async () => {
    const [a, b] = await Promise.all([supabase.from("metas").select("*").is("terminada_em", null).order("desde"), supabase.from("bonificacoes").select("texto").eq("mes", iso(mes)).maybeSingle()]);
    setMetas(((a.data ?? []) as Meta[]).map((x) => ({ ...x, alvo: Number(x.alvo) })));
    setBonus(b.data?.texto ?? null);
  }, [mes]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function retirar(i: number) {
    await supabase.from("metas_mensais").upsert({ mes: mesAtual, niveis: m.niveis.filter((_, k) => k !== i) });
    await crm.recarregar("niveis");
  }

  const recordes = useMemo(() => {
    const fechadas = crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa");
    const rec = recebidoPorVenda(crm.recebimentos);
    const nome = (id: string) => crm.nomeDe(id).split(" ")[0];
    const soma = (xs: typeof fechadas) => xs.reduce((s, v) => s + v.valor, 0);
    const pl = (n: number, s: string) => `${n} ${s}${n === 1 ? "" : "s"}`;
    const semana = (d: string) => { const x = new Date(`${d.slice(0, 10)}T00:00:00`); const s = new Date(x.getFullYear(), x.getMonth(), x.getDate() - ((x.getDay() + 6) % 7)); return iso(s); };
    const fimSemana = (s: string) => { const x = new Date(`${s}T00:00:00`); return new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit" }).format(new Date(x.getFullYear(), x.getMonth(), x.getDate() + 6)); };
    const dm = (s: string) => new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit" }).format(new Date(`${s}T00:00:00`));
    const R = (titulo: string, top: { k: string; v: number } | null, valor: (v: number) => string, detalhe: (k: string) => string): Recorde => (top ? { titulo, valor: valor(top.v), detalhe: detalhe(top.k) } : null);
    const comCloser = fechadas.filter((v) => v.closer_id), comSdr = fechadas.filter((v) => v.sdr_id);
    const calls = crm.calls.filter((c) => c.estado !== "cancelada");
    const realizadas = calls.filter((c) => c.estado === "realizada");
    const ev = (t: string) => crm.eventos.filter((e) => e.tipo === t && e.autor_id);
    const dois = (k: string) => k.split("|");

    const empresa = [
      R("Melhor mês", melhor(fechadas, (v) => chaveMes(v.data_venda), soma), euros, (k) => nomeMes(k)),
      R("Melhor semana", melhor(fechadas, (v) => semana(v.data_venda), soma), euros, (k) => `${dm(k)} a ${fimSemana(k)}`),
      R("Mais vendas num mês", melhor(fechadas, (v) => chaveMes(v.data_venda), (xs) => xs.length), (v) => pl(v, "venda"), (k) => nomeMes(k)),
    ];
    const closers = [
      R("Melhor mês de um closer (bruto)", melhor(comCloser, (v) => `${v.closer_id}|${chaveMes(v.data_venda)}`, soma), euros, (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Melhor mês de um closer (líquido)", melhor(comCloser, (v) => `${v.closer_id}|${chaveMes(v.data_venda)}`, (xs) => xs.reduce((s, v) => s + (rec.get(v.id)?.confirmado ?? 0), 0)), eurosCentimos, (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Melhor semana de um closer", melhor(comCloser, (v) => `${v.closer_id}|${semana(v.data_venda)}`, soma), euros, (k) => `${nome(dois(k)[0])} · ${dm(dois(k)[1])} a ${fimSemana(dois(k)[1])}`),
      R("Maior faturamento de um closer num dia", melhor(comCloser, (v) => `${v.closer_id}|${v.data_venda}`, soma), euros, (k) => `${nome(dois(k)[0])} · ${dm(dois(k)[1])}`),
      R("Mais vendas de um closer num mês", melhor(comCloser, (v) => `${v.closer_id}|${chaveMes(v.data_venda)}`, (xs) => xs.length), (v) => pl(v, "venda"), (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Maior ticket médio de um closer num mês", melhor(comCloser, (v) => `${v.closer_id}|${chaveMes(v.data_venda)}`, (xs) => soma(xs) / xs.length), euros, (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Mais calls realizadas por um closer num mês", melhor(realizadas.filter((c) => c.closer_id), (c) => `${c.closer_id}|${chaveMes(iso(new Date(c.inicio)))}`, (xs) => xs.length), (v) => pl(v, "call"), (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
    ];
    const comSdrCalls = calls.filter((c) => c.sdr_id);
    const sdrs = [
      R("Mais calls marcadas num mês", melhor(comSdrCalls, (c) => `${c.sdr_id}|${chaveMes(iso(new Date(c.inicio)))}`, (xs) => xs.length), (v) => pl(v, "call"), (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Mais calls marcadas numa semana", melhor(comSdrCalls, (c) => `${c.sdr_id}|${semana(iso(new Date(c.inicio)))}`, (xs) => xs.length), (v) => pl(v, "call"), (k) => `${nome(dois(k)[0])} · ${dm(dois(k)[1])} a ${fimSemana(dois(k)[1])}`),
      R("Mais calls marcadas num dia", melhor(comSdrCalls, (c) => `${c.sdr_id}|${iso(new Date(c.inicio))}`, (xs) => xs.length), (v) => pl(v, "call"), (k) => `${nome(dois(k)[0])} · ${dm(dois(k)[1])}`),
      R("Mais calls realizadas de um SDR num mês", melhor(realizadas.filter((c) => c.sdr_id), (c) => `${c.sdr_id}|${chaveMes(iso(new Date(c.inicio)))}`, (xs) => xs.length), (v) => pl(v, "call"), (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Mais vendas agendadas por um SDR num mês", melhor(comSdr, (v) => `${v.sdr_id}|${chaveMes(v.data_venda)}`, (xs) => xs.length), (v) => pl(v, "venda"), (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Mais faturamento agendado por um SDR num mês", melhor(comSdr, (v) => `${v.sdr_id}|${chaveMes(v.data_venda)}`, soma), euros, (k) => `${nome(dois(k)[0])} · ${nomeMes(dois(k)[1])}`),
      R("Mais conversas iniciadas num dia", melhor(ev("abordagem"), (e) => `${e.autor_id}|${iso(new Date(e.created_at))}`, (xs) => xs.length), (v) => pl(v, "conversa"), (k) => `${nome(dois(k)[0])} · ${dm(dois(k)[1])}`),
      R("Mais ligações num dia", melhor(ev("ligacao"), (e) => `${e.autor_id}|${iso(new Date(e.created_at))}`, (xs) => xs.length), (v) => `${v} ${v === 1 ? "ligação" : "ligações"}`, (k) => `${nome(dois(k)[0])} · ${dm(dois(k)[1])}`),
    ];
    return [["Empresa", empresa], ["Closers", closers], ["SDRs", sdrs]] as const;
  }, [crm]);

  const progresso = (x: Meta) => {
    const quem = (v: { closer_id: string | null; sdr_id: string | null }) => !x.pessoa_id || v.closer_id === x.pessoa_id || v.sdr_id === x.pessoa_id;
    const k = iso(crm.hoje).slice(0, 7);
    if (x.metrica.startsWith("Faturamento")) return crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa" && v.data_venda.startsWith(k) && quem(v)).reduce((s, v) => s + v.valor, 0);
    if (x.metrica.startsWith("Vendas")) return crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa" && v.data_venda.startsWith(k) && quem(v)).length;
    const cs = crm.calls.filter((c) => c.estado !== "cancelada" && iso(new Date(c.inicio)).startsWith(k) && quem(c));
    return x.metrica.includes("realizadas") ? cs.filter((c) => c.estado === "realizada").length : cs.length;
  };
  const fmt = (x: Meta, v: number) => (x.metrica.startsWith("Faturamento") ? euros(v) : String(Math.round(v)));

  return (
    <>
      <Cabecalho titulo="Metas e recordes" sub="Calculados a partir das vendas, calls e abordagens registadas" />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-[17px] font-bold">Ranking do mês</h2><p className="text-[13px] text-muted">Quem está à frente. Atualiza sozinho com as vendas e as calls registadas.</p></div>
        <div className="flex items-center gap-1 rounded-xl border border-line bg-white px-1">
          <button type="button" aria-label="Mês anterior" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5"><ChevronLeft size={15} /></button>
          <span className="w-36 text-center text-[13px] font-semibold capitalize">{mesPorExtenso(mes)}</span>
          <button type="button" aria-label="Mês seguinte" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5"><ChevronRight size={15} /></button>
        </div>
      </div>
      <div className="mt-3"><Ranking base={crm} intervalo={intervalo} equipa={crm.equipa} /></div>

      <Cartao className="mt-3" titulo={`Bonificação de ${new Intl.DateTimeFormat("pt-PT", { month: "long" }).format(mes)}`} acao={gestao ? <Botao pequeno variante="fantasma" icone={Pencil} onClick={() => setEditarBonus(bonus ?? "")}>Definir valores</Botao> : undefined}>
        <p className="whitespace-pre-line text-[13.5px] text-muted">{bonus || "Os valores da bonificação deste mês ainda não foram definidos."}</p>
      </Cartao>

      <Cartao className="mt-3" titulo={`Metas de ${new Intl.DateTimeFormat("pt-PT", { month: "long" }).format(crm.hoje)}`} sub={`Faturado no mês: ${euros(m.faturado)}. Quando batem uma meta, acrescentem a próxima só para este mês (no Início).`}>
        {m.niveis.length === 0 ? <p className="text-[13.5px] text-muted">Ainda sem metas para este mês. Define a primeira no Início.</p> : (
          <ul className="space-y-3">{m.niveis.map((n, i) => (
            <li key={`${i}-${n}`} className="flex items-center gap-3 text-[13.5px]">
              <span className="w-40 font-semibold">{i + 1}ª meta <span className="num ml-1">{euros(n)}</span></span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.07]"><span className="ouro block h-full rounded-full" style={{ width: `${Math.min((m.faturado / n) * 100, 100)}%` }} /></span>
              <span className="num w-12 text-right font-bold">{percentagem((m.faturado / n) * 100, 0)}</span>
              {gestao && <button type="button" aria-label={`Retirar ${i + 1}ª meta`} title="Retirar meta" onClick={() => retirar(i)} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-black/5"><X size={14} /></button>}
            </li>
          ))}</ul>
        )}
      </Cartao>

      <h2 className="mt-8 text-[17px] font-bold">Recordes a bater</h2>
      <p className="mb-3 text-[13px] text-muted">O melhor número de sempre em cada métrica. Quem bater primeiro fica com o recorde e aparece aqui na hora.</p>
      {recordes.map(([grupo, lista]) => (
        <div key={grupo} className="mb-4">
          <p className="mb-2 text-[11.5px] font-bold uppercase tracking-[0.14em] text-muted">{grupo}</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((r, i) => (
              <article key={i} className="rounded-2xl border border-line bg-white p-4">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-gold-deep">Recorde</p>
                {r ? <><p className="mt-1 text-[13px] text-muted">{r.titulo}</p><p className="num mt-1 text-[22px] font-extrabold">{r.valor}</p><p className="text-[12.5px] capitalize text-muted">{r.detalhe}</p></> : <p className="mt-1 text-[13px] text-muted">Por estabelecer</p>}
              </article>
            ))}
          </div>
        </div>
      ))}

      <Cartao className="mt-6" titulo="Gerir metas" acao={gestao ? <Botao pequeno icone={Plus} onClick={() => setNova({ pessoa: "", metrica: METRICAS[0], alvo: "" })}>Nova meta</Botao> : undefined}>
        {metas.length === 0 ? <p className="text-[13.5px] text-muted">Sem metas individuais ou de equipa definidas.</p> : (
          <Tabela cabecalho={<><Th>Para</Th><Th>Métrica</Th><Th>Alvo</Th><Th>Este mês</Th><Th>Desde</Th><Th /></>}>
            {metas.map((x) => <tr key={x.id}><Td className="font-semibold">{x.pessoa_id ? crm.nomeDe(x.pessoa_id) : "Empresa"}</Td><Td>{x.metrica}</Td><Td className="num">{fmt(x, x.alvo)}</Td><Td className="num">{fmt(x, progresso(x))} · {percentagem(x.alvo ? (progresso(x) / x.alvo) * 100 : 0, 0)}</Td><Td className="num text-muted">{new Date(`${x.desde}T00:00:00`).toLocaleDateString("pt-PT")}</Td><Td>{gestao && <Botao pequeno variante="fantasma" onClick={async () => { await supabase.from("metas").update({ terminada_em: iso(new Date()) }).eq("id", x.id); await carregar(); }}>Terminar meta</Botao>}</Td></tr>)}
          </Tabela>
        )}
      </Cartao>

      {editarBonus !== null && (
        <Modal aberto onFechar={() => setEditarBonus(null)} titulo="Bonificação do mês" sub="Escreve os prémios e as condições. A equipa vê este texto." rodape={<><Botao variante="fantasma" onClick={() => setEditarBonus(null)}>Cancelar</Botao><Botao variante="primario" onClick={async () => { await supabase.from("bonificacoes").upsert({ mes: iso(mes), texto: editarBonus }); setEditarBonus(null); await carregar(); }}>Guardar</Botao></>}>
          <textarea aria-label="Bonificação" className={`${area} min-h-[140px]`} value={editarBonus} onChange={(e) => setEditarBonus(e.target.value)} placeholder={"1º closer: 200 €\n1º SDR: 100 €"} autoFocus />
        </Modal>
      )}
      {nova && (
        <Modal aberto onFechar={() => setNova(null)} titulo="Nova meta" rodape={<><Botao variante="fantasma" onClick={() => setNova(null)}>Cancelar</Botao><Botao variante="primario" onClick={async () => { const alvo = paraNumero(nova.alvo); if (!(alvo > 0)) return; await supabase.from("metas").insert({ pessoa_id: nova.pessoa || null, metrica: nova.metrica, alvo }); setNova(null); await carregar(); }}>Criar meta</Botao></>}>
          <Campo rotulo="Para"><select className={campo} value={nova.pessoa} onChange={(e) => setNova({ ...nova, pessoa: e.target.value })}><option value="">Empresa</option>{crm.ativos.map((p: Perfil) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
          <Campo rotulo="Métrica"><select className={campo} value={nova.metrica} onChange={(e) => setNova({ ...nova, metrica: e.target.value })}>{METRICAS.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo rotulo="Alvo"><input className={campo} inputMode="decimal" value={nova.alvo} onChange={(e) => setNova({ ...nova, alvo: e.target.value })} autoFocus /></Campo>
        </Modal>
      )}
    </>
  );
}
