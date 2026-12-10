"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarCheck, CircleCheck, Plus, UserPlus } from "lucide-react";
import { supabase } from "@/lib/db";
import { decimal, diaMes, euros, eurosCentimos, haQuanto, iso, nomeDoMes, paraNumero, percentagem } from "@/lib/formato";
import { estadoVenda, recebidoPorVenda, resumo } from "@/lib/metricas";
import { diasUteis, type Intervalo } from "@/lib/periodo";
import { useSessao } from "@/components/Sessao";
import { useCrm } from "@/components/Crm";
import { useMetaDoMes } from "@/components/Moldura";
import { Abas, Avatar, Botao, Cartao, Chip, Kpi, SeletorPeriodo, Titulo2, usePeriodo } from "@/components/ui";
import { Donut, LinhaAcumulada } from "@/components/graficos";
import { Ranking } from "@/components/Ranking";

export default function Inicio() {
  const { perfil } = useSessao();
  const crm = useCrm();
  const p = usePeriodo(crm.hoje);
  const [vista, setVista] = useState<"empresa" | "minhas">("empresa");
  const filtro = vista === "minhas" ? { closer: perfil?.id } : {};
  const r = useMemo(() => resumo(crm, p.intervalo, filtro), [crm, p.intervalo, vista]); // eslint-disable-line react-hooks/exhaustive-deps
  const dias = diasUteis(p.intervalo);
  const rec = useMemo(() => recebidoPorVenda(crm.recebimentos), [crm.recebimentos]);

  const grafico = useMemo(() => {
    const dur = Math.round((p.intervalo.fim.getTime() - p.intervalo.inicio.getTime()) / 86400000) + 1;
    const mesInteiro = p.chave === "este-mes" || p.chave === "mes";
    const total = mesInteiro ? new Date(p.intervalo.inicio.getFullYear(), p.intervalo.inicio.getMonth() + 1, 0).getDate() : dur;
    const anteriorIni = mesInteiro ? new Date(p.intervalo.inicio.getFullYear(), p.intervalo.inicio.getMonth() - 1, 1) : new Date(p.intervalo.inicio.getTime() - dur * 86400000);
    const serie = (ini: Date, n: number) => {
      const fim = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + n - 1);
      const vs = resumo(crm, { inicio: ini, fim } as Intervalo, filtro).fechadas;
      let soma = 0;
      return Array.from({ length: n }, (_, k) => {
        const dia = iso(new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + k));
        soma += vs.filter((v) => v.data_venda === dia).reduce((s, v) => s + v.valor, 0);
        return soma;
      });
    };
    return {
      atual: serie(p.intervalo.inicio, total), anterior: serie(anteriorIni, total), ate: dur - 1,
      rotulos: Array.from({ length: total }, (_, k) => diaMes(new Date(p.intervalo.inicio.getFullYear(), p.intervalo.inicio.getMonth(), p.intervalo.inicio.getDate() + k))),
    };
  }, [crm, p.intervalo, p.chave, vista]); // eslint-disable-line react-hooks/exhaustive-deps

  const porProduto = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of r.vendasDoPeriodo.filter((x) => x.estado === "ativa")) m.set(v.produto ?? "Sem produto", (m.get(v.produto ?? "Sem produto") ?? 0) + v.valor);
    return [...m].map(([nome, valor]) => ({ nome, valor })).sort((a, z) => z.valor - a.valor);
  }, [r]);
  const ativas = r.vendasDoPeriodo.filter((x) => x.estado === "ativa");

  const atividade = useMemo(() => {
    const leads = new Map(crm.leads.map((l) => [l.id, l.nome]));
    const itens = [
      ...crm.leads.slice(0, 12).map((l) => ({ quando: l.created_at, icone: UserPlus, texto: <>Novo lead: <b>{l.nome}</b></> })),
      ...crm.eventos.filter((e) => e.tipo === "call_marcada").slice(0, 12).map((e) => ({ quando: e.created_at, icone: CalendarCheck, texto: <><b>{crm.nomeDe(e.autor_id)}</b> marcou call com <b>{leads.get(e.lead_id) ?? "lead"}</b></> })),
      ...crm.recebimentos.filter((x) => x.confirmado && x.venda_id).slice(0, 12).map((x) => ({ quando: x.created_at, icone: CircleCheck, texto: <>Pagamento confirmado de <b>{crm.vendas.find((v) => v.id === x.venda_id)?.cliente_nome ?? "cliente"}</b></> })),
    ];
    return itens.sort((a, z) => z.quando.localeCompare(a.quando)).slice(0, 9);
  }, [crm]);

  const mes: Intervalo = { inicio: new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), 1), fim: new Date(crm.hoje.getFullYear(), crm.hoje.getMonth() + 1, 0) };

  return (
    <>
      {perfil?.vende && (
        <div className="mb-4 flex justify-end">
          <Abas itens={[["empresa", "Empresa"], ["minhas", "As minhas vendas"]] as const} valor={vista} onChange={setVista} />
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <p className="text-[14px] text-muted">Olá, {perfil?.nome.split(" ")[0]}</p>
          <h1 className="mt-1 text-[30px] font-extrabold leading-none tracking-tight">Visão geral</h1>
        </div>
        <SeletorPeriodo p={p} />
      </div>

      <Heroi />

      <Titulo2>Números da operação</Titulo2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi tom="destaque" titulo="Faturamento bruto" valor={euros(r.bruto)} nota="Valor das vendas fechadas" />
        <Kpi tom="ouro" titulo="Cash collect (líquido)" valor={eurosCentimos(r.cash)} nota={`O que já entrou no caixa · ${percentagem(r.pctCash)} do bruto`} />
        <Kpi titulo="Vendas fechadas" valor={r.fechadas.length} nota="Sem canceladas nem reembolsadas" />
        <Kpi titulo="Ticket médio" valor={eurosCentimos(r.ticket)} nota="Só produtos que contam para o ticket" />
        <Kpi titulo="Calls marcadas" valor={r.callsMarcadas} nota="Pela data da call" />
        <Kpi titulo="Calls realizadas" valor={r.realizadas} nota="O lead apareceu" />
        <Kpi titulo="Realizadas por dia" valor={decimal(dias ? r.realizadas / dias : 0)} nota={`Média em ${dias} ${dias === 1 ? "dia" : "dias"} (seg. a sáb.)`} />
        <Kpi titulo="Taxa de marcação" valor={percentagem(r.taxaMarcacao)} nota={`Calls marcadas ÷ ${r.conversas} leads em conversa`} />
        <Kpi titulo="Comparecimento" valor={percentagem(r.comparecimento)} nota="Realizadas ÷ (realizadas + faltas)" />
        <Kpi titulo="No-show" valor={percentagem(r.taxaNoShow)} nota={`${r.noShow} ${r.noShow === 1 ? "falta" : "faltas"}`} />
        <Kpi titulo="Conversão" valor={percentagem(r.conversao)} nota="Vendas ÷ calls realizadas" />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[1fr_380px]">
        <Cartao titulo="Faturamento acumulado" sub={euros(r.bruto)} acao={<span className="flex items-center gap-3 text-[12px] text-muted"><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-[#d9a53c]" />Este período</span><span className="flex items-center gap-1.5"><i className="h-0 w-4 border-t border-dashed border-[#b9b3a6]" />Anterior</span></span>}>
          <LinhaAcumulada {...grafico} />
        </Cartao>
        <Cartao titulo="Vendas por produto">
          <Donut itens={porProduto} centro={euros(ativas.reduce((s, v) => s + v.valor, 0))} sub={`${ativas.length} ${ativas.length === 1 ? "venda" : "vendas"}`} />
        </Cartao>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[1fr_380px]">
        <Cartao titulo="Últimas vendas" acao={<Link href="/vendas" className="flex items-center gap-1 text-[13px] font-semibold text-gold-deep hover:underline">Ver todas <ArrowUpRight size={14} /></Link>}>
          {crm.vendas.length === 0 ? <p className="py-8 text-center text-[13px] text-muted">Ainda não há vendas registadas.</p> : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead><tr className="border-b border-line text-left text-[12px] text-muted"><th className="px-5 py-2 font-semibold">Cliente</th><th className="px-3 font-semibold">Produto</th><th className="px-3 font-semibold">Closer</th><th className="px-3 font-semibold">Estado</th><th className="px-5 text-right font-semibold">Valor</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {crm.vendas.slice(0, 6).map((v) => {
                    const e = estadoVenda(v, rec.get(v.id));
                    return (
                      <tr key={v.id}>
                        <td className="px-5 py-2.5"><span className="block font-semibold">{v.cliente_nome}</span><span className="text-[12px] text-muted">{diaMes(v.data_venda)}</span></td>
                        <td className="px-3 text-muted">{v.produto ?? "—"}</td>
                        <td className="px-3"><span className="flex items-center gap-2"><Avatar nome={crm.nomeDe(v.closer_id)} tamanho={22} />{crm.nomeDe(v.closer_id).split(" ")[0]}</span></td>
                        <td className="px-3"><Chip tom={e.tom}>{e.nome}</Chip></td>
                        <td className="num px-5 text-right font-bold">{euros(v.valor)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Cartao>
        <Cartao titulo="Atividade recente">
          {atividade.length === 0 ? <p className="py-8 text-center text-[13px] text-muted">A atividade da equipa aparece aqui.</p> : (
            <ul className="space-y-3">
              {atividade.map((a, i) => (
                <li key={i} className="flex gap-3 text-[13.5px]">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold-wash text-gold-deep"><a.icone size={14} /></span>
                  <span><span className="block">{a.texto}</span><span className="text-[12px] text-muted">{haQuanto(a.quando)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>

      <h2 className="mt-9 text-[17px] font-bold">Ranking do mês</h2>
      <p className="mb-3 text-[13px] text-muted">Quem está à frente. Atualiza sozinho com as vendas e as calls registadas.</p>
      <Ranking base={crm} intervalo={mes} equipa={crm.equipa} />
    </>
  );
}

const ORD = (n: number) => `${n}ª`;

function Heroi() {
  const { perfil } = useSessao();
  const crm = useCrm();
  const m = useMetaDoMes();
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const [aberto, setAberto] = useState(false);
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const hoje = crm.hoje;
  const nivel = escolhido !== null && escolhido < m.niveis.length ? escolhido : m.nivelAuto;
  const meta = m.niveis[nivel] ?? 0;
  const diasNoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  const faltam = Math.max(meta - m.faturado, 0);
  const resta = diasNoMes - hoje.getDate();
  const ritmo = m.faturado - meta * (hoje.getDate() / diasNoMes);
  const pct = meta > 0 ? (m.faturado / meta) * 100 : 0;
  const gestao = perfil?.papel === "fundador" || perfil?.papel === "gestor";

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const n = paraNumero(valor);
    if (!Number.isFinite(n) || n <= 0) return setErro("Escreve um valor maior do que zero.");
    const niveis = [...m.niveis, n].sort((a, z) => a - z);
    const { error } = await supabase.from("metas_mensais").upsert({ mes: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), niveis });
    if (error) return setErro("Não foi possível guardar a meta.");
    setErro(null); setValor(""); setAberto(false); setEscolhido(null);
    await crm.recarregar("niveis");
  }

  return (
    <section className="heroi mt-6 rounded-[24px] p-6 text-white sm:p-7" aria-label="Meta do mês">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[14px] text-white/55">Meta de {nomeDoMes(hoje)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {m.niveis.map((n, i) => (
              <button key={`${i}-${n}`} type="button" onClick={() => setEscolhido(i)} aria-pressed={i === nivel} className={`num h-7 rounded-full px-3 text-[12.5px] font-semibold ring-1 ring-inset ${i === nivel ? "bg-white/[0.12] text-white ring-white/35" : "text-white/45 ring-white/15 hover:text-white/80"}`}>
                {ORD(i + 1)} {euros(n)}
              </button>
            ))}
            {m.niveis.length === 0 && <span className="text-[13px] text-white/45">Ainda sem meta definida para este mês.</span>}
          </div>
        </div>
        {gestao && (aberto ? (
          <form onSubmit={guardar} className="flex items-center gap-2">
            <input autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Valor em €" aria-label={`Valor da ${ORD(m.niveis.length + 1)} meta`} className="h-9 w-28 rounded-full border border-white/20 bg-white/[0.06] px-4 text-[14px] text-white placeholder:text-white/35" />
            <Botao variante="ouro" type="submit" pequeno className="!h-9 !rounded-full">Guardar</Botao>
            <button type="button" onClick={() => { setAberto(false); setErro(null); }} className="h-9 px-2 text-[13px] text-white/55 hover:text-white">Cancelar</button>
          </form>
        ) : (
          <button type="button" onClick={() => setAberto(true)} className="flex h-9 items-center gap-2 rounded-full bg-white/[0.07] px-4 text-[13.5px] font-semibold ring-1 ring-inset ring-white/20 hover:bg-white/[0.12]"><Plus size={15} />{ORD(m.niveis.length + 1)} meta</button>
        ))}
      </div>
      {erro && <p className="mt-2 text-right text-[13px] text-danger">{erro}</p>}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <p className="num text-[42px] font-extrabold leading-none sm:text-[48px]">{euros(m.faturado)}{meta > 0 && <span className="ml-2 text-[17px] font-medium text-white/45">de {euros(meta)}</span>}</p>
        <p className="num bg-gradient-to-r from-gold to-gold-light bg-clip-text text-[42px] font-extrabold leading-none text-transparent sm:text-[48px]">{Math.round(pct)}%</p>
      </div>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(pct, 100))}>
        <div className="ouro h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Faltam", meta > 0 ? euros(faltam) : "—", ""],
          ["Por dia até ao fim", meta > 0 ? euros(resta > 0 ? faltam / resta : faltam) : "—", ""],
          ["Ritmo ideal", meta > 0 ? `${ritmo > 0 ? "+" : ""}${euros(ritmo)}` : "—", meta > 0 ? (ritmo < 0 ? "text-danger" : "text-gold-light") : ""],
          ["Vendas no mês", String(m.vendas), ""],
        ].map(([nome, v, cor]) => (
          <div key={nome} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <dt className="text-[12.5px] text-white/50">{nome}</dt>
            <dd className={`num mt-1 text-[18px] font-bold ${cor}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
