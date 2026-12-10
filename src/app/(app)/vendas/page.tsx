"use client";

import { useMemo, useState } from "react";
import { Plus, Receipt, Search, Undo2 } from "lucide-react";
import { supabase, type Venda } from "@/lib/db";
import { dataCompleta, diaMes, euros, eurosCentimos, iso, paraNumero } from "@/lib/formato";
import { estadoVenda, recebidoPorVenda, resumo } from "@/lib/metricas";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Abas, Avatar, Botao, Cabecalho, Campo, Chip, Kpi, Modal, SeletorPeriodo, Tabela, Td, Th, Vazio, campo, usePeriodo } from "@/components/ui";
import { VendaModal } from "@/components/VendaModal";

type Aba = "geral" | "registo" | "sinais";
const ESTADOS = ["Aguardando pagamento", "Sinal recebido", "Parcialmente pago", "Pago", "Cancelado", "Reembolsado"];

export default function Vendas() {
  const crm = useCrm();
  const p = usePeriodo(crm.hoje);
  const [aba, setAba] = useState<Aba>("geral");
  const [nova, setNova] = useState(false);
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const [resto, setResto] = useState<Venda | null>(null);
  const [f, setF] = useState({ q: "", closer: "", sdr: "", produto: "", estado: "", sinais: "abertos" });
  const rec = useMemo(() => recebidoPorVenda(crm.recebimentos), [crm.recebimentos]);
  const r = useMemo(() => resumo(crm, p.intervalo), [crm, p.intervalo]);
  const produtos = useMemo(() => [...new Set([...crm.produtos.map((x) => x.nome), ...(crm.vendas.map((v) => v.produto).filter(Boolean) as string[])])], [crm.produtos, crm.vendas]);

  const passa = (v: Venda) =>
    (!f.q || v.cliente_nome.toLowerCase().includes(f.q.toLowerCase()) || (v.email ?? "").toLowerCase().includes(f.q.toLowerCase())) &&
    (!f.closer || v.closer_id === f.closer) && (!f.sdr || v.sdr_id === f.sdr) && (!f.produto || v.produto === f.produto) &&
    (!f.estado || estadoVenda(v, rec.get(v.id)).nome === f.estado);

  const filtros = (comEstado?: boolean) => (
    <div className="mt-4 flex flex-wrap gap-2">
      <label className="relative w-full sm:w-[240px]"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={`${campo} pl-9`} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Procurar cliente" aria-label="Procurar cliente" /></label>
      <select aria-label="Closer" className={`${campo} !w-auto`} value={f.closer} onChange={(e) => setF({ ...f, closer: e.target.value })}><option value="">Todos os closers</option>{crm.closers.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
      <select aria-label="SDR" className={`${campo} !w-auto`} value={f.sdr} onChange={(e) => setF({ ...f, sdr: e.target.value })}><option value="">Todos os SDRs</option>{crm.sdrs.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
      <select aria-label="Produto" className={`${campo} !w-auto`} value={f.produto} onChange={(e) => setF({ ...f, produto: e.target.value })}><option value="">Todos os produtos</option>{produtos.map((x) => <option key={x}>{x}</option>)}</select>
      {comEstado && <select aria-label="Estado" className={`${campo} !w-auto`} value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}><option value="">Todos os estados</option>{ESTADOS.map((x) => <option key={x}>{x}</option>)}</select>}
    </div>
  );
  const Pessoa = ({ id }: { id: string | null }) => (id ? <span className="flex items-center gap-2 whitespace-nowrap"><Avatar nome={crm.nomeDe(id)} tamanho={22} />{crm.nomeDe(id)}</span> : <span className="text-muted">–</span>);

  const sinais = crm.vendas.filter((v) => v.e_sinal || v.sinal_em);
  const hojeIso = iso(crm.hoje);
  const diasAte = (d: string | null) => (d ? Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(`${hojeIso}T00:00:00`).getTime()) / 86400000) : null);
  const sinaisAbertos = sinais.filter((v) => v.e_sinal && v.estado === "ativa");
  const pagoSinal = (v: Venda) => (rec.get(v.id)?.confirmado ?? 0) + (rec.get(v.id)?.porConfirmar ?? 0);
  const sinaisVisiveis = sinais.filter((v) => {
    const d = diasAte(v.fecho_previsto);
    if (f.sinais === "abertos") return v.e_sinal && v.estado === "ativa";
    if (f.sinais === "atrasados") return v.e_sinal && v.estado === "ativa" && d !== null && d < 0;
    if (f.sinais === "fechados") return !v.e_sinal && v.estado === "ativa";
    if (f.sinais === "perdidos") return v.estado !== "ativa";
    return true;
  }).filter(passa);

  async function reembolsar(v: Venda) {
    await supabase.from("vendas").update({ estado: "reembolsada" }).eq("id", v.id);
    if (v.lead_id) {
      await supabase.from("leads").update({ etapa: "follow_up", etapa_desde: new Date().toISOString() }).eq("id", v.lead_id);
      await crm.registar(v.lead_id, "sinal", "Sinal reembolsado");
    }
    await crm.recarregar("vendas", "leads", "eventos");
  }
  async function mudarFecho(v: Venda, dia: string) {
    await supabase.from("vendas").update({ fecho_previsto: dia || null }).eq("id", v.id);
    await crm.recarregar("vendas");
  }

  const doRegisto = crm.vendas.filter(passa);
  const porMes = useMemo(() => {
    const m = new Map<string, Venda[]>();
    for (const v of doRegisto) m.set(v.data_venda.slice(0, 7), [...(m.get(v.data_venda.slice(0, 7)) ?? []), v]);
    return [...m].sort((a, z) => z[0].localeCompare(a[0]));
  }, [doRegisto]);
  const cor = (v: Venda) => (v.estado !== "ativa" ? "vermelho" : v.e_sinal ? "ambar" : v.parcelas > 1 ? "azul" : "verde");

  return (
    <>
      <Cabecalho titulo="Vendas" sub={aba === "geral" ? "Uma venda só conta como recebida depois de um fundador confirmar o pagamento" : aba === "registo" ? "Verde: pago à vista · Azul: recorrente · Amarelo: só sinal · Vermelho: cancelada" : "Follow-up de quem pagou só o sinal"}>
        <Botao icone={Plus} onClick={() => setNova(true)}>Registar venda</Botao>
      </Cabecalho>
      <Abas className="mt-4" itens={[["geral", "Visão geral"], ["registo", "Registo de vendas"], ["sinais", "Sinais"]] as const} valor={aba} onChange={setAba} />

      {aba === "geral" && (
        <>
          <div className="mt-4"><SeletorPeriodo p={p} /></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi titulo="Faturamento bruto" valor={euros(r.bruto)} nota="valor contratado" />
            <Kpi titulo="Recebido destas vendas" valor={euros(r.cash)} nota="pagamentos confirmados" />
            <Kpi titulo="Por receber" valor={euros(r.porReceber)} />
            <Kpi titulo="Vendas" valor={r.fechadas.length} nota={`${r.canceladas} canceladas · ${r.sinais.length} em sinal`} />
          </div>
          {filtros(true)}
          <div className="mt-3">
            {r.vendasDoPeriodo.filter(passa).length === 0 ? <Vazio icone={Receipt} titulo="Sem vendas neste período" texto="Regista uma venda aqui ou a partir do lead, no botão Venda." /> : (
              <Tabela cabecalho={<><Th>Lead</Th><Th>Produto</Th><Th>Closer</Th><Th>Data</Th><Th>Estado</Th><Th direita>Recebido</Th><Th direita>Valor</Th></>}>
                {r.vendasDoPeriodo.filter(passa).map((v) => {
                  const e = estadoVenda(v, rec.get(v.id));
                  return (
                    <tr key={v.id} onClick={() => setDetalhe(v.id)} className="cursor-pointer hover:bg-paper">
                      <Td className="font-semibold">{v.cliente_nome}</Td><Td className="text-muted">{v.produto ?? "–"}</Td><Td><Pessoa id={v.closer_id} /></Td><Td className="num text-muted">{diaMes(v.data_venda)}</Td>
                      <Td><Chip tom={e.tom}>{e.nome}</Chip>{(rec.get(v.id)?.porConfirmar ?? 0) > 0 && <Chip tom="cinza" className="ml-1">por confirmar</Chip>}</Td>
                      <Td direita>{eurosCentimos(rec.get(v.id)?.confirmado ?? 0)}</Td><Td direita className="font-bold">{euros(v.valor)}</Td>
                    </tr>
                  );
                })}
              </Tabela>
            )}
          </div>
        </>
      )}

      {aba === "registo" && (
        <>
          <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
            <Chip tom="verde">À vista {crm.vendas.filter((v) => cor(v) === "verde").length}</Chip><Chip tom="azul">Recorrente {crm.vendas.filter((v) => cor(v) === "azul").length}</Chip>
            <Chip tom="ambar">Sinal {crm.vendas.filter((v) => cor(v) === "ambar").length}</Chip><Chip tom="vermelho">Cancelado {crm.vendas.filter((v) => cor(v) === "vermelho").length}</Chip>
          </div>
          {filtros()}
          <div className="mt-3">
            {doRegisto.length === 0 ? <Vazio icone={Receipt} titulo="O registo de vendas está vazio" /> : (
              <Tabela cabecalho={<><Th>Data</Th><Th>Lead</Th><Th>E-mail</Th><Th>Telefone</Th><Th>Produto</Th><Th>Closer</Th><Th>SDR</Th><Th>Pagamento</Th><Th direita>Pago</Th><Th direita>Valor</Th></>}>
                {porMes.flatMap(([mes, vs]) => {
                  const ativas = vs.filter((v) => v.estado === "ativa" && !v.e_sinal);
                  return [
                    <tr key={mes} className="bg-paper"><td colSpan={10} className="px-4 py-2 text-[12px]"><b className="uppercase tracking-wide">{new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" }).format(new Date(`${mes}-01T00:00:00`))}</b><span className="ml-2 text-muted">{ativas.length} vendas · valor {euros(ativas.reduce((s, v) => s + v.valor, 0))} · pago {eurosCentimos(ativas.reduce((s, v) => s + (rec.get(v.id)?.confirmado ?? 0), 0))} · {vs.filter((v) => v.e_sinal).length} em sinal</span></td></tr>,
                    ...vs.map((v) => (
                      <tr key={v.id} onClick={() => setDetalhe(v.id)} className="cursor-pointer hover:bg-paper">
                        <Td className="num whitespace-nowrap text-muted">{dataCompleta(v.data_venda)}</Td><Td><Chip tom={cor(v)}>{v.cliente_nome}</Chip></Td><Td className="text-muted">{v.email ?? ""}</Td><Td className="num whitespace-nowrap text-muted">{v.whatsapp ?? ""}</Td>
                        <Td>{v.produto ?? "–"}</Td><Td>{crm.nomeDe(v.closer_id)}</Td><Td>{v.sdr_id ? crm.nomeDe(v.sdr_id) : "–"}</Td><Td className="whitespace-nowrap">{v.forma_pagamento ?? "–"}{v.parcelas > 1 ? ` · ${v.parcelas}x` : ""}</Td>
                        <Td direita>{eurosCentimos(rec.get(v.id)?.confirmado ?? 0)}</Td><Td direita className="font-bold">{euros(v.valor)}</Td>
                      </tr>
                    )),
                  ];
                })}
              </Tabela>
            )}
          </div>
        </>
      )}

      {aba === "sinais" && (
        <>
          <p className="mt-4 max-w-4xl text-[13px] leading-relaxed text-muted">Quem pagou só o sinal e quando era suposto fechar. O sinal não conta como venda: quando registar o restante, passa a venda na data em que fechou. Para registar um sinal, use o botão Sinal no lead. Se o lead desistiu e o sinal foi devolvido, use Reembolsar: o lead passa para Follow-up.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi titulo="Sinais em aberto" valor={sinaisAbertos.length} />
            <Kpi titulo="Sinal recebido" valor={euros(sinaisAbertos.reduce((s, v) => s + pagoSinal(v), 0))} nota="dos sinais em aberto" />
            <Kpi titulo="Valor a fechar" valor={euros(sinaisAbertos.reduce((s, v) => s + Math.max(v.valor - pagoSinal(v), 0), 0))} nota="o que falta receber" />
            <Kpi titulo="Atrasados" tom={sinaisAbertos.some((v) => (diasAte(v.fecho_previsto) ?? 0) < 0) ? "mau" : undefined} valor={sinaisAbertos.filter((v) => (diasAte(v.fecho_previsto) ?? 0) < 0).length} nota="fazer follow-up hoje" />
          </div>
          <div className="mt-4"><select aria-label="Estado dos sinais" className={`${campo} !w-auto`} value={f.sinais} onChange={(e) => setF({ ...f, sinais: e.target.value })}><option value="abertos">Em aberto e atrasados</option><option value="atrasados">Só atrasados</option><option value="fechados">Fechados</option><option value="perdidos">Perdidos e reembolsados</option><option value="todos">Todos os estados</option></select></div>
          {filtros()}
          <div className="mt-3">
            {sinaisVisiveis.length === 0 ? <Vazio icone={Receipt} titulo="Sem sinais aqui" texto="Os sinais registados no lead aparecem nesta lista." /> : (
              <Tabela cabecalho={<><Th>Sinal em</Th><Th>Cliente</Th><Th>Produto</Th><Th>Closer</Th><Th>SDR</Th><Th direita>Sinal</Th><Th direita>Total previsto</Th><Th direita>Falta</Th><Th>Fecho previsto</Th><Th>Estado</Th><Th /></>}>
                {sinaisVisiveis.map((v) => {
                  const d = diasAte(v.fecho_previsto);
                  return (
                    <tr key={v.id} className={v.e_sinal && v.estado === "ativa" && d !== null && d < 0 ? "bg-red-50/60" : ""}>
                      <Td className="num text-muted">{dataCompleta(v.sinal_em ?? v.data_venda)}</Td><Td className="font-semibold">{v.cliente_nome}</Td><Td>{v.produto ?? "–"}</Td><Td>{crm.nomeDe(v.closer_id)}</Td><Td>{v.sdr_id ? crm.nomeDe(v.sdr_id) : "–"}</Td>
                      <Td direita className="font-semibold text-gold-deep">{eurosCentimos(pagoSinal(v))}</Td><Td direita>{euros(v.valor)}</Td><Td direita>{eurosCentimos(Math.max(v.valor - pagoSinal(v), 0))}</Td>
                      <Td>{v.e_sinal && v.estado === "ativa" ? <input type="date" aria-label="Fecho previsto" className={`${campo} !h-8 !w-[140px]`} value={v.fecho_previsto ?? ""} onChange={(e) => mudarFecho(v, e.target.value)} /> : v.fecho_previsto ? dataCompleta(v.fecho_previsto) : "–"}</Td>
                      <Td>{v.estado !== "ativa" ? <Chip tom="vermelho">Reembolsado</Chip> : !v.e_sinal ? <Chip tom="verde">Fechado</Chip> : d === null ? <Chip>Sem data</Chip> : d < 0 ? <Chip tom="vermelho">Atrasado {-d} {d === -1 ? "dia" : "dias"}</Chip> : <Chip tom="azul">Faltam {d} {d === 1 ? "dia" : "dias"}</Chip>}</Td>
                      <Td>{v.e_sinal && v.estado === "ativa" && <span className="flex gap-1.5"><Botao pequeno variante="fantasma" icone={Undo2} onClick={() => reembolsar(v)}>Reembolsar</Botao><Botao pequeno variante="ouro" onClick={() => setResto(v)}>Registar resto</Botao></span>}</Td>
                    </tr>
                  );
                })}
              </Tabela>
            )}
          </div>
        </>
      )}

      {nova && <VendaModal aberto onFechar={() => setNova(false)} />}
      {detalhe && crm.vendas.find((v) => v.id === detalhe) && <DetalheVenda venda={crm.vendas.find((v) => v.id === detalhe)!} onFechar={() => setDetalhe(null)} />}
      {resto && <RestoModal venda={resto} jaPago={pagoSinal(resto)} onFechar={() => setResto(null)} />}
    </>
  );
}

function RestoModal({ venda, jaPago, onFechar }: { venda: Venda; jaPago: number; onFechar: () => void }) {
  const crm = useCrm();
  const [valor, setValor] = useState(String(Math.max(venda.valor - jaPago, 0)));
  const [data, setData] = useState(iso(new Date()));
  async function guardar() {
    const n = paraNumero(valor);
    if (!Number.isFinite(n) || n <= 0) return;
    await supabase.from("vendas").update({ e_sinal: false, data_venda: data }).eq("id", venda.id);
    await supabase.from("recebimentos").update({ tipo: "venda" }).eq("venda_id", venda.id).eq("tipo", "sinal");
    await supabase.from("recebimentos").insert({ venda_id: venda.id, valor: n, data, tipo: "venda", confirmado: true });
    if (venda.lead_id) {
      await supabase.from("leads").update({ etapa: "venda", etapa_desde: new Date().toISOString() }).eq("id", venda.lead_id);
      await crm.registar(venda.lead_id, "venda", `Resto do sinal pago · venda fechada (${venda.valor} €)`);
    }
    await crm.avisar("venda", "Venda registada", `${venda.cliente_nome} · ${venda.valor} € (sinal fechado)`);
    await crm.recarregar("vendas", "recebimentos", "leads", "alunos", "eventos");
    onFechar();
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Registar o resto" sub={`${venda.cliente_nome} · total ${euros(venda.valor)} · sinal ${eurosCentimos(jaPago)}`} rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar}>Fechar a venda</Botao></>}>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Valor recebido agora (€)"><input className={campo} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></Campo>
        <Campo rotulo="Data do fecho"><input type="date" className={campo} value={data} onChange={(e) => setData(e.target.value)} /></Campo>
      </div>
      <p className="text-[12.5px] text-muted">A venda passa a contar na data do fecho e o lead vai para Venda concluída.</p>
    </Modal>
  );
}

function DetalheVenda({ venda, onFechar }: { venda: Venda; onFechar: () => void }) {
  const crm = useCrm();
  const { perfil } = useSessao();
  const fundador = perfil?.papel === "fundador";
  const recs = crm.recebimentos.filter((r) => r.venda_id === venda.id);
  const e = estadoVenda(venda, recebidoPorVenda(recs).get(venda.id));
  const [valor, setValor] = useState("");
  const [data, setData] = useState(iso(new Date()));

  async function acrescentar() {
    const n = paraNumero(valor);
    if (!Number.isFinite(n) || n <= 0) return;
    await supabase.from("recebimentos").insert({ venda_id: venda.id, valor: n, data, tipo: venda.e_sinal ? "sinal" : "venda", confirmado: true });
    if (!fundador) await crm.avisar("pagamento_por_confirmar", "Pagamento por confirmar", `${venda.cliente_nome} · ${n} €`);
    setValor("");
    await crm.recarregar("recebimentos", "alunos");
  }
  async function confirmar(id: string) {
    await supabase.from("recebimentos").update({ confirmado: true }).eq("id", id);
    await crm.avisar("pagamento_confirmado", "Pagamento confirmado", venda.cliente_nome);
    await crm.recarregar("recebimentos", "alunos");
  }
  async function mudarEstado(estado: Venda["estado"]) {
    await supabase.from("vendas").update({ estado }).eq("id", venda.id);
    await crm.recarregar("vendas");
  }
  return (
    <Modal aberto onFechar={onFechar} largo titulo={venda.cliente_nome} sub={`${venda.produto ?? "Venda"} · ${euros(venda.valor)} · ${dataCompleta(venda.data_venda)}`}>
      <div className="flex flex-wrap items-center gap-2 text-[13.5px]"><Chip tom={e.tom}>{e.nome}</Chip><span className="text-muted">Closer {crm.nomeDe(venda.closer_id)}{venda.sdr_id ? ` · SDR ${crm.nomeDe(venda.sdr_id)}` : ""} · {venda.forma_pagamento ?? "–"}{venda.parcelas > 1 ? ` · ${venda.parcelas}x` : ""}</span></div>
      {venda.observacoes && <p className="rounded-xl bg-paper p-3 text-[13.5px]">{venda.observacoes}</p>}
      <div>
        <p className="mb-2 text-[13px] font-bold">Pagamentos</p>
        {recs.length === 0 && <p className="text-[13px] text-muted">Ainda sem pagamentos registados.</p>}
        <ul className="divide-y divide-line rounded-xl border border-line">
          {recs.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13.5px]">
              <span><b className="num">{eurosCentimos(r.valor)}</b> <span className="text-muted">· {dataCompleta(r.data)} · {r.tipo}</span></span>
              {r.confirmado ? <Chip tom="verde">Confirmado</Chip> : fundador ? <Botao pequeno variante="ouro" onClick={() => confirmar(r.id)}>Confirmar pagamento</Botao> : <Chip tom="cinza">Por confirmar</Chip>}
            </li>
          ))}
        </ul>
      </div>
      {venda.estado === "ativa" && (
        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <Campo rotulo="Valor (€)"><input className={campo} inputMode="decimal" value={valor} onChange={(ev) => setValor(ev.target.value)} /></Campo>
          <Campo rotulo="Data"><input type="date" className={campo} value={data} onChange={(ev) => setData(ev.target.value)} /></Campo>
          <Botao onClick={acrescentar}>Registar pagamento</Botao>
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {venda.estado === "ativa" ? <><Botao pequeno variante="perigo" onClick={() => mudarEstado("cancelada")}>Cancelar venda</Botao><Botao pequeno variante="perigo" onClick={() => mudarEstado("reembolsada")}>Marcar como reembolsada</Botao></> : <Botao pequeno onClick={() => mudarEstado("ativa")}>Reativar venda</Botao>}
      </div>
    </Modal>
  );
}
