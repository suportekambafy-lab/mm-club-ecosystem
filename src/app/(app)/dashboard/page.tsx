"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleCheck, Clock } from "lucide-react";
import { supabase } from "@/lib/db";
import { decimal, diaHora, euros, eurosCentimos, iso, percentagem } from "@/lib/formato";
import { diaNoIntervalo, noIntervalo, recebidoPorVenda, resumo, situacaoPlano } from "@/lib/metricas";
import { diasUteis, type Intervalo } from "@/lib/periodo";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Abas, Avatar, Botao, Cabecalho, Cartao, Chip, Kpi, SeletorPeriodo, Tabela, Td, Th, Titulo2, campo, usePeriodo } from "@/components/ui";
import { Barras } from "@/components/graficos";
import { Ranking } from "@/components/Ranking";

export default function VisaoGeral() {
  const [aba, setAba] = useState<"numeros" | "fecho">("numeros");
  return (
    <>
      <Abas itens={[["numeros", "Números da equipa"], ["fecho", "Fecho do dia"]] as const} valor={aba} onChange={setAba} />
      <div className="mt-5">{aba === "numeros" ? <Numeros /> : <FechoDoDia />}</div>
    </>
  );
}

function Numeros() {
  const crm = useCrm();
  const p = usePeriodo(crm.hoje);
  const [grupo, setGrupo] = useState<"todos" | "closers" | "sdrs">("todos");
  const [pessoa, setPessoa] = useState("");
  const alvo = crm.pessoa(pessoa);
  const filtro = alvo ? (alvo.papel === "sdr" ? { sdr: alvo.id } : { closer: alvo.id }) : {};
  const r = useMemo(() => resumo(crm, p.intervalo, filtro), [crm, p.intervalo, pessoa]); // eslint-disable-line react-hooks/exhaustive-deps
  const dias = diasUteis(p.intervalo);
  const passo = (a: number, t: number) => (t > 0 ? `${percentagem((a / t) * 100)} do passo anterior` : "– do passo anterior");

  const oportunidade = useMemo(() => {
    const rec = recebidoPorVenda(crm.recebimentos);
    const sinais = crm.vendas.filter((v) => v.e_sinal && v.estado === "ativa");
    const sinal = sinais.reduce((s, v) => s + Math.max(v.valor - (rec.get(v.id)?.confirmado ?? 0) - (rec.get(v.id)?.porConfirmar ?? 0), 0), 0);
    const planos = crm.planos.filter((x) => x.estado === "ativo").map((x) => situacaoPlano(x, crm.hoje));
    const recorr = planos.reduce((s, x) => s + x.emAberto, 0);
    const parcial = crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa" && v.parcelas <= 1).reduce((s, v) => { const pg = rec.get(v.id)?.confirmado ?? 0; return s + (pg > 0 && pg < v.valor ? v.valor - pg : 0); }, 0);
    return { sinal, nSinais: sinais.length, recorr, parcial, total: sinal + recorr + parcial };
  }, [crm]);

  const linhasCloser = crm.closers.map((c) => ({ c, x: resumo(crm, p.intervalo, { closer: c.id }) }));
  const linhasSdr = crm.sdrs.map((c) => ({ c, x: resumo(crm, p.intervalo, { sdr: c.id }) }));

  const semanas = useMemo(() => {
    const out: { titulo: string; dias: { d: Date; x: ReturnType<typeof resumo>; caixa: number }[] }[] = [];
    for (let d = new Date(p.intervalo.fim); d >= p.intervalo.inicio; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)) {
      if (d.getDay() === 0) continue;
      const seg = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
      const titulo = `Semana de ${seg.getDate()}/${seg.getMonth() + 1}`;
      const um: Intervalo = { inicio: new Date(d), fim: new Date(d) };
      const caixa = crm.recebimentos.filter((x) => x.confirmado && x.data === iso(d)).reduce((s, x) => s + x.valor, 0);
      if (!out.length || out[out.length - 1].titulo !== titulo) out.push({ titulo, dias: [] });
      out[out.length - 1].dias.push({ d: new Date(d), x: resumo(crm, um, filtro), caixa });
    }
    return out.slice(0, 6);
  }, [crm, p.intervalo, pessoa]); // eslint-disable-line react-hooks/exhaustive-deps

  const origens = useMemo(() => {
    const m = new Map<string, { leads: number; call: number; vendas: number }>();
    const comCall = new Set(crm.calls.filter((c) => c.estado !== "cancelada").map((c) => c.lead_id));
    const comVenda = new Set(crm.vendas.filter((v) => !v.e_sinal && v.estado === "ativa").map((v) => v.lead_id));
    for (const l of crm.leads.filter((x) => noIntervalo(x.created_at, p.intervalo))) {
      const o = m.get(l.origem ?? "Sem origem") ?? { leads: 0, call: 0, vendas: 0 };
      o.leads += 1; if (comCall.has(l.id)) o.call += 1; if (comVenda.has(l.id)) o.vendas += 1;
      m.set(l.origem ?? "Sem origem", o);
    }
    return [...m].sort((a, z) => z[1].leads - a[1].leads);
  }, [crm, p.intervalo]);
  const motivos = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of crm.leads.filter((x) => x.etapa === "perdido" && noIntervalo(x.etapa_desde, p.intervalo))) m.set(l.motivo_perda ?? "Outro", (m.get(l.motivo_perda ?? "Outro") ?? 0) + 1);
    return [...m].sort((a, z) => z[1] - a[1]);
  }, [crm, p.intervalo]);
  const nomeLead = (id: string) => crm.leads.find((l) => l.id === id)?.nome ?? "Lead";
  const media = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);
  const mBruto = media(linhasCloser.map((l) => l.x.bruto));

  return (
    <>
      <Cabecalho titulo="Visão geral" sub="Os números da equipa no período escolhido, calculados a partir do Kanban, da agenda, do fecho do dia e das vendas" />
      <div className="mt-4"><SeletorPeriodo p={p} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">Equipa</span>
        <Abas itens={[["todos", "Todos"], ["closers", "Closers"], ["sdrs", "SDRs"]] as const} valor={grupo} onChange={(g) => { setGrupo(g); setPessoa(""); }} />
        <span className="ml-2 text-muted">Pessoa</span>
        <select aria-label="Pessoa" className={`${campo} !w-auto`} value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
          <option value="">Toda a equipa</option>
          {crm.ativos.filter((x) => grupo === "todos" ? x.papel !== "cs" : grupo === "closers" ? x.vende || x.papel === "closer" : x.papel === "sdr").map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
        <span className="text-muted">{alvo ? `A ver ${alvo.nome}` : "A ver a equipa toda"}</span>
      </div>

      <Titulo2>Funil do período</Titulo2>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi titulo="1. Leads novos" valor={r.leadsNovos} nota="Entraram no período" />
        <Kpi titulo="2. Conversas iniciadas" valor={r.conversas} nota={passo(r.conversas, r.leadsNovos)} />
        <Kpi titulo="3. Responderam" valor={r.respostas} nota={passo(r.respostas, r.conversas)} />
        <Kpi titulo="4. Calls marcadas" valor={r.callsMarcadas} nota={passo(r.callsMarcadas, r.respostas)} />
        <Kpi titulo="5. Calls realizadas" valor={r.realizadas} nota={passo(r.realizadas, r.callsMarcadas)} />
        <Kpi titulo="6. Vendas" tom="destaque" valor={r.fechadas.length} nota={passo(r.fechadas.length, r.realizadas)} />
      </div>

      {grupo !== "sdrs" && (
        <>
          <Titulo2>Fecho (closers)</Titulo2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi tom="destaque" titulo="Faturamento bruto" valor={euros(r.bruto)} nota="Valor das vendas fechadas" />
            <Kpi tom="ouro" titulo="Cash collect (líquido)" valor={eurosCentimos(r.cash)} nota={`O que já entrou no caixa · ${percentagem(r.pctCash)} do bruto`} />
            <Kpi titulo="Valor em oportunidade" valor={euros(oportunidade.total)} nota={`Sinal ${euros(oportunidade.sinal)} (${oportunidade.nSinais}) · Recorrentes por receber ${euros(oportunidade.recorr)} · Pago em parte ${euros(oportunidade.parcial)} · em aberto hoje`} />
            <Kpi titulo="Vendas fechadas" valor={r.fechadas.length} nota="Sem canceladas nem reembolsadas" />
            <Kpi titulo="Ticket médio" valor={eurosCentimos(r.ticket)} nota="Só produtos que contam para o ticket" />
            <Kpi titulo="Calls agendadas" valor={r.callsMarcadas} nota="Uma por marcação (no-show remarcado é a mesma call)" />
            <Kpi titulo="Calls realizadas" valor={r.realizadas} nota="O lead apareceu" />
            <Kpi titulo="Realizadas por dia" valor={decimal(dias ? r.realizadas / dias : 0)} nota={`Do time em ${dias} dias · ${decimal(dias && crm.closers.length ? r.realizadas / dias / crm.closers.length : 0)} por closer`} />
            <Kpi titulo="Não compareceu" valor={r.noShow} nota="Faltou e ainda não foi remarcada" />
            <Kpi titulo="Taxa de comparecimento" valor={percentagem(r.comparecimento)} nota="Realizadas ÷ (realizadas + faltas)" />
            <Kpi titulo="Taxa de no-show" valor={percentagem(r.taxaNoShow)} nota={`${r.noShow} faltas · com o comparecimento dá 100%`} />
            <Kpi titulo="Taxa de fecho" valor={percentagem(r.conversao)} nota="Vendas ÷ calls realizadas" />
            <Kpi titulo="Sem resultado" tom={r.semResultado.length ? "mau" : undefined} valor={r.semResultado.length} nota="Já passou e o closer não registou" />
            <Kpi titulo="Por acontecer" valor={r.porAcontecer} nota="Marcadas para mais tarde" />
            <Kpi titulo="Remarcadas" valor={r.remarcadas} nota="Mudaram de hora (não somam)" />
            <Kpi titulo="Sinais" valor={`${r.sinais.length} · ${eurosCentimos(r.sinalRecebido)}`} nota="Vendas que ficaram com sinal" />
          </div>
          <p className="mt-2 text-[12.5px] text-muted">Conferência: {r.callsMarcadas} agendadas = {r.realizadas} realizadas + {r.noShow} não compareceu + {r.semResultado.length} sem resultado + {r.porAcontecer} por acontecer {r.callsMarcadas === r.realizadas + r.noShow + r.semResultado.length + r.porAcontecer ? "✓" : ""}</p>
          {r.semResultado.length > 0 && (
            <Cartao className="mt-3" titulo={`Calls sem resultado (${r.semResultado.length})`}>
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{r.semResultado.map((c) => <li key={c.id}><Link href={`/leads?lead=${c.lead_id}`} className="block rounded-xl border border-line px-3 py-2 text-[13.5px] hover:border-gold-line"><b>{nomeLead(c.lead_id)}</b><span className="block text-[12px] text-muted">{crm.nomeDe(c.closer_id)} · {diaHora(c.inicio)}</span></Link></li>)}</ul>
            </Cartao>
          )}
        </>
      )}

      {grupo !== "closers" && (
        <>
          <Titulo2>Pré-venda (SDRs)</Titulo2>
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <Kpi titulo="Leads novos" valor={r.leadsNovos} nota={`${r.semSdr} ainda sem SDR`} />
            <Kpi titulo="Conversas iniciadas" valor={r.conversas} nota="Leads com quem o SDR falou" />
            <Kpi titulo="Respostas" valor={r.respostas} nota={`Taxa de resposta ${percentagem(r.taxaResposta)}`} />
            <Kpi titulo="Ligações feitas" valor={r.ligacoes} nota={`${r.atendidas} atendidas (${percentagem(r.ligacoes ? (r.atendidas / r.ligacoes) * 100 : 0)})`} />
            <Kpi titulo="Calls marcadas" valor={r.callsMarcadas} nota="Pela data da call" />
            <Kpi titulo="Taxa call marcada" valor={percentagem(r.taxaCall)} nota="Calls marcadas ÷ respostas" />
            <Kpi titulo="Calls por ligação" valor={percentagem(r.callsPorLigacao)} nota="Calls marcadas ÷ ligações feitas" />
            <Kpi titulo="No-show dos leads" valor={r.noShow} nota={`${percentagem(r.taxaNoShow)} das calls que já aconteceram`} />
            <Kpi titulo="Leads qualificados" valor={r.qualificados} nota="Leads A e B contactados" />
          </div>
        </>
      )}

      {grupo !== "sdrs" && (
        <Cartao className="mt-6" titulo="Closers lado a lado" acao={<span className="flex gap-3 text-[12px] text-muted"><span className="flex items-center gap-1.5"><i className="ouro h-2.5 w-2.5 rounded-sm" />Bruto</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-ink" />Líquido</span></span>}>
          {linhasCloser.length === 0 ? <p className="py-6 text-center text-[13px] text-muted">Ainda sem closers na equipa.</p> : (
            <>
              <Barras itens={linhasCloser.map((l) => ({ nome: l.c.nome.split(" ")[0], a: l.x.bruto, b: l.x.cash }))} />
              <div className="-mx-5 mt-4 overflow-x-auto"><table className="w-full text-[13px]">
                <thead><tr className="border-y border-line text-left text-[12px] text-muted">{["Closer", "Realizadas", "Por dia", "Comparecimento", "No-show", "Sem resultado", "Vendas", "Taxa de fecho", "Bruto", "Líquido"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{linhasCloser.map(({ c, x }) => (
                  <tr key={c.id}><td className="px-4 py-2 font-semibold">{c.nome}</td><td className="num px-4">{x.realizadas}</td><td className="num px-4">{decimal(dias ? x.realizadas / dias : 0)}</td><td className="num px-4">{percentagem(x.comparecimento)}</td><td className="num px-4">{x.noShow}</td><td className="num px-4">{x.semResultado.length}</td><td className="num px-4">{x.fechadas.length}</td><td className="num px-4">{percentagem(x.conversao)}</td><td className={`num px-4 font-bold ${x.bruto >= mBruto && x.bruto > 0 ? "text-emerald-700" : ""}`}>{euros(x.bruto)}</td><td className="num px-4">{eurosCentimos(x.cash)}</td></tr>
                ))}</tbody>
              </table></div>
            </>
          )}
        </Cartao>
      )}
      {grupo !== "closers" && (
        <Cartao className="mt-3" titulo="SDRs lado a lado">
          {linhasSdr.length === 0 ? <p className="py-6 text-center text-[13px] text-muted">Ainda sem SDRs na equipa.</p> : (
            <div className="-mx-5 overflow-x-auto"><table className="w-full text-[13px]">
              <thead><tr className="border-y border-line text-left text-[12px] text-muted">{["SDR", "Conversas", "Taxa resp.", "Ligações", "Calls marcadas", "Taxa call", "Calls/ligação", "Realizadas", "No-show", "Taxa no-show", "Vendas", "Conversão", "Bruto", "Líquido"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{linhasSdr.map(({ c, x }) => (
                <tr key={c.id}><td className="px-4 py-2 font-semibold">{c.nome}</td><td className="num px-4">{x.conversas}</td><td className="num px-4">{percentagem(x.taxaResposta)}</td><td className="num px-4">{x.ligacoes}</td><td className="num px-4">{x.callsMarcadas}</td><td className="num px-4">{percentagem(x.taxaCall)}</td><td className="num px-4">{percentagem(x.callsPorLigacao)}</td><td className="num px-4">{x.realizadas}</td><td className="num px-4">{x.noShow}</td><td className="num px-4">{percentagem(x.taxaNoShow)}</td><td className="num px-4">{x.fechadas.length}</td><td className="num px-4">{percentagem(x.conversao)}</td><td className="num px-4 font-bold">{euros(x.bruto)}</td><td className="num px-4">{eurosCentimos(x.cash)}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Cartao>
      )}

      <Cartao className="mt-3" titulo="Dia a dia" sub="Por semana, com o total de cada semana">
        <div className="-mx-5 overflow-x-auto"><table className="w-full text-[13px]">
          <thead><tr className="border-y border-line text-left text-[12px] text-muted">{["Dia", "Calls marcadas", "Realizadas", "No-show", "Vendas", "Caixa (líquido)", "Faturamento (bruto)"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{semanas.flatMap((s) => [
            <tr key={s.titulo} className="bg-paper"><td colSpan={7} className="px-4 py-1.5 text-[11.5px] font-bold uppercase tracking-wide text-muted">{s.titulo}</td></tr>,
            ...s.dias.map(({ d, x, caixa }) => <tr key={iso(d)} className="border-t border-line"><td className="px-4 py-1.5 capitalize">{new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "2-digit", month: "2-digit" }).format(d)}</td><td className="num px-4">{x.callsMarcadas}</td><td className="num px-4">{x.realizadas}</td><td className="num px-4">{x.noShow}</td><td className="num px-4">{x.fechadas.length}</td><td className="num px-4">{eurosCentimos(caixa)}</td><td className="num px-4">{euros(x.bruto)}</td></tr>),
            <tr key={`${s.titulo}-t`} className="border-t border-line font-bold"><td className="px-4 py-1.5">Total da semana</td><td className="num px-4">{s.dias.reduce((a, z) => a + z.x.callsMarcadas, 0)}</td><td className="num px-4">{s.dias.reduce((a, z) => a + z.x.realizadas, 0)}</td><td className="num px-4">{s.dias.reduce((a, z) => a + z.x.noShow, 0)}</td><td className="num px-4">{s.dias.reduce((a, z) => a + z.x.fechadas.length, 0)}</td><td className="num px-4">{eurosCentimos(s.dias.reduce((a, z) => a + z.caixa, 0))}</td><td className="num px-4">{euros(s.dias.reduce((a, z) => a + z.x.bruto, 0))}</td></tr>,
          ])}</tbody>
        </table></div>
      </Cartao>

      <h2 className="mb-3 mt-8 text-[17px] font-bold">Ranking do período</h2>
      <Ranking base={crm} intervalo={p.intervalo} equipa={crm.equipa} porCalls />

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Origem dos leads">
          {origens.length === 0 ? <p className="py-6 text-center text-[13px] text-muted">Sem leads novos neste período.</p> : <table className="w-full text-[13px]"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-semibold">Origem</th><th className="font-semibold">Leads</th><th className="font-semibold">Com call</th><th className="font-semibold">Vendas</th><th className="font-semibold">Conversão</th></tr></thead><tbody>{origens.map(([o, x]) => <tr key={o} className="border-t border-line"><td className="py-1.5">{o}</td><td className="num">{x.leads}</td><td className="num">{x.call}</td><td className="num">{x.vendas}</td><td className="num">{percentagem(x.leads ? (x.vendas / x.leads) * 100 : 0, 0)}</td></tr>)}</tbody></table>}
        </Cartao>
        <Cartao titulo="Motivos de perda">
          {motivos.length === 0 ? <p className="py-6 text-center text-[13px] text-muted">Sem leads perdidos neste período.</p> : <table className="w-full text-[13px]"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-semibold">Motivo</th><th className="font-semibold">Leads</th></tr></thead><tbody>{motivos.map(([m, n]) => <tr key={m} className="border-t border-line"><td className="py-1.5">{m}</td><td className="num">{n}</td></tr>)}</tbody></table>}
        </Cartao>
      </div>
    </>
  );
}

function FechoDoDia() {
  const crm = useCrm();
  const { perfil } = useSessao();
  const [qual, setQual] = useState<"hoje" | "ontem">("hoje");
  const [fechos, setFechos] = useState<{ dia: string; pessoa_id: string }[]>([]);
  const dia = qual === "hoje" ? crm.hoje : new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), crm.hoje.getDate() - 1);
  const um: Intervalo = { inicio: new Date(dia.getFullYear(), dia.getMonth(), dia.getDate()), fim: new Date(dia.getFullYear(), dia.getMonth(), dia.getDate()) };

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("fecho_dia").select("dia, pessoa_id").gte("dia", iso(new Date(Date.now() - 3 * 86400000)));
    setFechos(data ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  const fechou = (id: string) => fechos.some((f) => f.dia === iso(dia) && f.pessoa_id === id);
  const closers = crm.closers.filter((c) => crm.calls.some((x) => x.closer_id === c.id && x.estado !== "cancelada" && diaNoIntervalo(iso(new Date(x.inicio)), um)));
  const quem = [...crm.sdrs, ...closers];
  const falta = quem.filter((x) => !fechou(x.id));
  const ha7 = new Date(Date.now() - 7 * 86400000);
  const porMarcar = crm.calls.filter((c) => c.estado === "marcada" && new Date(c.inicio) < new Date() && new Date(c.inicio) > ha7);

  async function confirmar() {
    if (!perfil) return;
    await supabase.from("fecho_dia").upsert({ dia: iso(dia), pessoa_id: perfil.id });
    await carregar();
  }
  const minhasSemResultado = porMarcar.filter((c) => c.closer_id === perfil?.id).length;
  const Linha = ({ id, nome, chips }: { id: string; nome: string; chips: string[] }) => (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <Avatar nome={nome} tamanho={32} />
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-bold">{nome}</span><span className={`flex items-center gap-1 text-[12.5px] ${fechou(id) ? "text-emerald-700" : "text-gold-deep"}`}>{fechou(id) ? <CircleCheck size={13} /> : <Clock size={13} />}{fechou(id) ? "Dia confirmado" : "Ainda não confirmou"}</span></span>
      {chips.map((c) => <Chip key={c}>{c}</Chip>)}
    </li>
  );

  return (
    <>
      <Cabecalho titulo="Fecho do dia" sub="Quem já fechou o dia e as calls por marcar."><Abas itens={[["hoje", "Hoje"], ["ontem", "Ontem"]] as const} valor={qual} onChange={setQual} /></Cabecalho>
      <p className="mt-2 text-[13px] capitalize text-muted">{new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long" }).format(dia)}</p>
      <div className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13.5px] ${falta.length ? "border-gold-line bg-gold-wash" : "border-emerald-200 bg-emerald-50"}`}>
        <span><b>{quem.length - falta.length} de {quem.length} confirmaram o dia.</b>{falta.length > 0 && ` Falta: ${falta.map((x) => x.nome.split(" ")[0]).join(", ")}.`}</span>
        {perfil && quem.some((x) => x.id === perfil.id) && !fechou(perfil.id) && <Botao variante="primario" pequeno onClick={confirmar} disabled={perfil.papel !== "sdr" && minhasSemResultado > 0} title={minhasSemResultado > 0 ? "Regista primeiro o resultado das tuas calls" : undefined}>Confirmar o meu dia</Botao>}
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <section className="rounded-2xl border border-line bg-white"><div className="px-4 pt-3"><h3 className="text-[15px] font-bold">SDRs</h3></div>
            <ul className="divide-y divide-line">{crm.sdrs.length === 0 && <li className="px-4 py-5 text-[13px] text-muted">Sem SDRs na equipa.</li>}{crm.sdrs.map((s) => { const x = resumo(crm, um, { sdr: s.id }); return <Linha key={s.id} id={s.id} nome={s.nome} chips={[`${x.conversas} leads contactados`, `${crm.eventos.filter((e) => e.tipo === "call_marcada" && e.autor_id === s.id && noIntervalo(e.created_at, um)).length} marcadas hoje`]} />; })}</ul>
          </section>
          <section className="rounded-2xl border border-line bg-white"><div className="px-4 pt-3"><h3 className="text-[15px] font-bold">Closers</h3><p className="text-[12.5px] text-muted">Só fecham o dia com todas as calls com resultado</p></div>
            <ul className="divide-y divide-line">{closers.length === 0 && <li className="px-4 py-5 text-[13px] text-muted">Nenhum closer com calls neste dia.</li>}{closers.map((s) => { const x = resumo(crm, um, { closer: s.id }); return <Linha key={s.id} id={s.id} nome={s.nome} chips={[`${x.callsMarcadas} calls`, `${x.realizadas} realizadas`, ...(x.semResultado.length ? [`${x.semResultado.length} sem resultado`] : []), `${x.fechadas.length} vendas`]} />; })}</ul>
          </section>
        </div>
        <Cartao titulo="Calls por marcar" sub="Já acabaram e continuam como marcadas (últimos 7 dias).">
          {porMarcar.length === 0 ? <p className="py-4 text-center text-[13px] text-muted">Tudo em dia.</p> : <ul className="divide-y divide-line">{crm.closers.map((c) => ({ c, n: porMarcar.filter((x) => x.closer_id === c.id).length })).filter((x) => x.n > 0).map(({ c, n }) => <li key={c.id} className="flex items-center justify-between py-2 text-[13.5px]"><span>{c.nome}</span><Chip tom="ambar">{n}</Chip></li>)}</ul>}
        </Cartao>
      </div>
    </>
  );
}
