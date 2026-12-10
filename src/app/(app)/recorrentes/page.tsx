"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Check, Plus, Repeat, Search, TriangleAlert } from "lucide-react";
import { supabase, type Plano } from "@/lib/db";
import { dataCompleta, diaMes, euros, eurosCentimos, iso, paraNumero } from "@/lib/formato";
import { situacaoPlano } from "@/lib/metricas";
import { useCrm } from "@/components/Crm";
import { Abas, Botao, Cabecalho, Campo, Chip, Kpi, Modal, Tabela, Td, Th, Vazio, area, campo } from "@/components/ui";

const METODOS = ["Stripe recorrente", "Stripe (link)", "MB WAY", "Transferência", "Klarna", "Revolut", "Dinheiro"];

function Segmentos({ p, atrasado }: { p: Plano; atrasado: boolean }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {Array.from({ length: Math.min(p.n_parcelas, 12) }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < p.pagas ? "bg-emerald-500" : i === p.pagas && atrasado ? "bg-red-500" : "bg-black/10"}`} />)}
    </span>
  );
}

export default function Recorrentes() {
  const crm = useCrm();
  const [vista, setVista] = useState<"parcela" | "lista">("parcela");
  const [q, setQ] = useState("");
  const [sit, setSit] = useState("");
  const [qual, setQual] = useState("ativo");
  const [novo, setNovo] = useState(false);
  const [sobre, setSobre] = useState<number | null>(null);
  const [arrastado, setArrastado] = useState<string | null>(null);

  const planos = useMemo(() => crm.planos.map((p) => ({ p, s: situacaoPlano(p, crm.hoje) })), [crm.planos, crm.hoje]);
  const ativos = planos.filter((x) => x.p.estado === "ativo");
  const atrasados = ativos.filter((x) => x.s.atrasado);
  const em7 = ativos.filter((x) => !x.s.atrasado && x.s.dias <= 7);
  const mesAtual = iso(crm.hoje).slice(0, 7);
  const recebidoMes = crm.recebimentos.filter((r) => r.tipo === "parcela" && r.data.startsWith(mesAtual)).reduce((s, r) => s + r.valor, 0);

  const passa = (x: (typeof planos)[number]) =>
    (!q || x.p.aluno_nome.toLowerCase().includes(q.toLowerCase())) &&
    (!sit || (sit === "atraso" && x.s.atrasado) || (sit === "7" && !x.s.atrasado && x.s.dias <= 7) || (sit === "dia" && !x.s.atrasado));

  async function pagar(p: Plano) {
    const pagas = p.pagas + 1;
    await supabase.from("planos").update({ pagas, estado: pagas >= p.n_parcelas ? "quitado" : "ativo" }).eq("id", p.id);
    await supabase.from("recebimentos").insert({ plano_id: p.id, venda_id: p.venda_id, valor: p.valor_parcela, data: iso(new Date()), tipo: "parcela", confirmado: true });
    await crm.recarregar("planos", "recebimentos");
  }
  async function cancelar(p: Plano) {
    await supabase.from("planos").update({ estado: p.estado === "cancelado" ? "ativo" : "cancelado" }).eq("id", p.id);
    await crm.recarregar("planos");
  }

  const maxCol = Math.max(4, ...ativos.map((x) => x.p.pagas));
  const colunas = Array.from({ length: maxCol }, (_, i) => i + 1);
  const cartaoPlano = (x: (typeof planos)[number]) => (
    <article key={x.p.id} draggable onDragStart={() => setArrastado(x.p.id)} onDragEnd={() => setArrastado(null)} className={`rounded-xl border bg-white p-3 ${x.s.atrasado ? "border-red-200" : "border-line"}`}>
      <p className="text-[14px] font-bold">{x.p.aluno_nome}</p>
      <div className="mt-2"><Segmentos p={x.p} atrasado={x.s.atrasado} /></div>
      <p className="num mt-1.5 text-[12.5px] text-muted">{x.p.pagas}/{x.p.n_parcelas} pagas · {eurosCentimos(x.p.valor_parcela)}</p>
      <p className={`mt-1 flex items-center gap-1 text-[12.5px] ${x.s.atrasado ? "font-semibold text-[#b5372b]" : "text-muted"}`}>{x.s.atrasado ? <TriangleAlert size={12} /> : <CalendarDays size={12} />}{x.s.atrasado ? `Atrasada ${-x.s.dias} ${x.s.dias === -1 ? "dia" : "dias"} (${diaMes(x.s.proxima)})` : `Vence ${diaMes(x.s.proxima)}`}</p>
      <div className="mt-2 flex items-center justify-between"><span className="truncate text-[12px] text-muted">{x.p.metodo ?? ""}</span><Botao pequeno icone={Check} onClick={() => pagar(x.p)}>Paga</Botao></div>
    </article>
  );

  return (
    <>
      <Cabecalho titulo="Recorrentes" sub="Alunos que pagam em parcelas: quem está em dia, quem está atrasado, quem já quitou e quem cancelou">
        <Botao variante="primario" icone={Plus} onClick={() => setNovo(true)}>Novo plano</Botao>
      </Cabecalho>
      <div className="mt-5 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi titulo="A pagar parcelas" valor={ativos.length} nota="Planos ativos" />
        <Kpi titulo="Em atraso" tom={atrasados.length ? "mau" : undefined} valor={atrasados.length} nota={`${eurosCentimos(atrasados.reduce((s, x) => s + x.p.valor_parcela, 0))} vencidos`} />
        <Kpi titulo="Vencem em 7 dias" valor={em7.length} nota={eurosCentimos(em7.reduce((s, x) => s + x.p.valor_parcela, 0))} />
        <Kpi titulo="Por receber" valor={eurosCentimos(ativos.reduce((s, x) => s + x.s.emAberto, 0))} nota="Parcelas pendentes dos ativos" />
        <Kpi titulo="Recebido este mês" valor={eurosCentimos(recebidoMes)} nota="Parcelas marcadas como pagas" />
        <Kpi titulo="Quitados · Cancelados" valor={`${planos.filter((x) => x.p.estado === "quitado").length} · ${planos.filter((x) => x.p.estado === "cancelado").length}`} nota="Ver na lista" />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Abas itens={[["parcela", "Por parcela"], ["lista", "Lista"]] as const} valor={vista} onChange={setVista} />
        <label className="relative w-full sm:w-[240px]"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={`${campo} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar aluno" aria-label="Procurar aluno" /></label>
        <select aria-label="Situação" className={`${campo} !w-auto`} value={sit} onChange={(e) => setSit(e.target.value)}><option value="">Todas as situações</option><option value="atraso">Em atraso</option><option value="7">Vencem em 7 dias</option><option value="dia">Em dia</option></select>
        {vista === "lista" && <select aria-label="Planos" className={`${campo} !w-auto`} value={qual} onChange={(e) => setQual(e.target.value)}><option value="ativo">A pagar</option><option value="quitado">Quitados</option><option value="cancelado">Cancelados</option></select>}
      </div>

      {crm.planos.length === 0 ? <div className="mt-4"><Vazio icone={Repeat} titulo="Ainda não há planos de parcelas" texto="Vendas registadas com Pagamento Recorrente criam o plano sozinhas. Use «Novo plano» para casos fora do CRM." /></div> : vista === "parcela" ? (
        <>
          <p className="mt-3 text-[12.5px] text-muted">Cada coluna é o número de parcelas já pagas. Quando o aluno pagar, arraste o cartão para a coluna seguinte ou use «Paga». Quem passa do vencimento vai sozinho para «Em atraso».</p>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-4">
            <div className="w-[250px] shrink-0 rounded-2xl bg-red-50 p-2">
              <p className="flex justify-between px-2 py-1 text-[13.5px] font-bold text-[#b5372b]">Em atraso <span className="num">{atrasados.filter(passa).length}</span></p>
              <p className="px-2 text-[12px] text-muted">{eurosCentimos(atrasados.reduce((s, x) => s + x.p.valor_parcela, 0))} vencidos</p>
              <div className="mt-2 space-y-2">{atrasados.filter(passa).map((x) => cartaoPlano(x))}</div>
            </div>
            {colunas.map((n) => {
              const daqui = ativos.filter((x) => !x.s.atrasado && x.p.pagas === n).filter(passa);
              return (
                <div key={n} onDragOver={(e) => { e.preventDefault(); setSobre(n); }} onDragLeave={() => setSobre(null)}
                  onDrop={() => { const x = planos.find((y) => y.p.id === arrastado); setSobre(null); if (x && x.p.pagas === n - 1) pagar(x.p); }}
                  className={`w-[250px] shrink-0 rounded-2xl p-2 ${sobre === n ? "bg-gold-wash ring-1 ring-gold-line" : "bg-black/[0.035]"}`}>
                  <p className="flex justify-between px-2 py-1 text-[13.5px] font-bold">{n} {n === 1 ? "paga" : "pagas"} <span className="num text-muted">{daqui.length}</span></p>
                  <p className="px-2 text-[12px] text-muted">{eurosCentimos(daqui.reduce((s, x) => s + x.p.valor_parcela, 0))} na próxima parcela</p>
                  <div className="mt-2 space-y-2">{daqui.length === 0 ? <p className="py-5 text-center text-[12.5px] text-muted">Ninguém aqui</p> : daqui.map((x) => cartaoPlano(x))}</div>
                </div>
              );
            })}
          </div>
          {ativos.some((x) => x.p.pagas === 0 && !x.s.atrasado) && <p className="text-[12.5px] text-muted">Planos ainda sem nenhuma parcela paga aparecem na Lista.</p>}
        </>
      ) : (
        <div className="mt-4">
          <Tabela cabecalho={<><Th>Aluno</Th><Th>Entrada</Th><Th>Parcelas</Th><Th direita>Valor</Th><Th direita>Pago</Th><Th direita>Em aberto</Th><Th>Próxima</Th><Th>Situação</Th><Th /></>}>
            {planos.filter((x) => x.p.estado === qual).filter(passa).map((x) => (
              <tr key={x.p.id}>
                <Td><span className="block font-semibold">{x.p.aluno_nome}</span><span className="text-[12px] text-muted">{x.p.metodo ?? ""}</span></Td>
                <Td className="num text-muted">{dataCompleta(x.p.data_entrada)}</Td>
                <Td><span className="block w-24"><Segmentos p={x.p} atrasado={x.s.atrasado} /></span><span className="num text-[12px] text-muted">{x.p.pagas}/{x.p.n_parcelas}</span></Td>
                <Td direita>{euros(x.p.valor_total)}</Td><Td direita>{eurosCentimos(x.p.pagas * x.p.valor_parcela)}</Td><Td direita>{eurosCentimos(x.s.emAberto)}</Td>
                <Td className="num">{x.s.quitado ? "–" : `${x.p.pagas + 1}ª · ${diaMes(x.s.proxima)}`}</Td>
                <Td>{x.p.estado === "cancelado" ? <Chip tom="cinza">Cancelado</Chip> : x.s.quitado ? <Chip tom="verde">Quitado</Chip> : x.s.atrasado ? <Chip tom="vermelho">Atrasado {-x.s.dias} dias</Chip> : <Chip tom="azul">Em dia</Chip>}</Td>
                <Td><span className="flex justify-end gap-1.5">{x.p.estado === "ativo" && <Botao pequeno icone={Check} onClick={() => pagar(x.p)}>Paga</Botao>}{x.p.estado !== "quitado" && <Botao pequeno variante="fantasma" onClick={() => cancelar(x.p)}>{x.p.estado === "cancelado" ? "Reativar" : "Cancelar"}</Botao>}</span></Td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}
      {novo && <NovoPlano onFechar={() => setNovo(false)} />}
    </>
  );
}

function NovoPlano({ onFechar }: { onFechar: () => void }) {
  const crm = useCrm();
  const [f, setF] = useState({ nome: "", email: "", whatsapp: "", total: "", n: "3", parcela: "", entrada: iso(new Date()), dia: "", pagas: "0", metodo: METODOS[0], obs: "" });
  const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((a) => ({ ...a, [k]: v }));
  async function criar() {
    const total = paraNumero(f.total), n = Math.round(paraNumero(f.n)), pagas = Math.round(paraNumero(f.pagas) || 0);
    if (!f.nome.trim()) return setErro("Falta o nome do aluno.");
    if (!(total > 0) || !(n > 0)) return setErro("Indica o valor total e o número de parcelas.");
    const parcela = f.parcela ? paraNumero(f.parcela) : Math.round((total / n) * 100) / 100;
    const { error } = await supabase.from("planos").insert({ aluno_nome: f.nome.trim(), email: f.email || null, whatsapp: f.whatsapp || null, valor_total: total, n_parcelas: n, valor_parcela: parcela, data_entrada: f.entrada, dia_pagamento: f.dia ? Math.round(paraNumero(f.dia)) : null, pagas: Math.min(pagas, n), metodo: f.metodo, observacoes: f.obs || null, estado: pagas >= n ? "quitado" : "ativo" });
    if (error) return setErro("Não foi possível criar o plano. Confirma os valores.");
    await crm.recarregar("planos");
    onFechar();
  }
  return (
    <Modal aberto onFechar={onFechar} largo titulo="Novo plano de parcelas" sub="Vendas registadas no CRM com mais de uma parcela já criam o plano sozinhas. Use isto para casos fora do CRM." rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={criar}>Criar plano</Botao></>}>
      <Campo rotulo="Nome do aluno"><input className={campo} value={f.nome} onChange={(e) => set("nome", e.target.value)} autoFocus /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="E-mail"><input type="email" className={campo} value={f.email} onChange={(e) => set("email", e.target.value)} /></Campo>
        <Campo rotulo="WhatsApp"><input className={campo} value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} /></Campo>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Campo rotulo="Valor total (€)"><input className={campo} inputMode="decimal" value={f.total} onChange={(e) => set("total", e.target.value)} /></Campo>
        <Campo rotulo="Nº de parcelas"><input className={campo} inputMode="numeric" value={f.n} onChange={(e) => set("n", e.target.value)} /></Campo>
        <Campo rotulo="Valor da parcela (€)"><input className={campo} inputMode="decimal" value={f.parcela} onChange={(e) => set("parcela", e.target.value)} placeholder="auto" /></Campo>
        <Campo rotulo="Data de entrada"><input type="date" className={campo} value={f.entrada} onChange={(e) => set("entrada", e.target.value)} /></Campo>
        <Campo rotulo="Dia de pagamento" dica="Vazio = mesmo dia da entrada"><input className={campo} inputMode="numeric" value={f.dia} onChange={(e) => set("dia", e.target.value)} /></Campo>
        <Campo rotulo="Parcelas já pagas"><input className={campo} inputMode="numeric" value={f.pagas} onChange={(e) => set("pagas", e.target.value)} /></Campo>
      </div>
      <Campo rotulo="Método"><select className={campo} value={f.metodo} onChange={(e) => set("metodo", e.target.value)}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select></Campo>
      <Campo rotulo="Observações"><textarea className={area} value={f.obs} onChange={(e) => set("obs", e.target.value)} /></Campo>
      {erro && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13.5px]">{erro}</p>}
    </Modal>
  );
}
