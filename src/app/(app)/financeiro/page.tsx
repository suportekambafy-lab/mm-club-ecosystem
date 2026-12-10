"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Lock, Plus, Trash2 } from "lucide-react";
import { NOME_PAPEL, supabase } from "@/lib/db";
import { euros, eurosCentimos, iso, mesPorExtenso, paraNumero, percentagem } from "@/lib/formato";
import { situacaoPlano } from "@/lib/metricas";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Abas, Botao, Cabecalho, Campo, Chip, Kpi, Modal, Tabela, Td, Th, Titulo2, Vazio, campo } from "@/components/ui";
import { Barras } from "@/components/graficos";

type Custo = { id: string; nome: string; categoria: string; valor: number; periodicidade: "mes" | "ano"; dia_cobranca: number | null; pagamento: string | null; ativo: boolean };
type Aba = "resumo" | "equipa" | "custos" | "anual";
const CATEGORIAS = ["Ferramentas e software", "Plataformas e hospedagem", "Escritório", "Serviços", "Outros"];

export default function Financeiro() {
  const crm = useCrm();
  const { perfil } = useSessao();
  const [aba, setAba] = useState<Aba>("resumo");
  const [mes, setMes] = useState(() => new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), 1));
  const [ano, setAno] = useState(crm.hoje.getFullYear());
  const [custos, setCustos] = useState<Custo[]>([]);
  const [pagos, setPagos] = useState<{ mes: string; pessoa_id: string }[]>([]);
  const [novo, setNovo] = useState<{ nome: string; categoria: string; valor: string; periodicidade: "mes" | "ano"; dia: string; pagamento: string } | null>(null);
  const fundador = perfil?.papel === "fundador";

  const carregar = useCallback(async () => {
    if (!fundador) return;
    const [a, b] = await Promise.all([supabase.from("custos_fixos").select("*").order("categoria").order("nome"), supabase.from("pagamentos_equipa").select("mes, pessoa_id")]);
    setCustos(((a.data ?? []) as Custo[]).map((c) => ({ ...c, valor: Number(c.valor) })));
    setPagos(b.data ?? []);
  }, [fundador]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  const k = iso(mes).slice(0, 7);
  const n = useMemo(() => {
    const fechadas = crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa" && v.data_venda.startsWith(k));
    const recs = crm.recebimentos.filter((r) => r.confirmado && r.data.startsWith(k));
    const liquido = recs.filter((r) => r.tipo === "venda").reduce((s, r) => s + r.valor, 0);
    const recorrentes = recs.filter((r) => r.tipo === "parcela").reduce((s, r) => s + r.valor, 0);
    const planos = crm.planos.filter((p) => p.estado === "ativo").map((p) => ({ p, s: situacaoPlano(p, crm.hoje) }));
    const atraso = planos.filter((x) => x.s.atrasado).reduce((s, x) => s + x.p.valor_parcela, 0);
    const aReceber = planos.reduce((s, x) => s + x.s.emAberto, 0) - atraso;
    const vendaDe = new Map(crm.vendas.map((v) => [v.id, v]));
    const pessoas = crm.equipa.filter((p) => p.ativo && ((p.comissao ?? 0) > 0 || (p.fixo ?? 0) > 0)).map((p) => {
      const base = recs.filter((r) => r.venda_id && (vendaDe.get(r.venda_id)?.closer_id === p.id || vendaDe.get(r.venda_id)?.sdr_id === p.id));
      const comissao = (base.reduce((s, r) => s + r.valor, 0) * (p.comissao ?? 0)) / 100;
      return { p, pagamentos: base.length, comissao, fixo: p.fixo ?? 0, total: comissao + (p.fixo ?? 0), pago: pagos.some((x) => x.mes === iso(mes) && x.pessoa_id === p.id) };
    });
    const custosMes = custos.filter((c) => c.ativo).reduce((s, c) => s + (c.periodicidade === "ano" ? c.valor / 12 : c.valor), 0);
    const time = pessoas.reduce((s, x) => s + x.total, 0);
    return { bruto: fechadas.reduce((s, v) => s + v.valor, 0), nVendas: fechadas.length, liquido, recorrentes, atraso, aReceber, pessoas, time, custosMes, comissoes: pessoas.reduce((s, x) => s + x.comissao, 0) };
  }, [crm, k, mes, pagos, custos]);

  const anual = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const km = `${ano}-${String(i + 1).padStart(2, "0")}`;
    const bruto = crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa" && v.data_venda.startsWith(km)).reduce((s, v) => s + v.valor, 0);
    const liquido = crm.recebimentos.filter((r) => r.confirmado && r.tipo !== "sinal" && r.data.startsWith(km)).reduce((s, r) => s + r.valor, 0);
    return { i, nome: new Intl.DateTimeFormat("pt-PT", { month: "long" }).format(new Date(ano, i, 1)), bruto, liquido };
  }), [crm, ano]);

  if (!fundador) return <Vazio icone={Lock} titulo="Só os fundadores veem esta página" />;

  const ultimoDia = new Date(mes.getFullYear(), mes.getMonth() + 1, 0);
  const faltam = Math.round((ultimoDia.getTime() - new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), crm.hoje.getDate()).getTime()) / 86400000);
  async function marcarPago(id: string, pago: boolean) {
    if (pago) await supabase.from("pagamentos_equipa").delete().eq("mes", iso(mes)).eq("pessoa_id", id);
    else await supabase.from("pagamentos_equipa").insert({ mes: iso(mes), pessoa_id: id });
    await carregar();
  }
  async function criarCusto() {
    if (!novo) return;
    const valor = paraNumero(novo.valor);
    if (!novo.nome.trim() || !(valor > 0)) return;
    await supabase.from("custos_fixos").insert({ nome: novo.nome.trim(), categoria: novo.categoria, valor, periodicidade: novo.periodicidade, dia_cobranca: novo.dia ? Math.round(paraNumero(novo.dia)) : null, pagamento: novo.pagamento || null });
    setNovo(null);
    await carregar();
  }
  const fechados = anual.filter((a) => new Date(ano, a.i + 1, 0) < crm.hoje);
  const melhorMes = [...anual].sort((a, z) => z.bruto - a.bruto)[0];
  const brutoAno = anual.reduce((s, a) => s + a.bruto, 0), liquidoAno = anual.reduce((s, a) => s + a.liquido, 0);
  const porCategoria = CATEGORIAS.map((c) => ({ c, v: custos.filter((x) => x.ativo && x.categoria === c).reduce((s, x) => s + (x.periodicidade === "ano" ? x.valor / 12 : x.valor), 0) })).filter((x) => x.v > 0);

  return (
    <>
      <Cabecalho titulo="Financeiro da equipa" sub="Só os fundadores veem esta página. A equipa recebe no último dia de cada mês.">
        {aba !== "anual" ? (
          <div className="flex items-center gap-1 rounded-xl border border-line bg-white px-1">
            <button type="button" aria-label="Mês anterior" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5"><ChevronLeft size={15} /></button>
            <span className="w-36 text-center text-[13px] font-semibold capitalize">{mesPorExtenso(mes)}</span>
            <button type="button" aria-label="Mês seguinte" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5"><ChevronRight size={15} /></button>
          </div>
        ) : (
          <div className="flex items-center gap-1 rounded-xl border border-line bg-white px-1">
            <button type="button" aria-label="Ano anterior" onClick={() => setAno(ano - 1)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5"><ChevronLeft size={15} /></button>
            <span className="num w-16 text-center text-[13px] font-semibold">{ano}</span>
            <button type="button" aria-label="Ano seguinte" onClick={() => setAno(ano + 1)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5"><ChevronRight size={15} /></button>
          </div>
        )}
      </Cabecalho>
      <Abas className="mt-4" itens={[["resumo", "Resumo"], ["equipa", "Fixos e comissões"], ["custos", "Custos fixos"], ["anual", "Visão anual"]] as const} valor={aba} onChange={setAba} />

      {aba === "resumo" && (
        <>
          <Titulo2>O que entrou · {mesPorExtenso(mes)}</Titulo2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Kpi titulo="Bruto do mês" valor={euros(n.bruto)} nota={`${n.nVendas} vendas fechadas no mês (valor contratado)`} />
            <Kpi tom="destaque" titulo="Líquido do mês" valor={eurosCentimos(n.liquido)} nota="Dinheiro das vendas que entrou no mês (sem Recorrentes)" />
            <Kpi titulo="Recorrentes do mês" valor={eurosCentimos(n.recorrentes)} nota="Parcelas pagas em Recorrentes. Não entram no líquido" />
            <Kpi titulo="Em atraso" tom={n.atraso > 0 ? "mau" : undefined} valor={eurosCentimos(n.atraso)} nota="Parcelas vencidas por pagar (hoje)" />
            <Kpi titulo="A receber" valor={eurosCentimos(n.aReceber)} nota="Parcelas por vencer" />
          </div>
          <Titulo2>Gasto com o time · {mesPorExtenso(mes)}</Titulo2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi titulo="Dia de pagamento" valor={<span className="text-[18px] capitalize">{new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long" }).format(ultimoDia)}</span>} nota={faltam >= 0 ? `Daqui a ${faltam} dias` : "Já passou"} />
            <Kpi titulo="Total a pagar" valor={eurosCentimos(n.time)} nota={`${n.pessoas.length} pessoas · fixos ${eurosCentimos(n.time - n.comissoes)} · comissões ${eurosCentimos(n.comissoes)}`} />
            <Kpi titulo="Já pago" valor={eurosCentimos(n.pessoas.filter((x) => x.pago).reduce((s, x) => s + x.total, 0))} nota={`${n.pessoas.filter((x) => x.pago).length} de ${n.pessoas.length} pagos`} />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi tom="ouro" titulo="Fica para a empresa" valor={eurosCentimos(n.liquido + n.recorrentes - n.time)} nota="Já descontados comissões e fixos" />
            <Kpi titulo="Comissões do mês" valor={eurosCentimos(n.comissoes)} nota={`${percentagem(n.liquido + n.recorrentes > 0 ? (n.comissoes / (n.liquido + n.recorrentes)) * 100 : 0, 0)} do que entrou`} />
            <Kpi titulo="Custos fixos do mês" valor={eurosCentimos(n.custosMes)} nota={`${custos.filter((c) => c.ativo).length} custos ativos`} />
            <Kpi titulo="Fica depois dos custos" valor={eurosCentimos(n.liquido + n.recorrentes - n.time - n.custosMes)} nota="O que entrou menos o time e os custos fixos" />
          </div>
        </>
      )}

      {aba === "equipa" && (
        <div className="mt-4">
          {n.pessoas.length === 0 ? <Vazio titulo="Ninguém com fixo ou comissão definidos" texto="Define a comissão e o fixo mensal de cada pessoa em Equipa › Editar." /> : (
            <Tabela cabecalho={<><Th>Pessoa</Th><Th direita>Fixo</Th><Th direita>Comissão</Th><Th direita>A pagar</Th><Th /></>}>
              {n.pessoas.map((x) => (
                <tr key={x.p.id}>
                  <Td><span className="block font-bold">{x.p.nome}</span><span className="text-[12px] text-muted">{NOME_PAPEL[x.p.papel]}{x.p.comissao ? ` · ${x.p.comissao}%` : ""}</span></Td>
                  <Td direita>{x.fixo ? eurosCentimos(x.fixo) : "–"}</Td><Td direita>{eurosCentimos(x.comissao)}<span className="block text-[12px] text-muted">{x.pagamentos} pagamentos</span></Td>
                  <Td direita className="font-bold">{eurosCentimos(x.total)}</Td>
                  <Td><span className="flex justify-end">{x.pago ? <button type="button" onClick={() => marcarPago(x.p.id, true)} title="Desfazer"><Chip tom="verde">Pago</Chip></button> : <Botao pequeno onClick={() => marcarPago(x.p.id, false)}>Marcar como pago</Botao>}</span></Td>
                </tr>
              ))}
              <tr className="bg-paper font-bold"><Td>Total</Td><Td direita>{eurosCentimos(n.time - n.comissoes)}</Td><Td direita>{eurosCentimos(n.comissoes)}</Td><Td direita>{eurosCentimos(n.time)}</Td><Td /></tr>
            </Tabela>
          )}
          <p className="mt-2 text-[12.5px] text-muted">A comissão conta o dinheiro confirmado no mês (vendas e parcelas) das vendas em que a pessoa foi closer ou SDR.</p>
        </div>
      )}

      {aba === "custos" && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Kpi titulo="Custos fixos do mês" valor={eurosCentimos(n.custosMes)} nota="Anuais contam 1/12 por mês" />
            <Kpi titulo="Por ano" valor={euros(n.custosMes * 12)} nota={`${custos.filter((c) => c.ativo).length} custos ativos`} />
            <Kpi titulo="Onde vai o dinheiro" valor={<span className="text-[14px] font-semibold">{porCategoria.length ? porCategoria.map((x) => `${x.c} ${percentagem((x.v / n.custosMes) * 100, 0)}`).join(" · ") : "–"}</span>} />
          </div>
          <div className="mt-4 flex justify-end"><Botao variante="primario" icone={Plus} onClick={() => setNovo({ nome: "", categoria: CATEGORIAS[0], valor: "", periodicidade: "mes", dia: "", pagamento: "" })}>Adicionar custo</Botao></div>
          <div className="mt-3">
            {custos.length === 0 ? <Vazio titulo="Sem custos fixos registados" texto="Ferramentas, plataformas, escritório e serviços que se pagam todos os meses ou todos os anos." /> : (
              <Tabela cabecalho={<><Th>Custo</Th><Th>Categoria</Th><Th direita>Valor</Th><Th direita>Por mês (€)</Th><Th>Cobrança</Th><Th>Pagamento</Th><Th /></>}>
                {custos.map((c) => (
                  <tr key={c.id} className={c.ativo ? "" : "opacity-50"}>
                    <Td className="font-semibold">{c.nome}</Td><Td className="text-muted">{c.categoria}</Td><Td direita>{eurosCentimos(c.valor)}/{c.periodicidade === "ano" ? "ano" : "mês"}</Td><Td direita>{eurosCentimos(c.periodicidade === "ano" ? c.valor / 12 : c.valor)}</Td>
                    <Td className="num">{c.dia_cobranca ? `dia ${c.dia_cobranca}` : "–"}</Td><Td>{c.pagamento ?? "–"}</Td>
                    <Td><span className="flex justify-end gap-1"><Botao pequeno variante="fantasma" onClick={async () => { await supabase.from("custos_fixos").update({ ativo: !c.ativo }).eq("id", c.id); await carregar(); }}>{c.ativo ? "Cancelar este custo" : "Reativar"}</Botao><button type="button" aria-label="Apagar" onClick={async () => { await supabase.from("custos_fixos").delete().eq("id", c.id); await carregar(); }} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><Trash2 size={14} /></button></span></Td>
                  </tr>
                ))}
              </Tabela>
            )}
          </div>
        </>
      )}

      {aba === "anual" && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi titulo="Bruto do ano" valor={euros(brutoAno)} nota="Valor das vendas fechadas" />
            <Kpi tom="destaque" titulo="Líquido do ano" valor={eurosCentimos(liquidoAno)} nota={`${percentagem(brutoAno ? (liquidoAno / brutoAno) * 100 : 0, 0)} do bruto já entrou`} />
            <Kpi titulo="Média mensal (bruto)" valor={euros(fechados.length ? fechados.reduce((s, a) => s + a.bruto, 0) / fechados.length : 0)} nota={`${fechados.length} meses fechados`} />
            <Kpi titulo="Melhor mês (bruto)" valor={euros(melhorMes?.bruto ?? 0)} nota={melhorMes?.bruto ? <span className="capitalize">{melhorMes.nome}</span> : "–"} />
          </div>
          <div className="mt-3 rounded-2xl border border-line bg-white p-5"><Barras itens={anual.map((a) => ({ nome: a.nome.slice(0, 3), a: a.bruto, b: a.liquido }))} /></div>
          <div className="mt-3">
            <Tabela cabecalho={<><Th>Mês</Th><Th direita>Bruto</Th><Th direita>vs mês anterior</Th><Th direita>Líquido</Th></>}>
              {anual.map((a, i) => { const ant = i ? anual[i - 1].bruto : 0; return <tr key={a.i}><Td className="font-semibold capitalize">{a.nome}</Td><Td direita>{euros(a.bruto)}</Td><Td direita className={ant && a.bruto < ant ? "text-[#b5372b]" : "text-emerald-700"}>{ant ? `${a.bruto >= ant ? "+" : ""}${Math.round(((a.bruto - ant) / ant) * 100)}%` : "–"}</Td><Td direita>{eurosCentimos(a.liquido)}</Td></tr>; })}
            </Tabela>
          </div>
        </>
      )}

      {novo && (
        <Modal aberto onFechar={() => setNovo(null)} titulo="Adicionar custo" rodape={<><Botao variante="fantasma" onClick={() => setNovo(null)}>Cancelar</Botao><Botao variante="primario" onClick={criarCusto}>Adicionar</Botao></>}>
          <Campo rotulo="Custo"><input className={campo} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} autoFocus /></Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Categoria"><select className={campo} value={novo.categoria} onChange={(e) => setNovo({ ...novo, categoria: e.target.value })}>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></Campo>
            <Campo rotulo="Valor (€)"><input className={campo} inputMode="decimal" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} /></Campo>
            <Campo rotulo="Cobrança"><select className={campo} value={novo.periodicidade} onChange={(e) => setNovo({ ...novo, periodicidade: e.target.value as "mes" | "ano" })}><option value="mes">Todos os meses</option><option value="ano">Uma vez por ano</option></select></Campo>
            <Campo rotulo="Dia da cobrança (opcional)"><input className={campo} inputMode="numeric" value={novo.dia} onChange={(e) => setNovo({ ...novo, dia: e.target.value })} /></Campo>
          </div>
          <Campo rotulo="Pagamento (opcional)"><input className={campo} value={novo.pagamento} onChange={(e) => setNovo({ ...novo, pagamento: e.target.value })} placeholder="Ex.: cartão da empresa" /></Campo>
        </Modal>
      )}
    </>
  );
}
