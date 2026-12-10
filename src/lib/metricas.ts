import type { Call, Evento, Lead, Plano, Produto, Receb, Venda } from "./db";
import { iso } from "./formato";
import { diaSeguinte, type Intervalo } from "./periodo";

export type Base = {
  leads: Lead[]; eventos: Evento[]; calls: Call[]; vendas: Venda[]; recebimentos: Receb[]; planos: Plano[]; produtos: Produto[];
};

export const noIntervalo = (quando: string, i: Intervalo) => {
  const d = new Date(quando);
  return d >= i.inicio && d < diaSeguinte(i.fim);
};
export const diaNoIntervalo = (dia: string, i: Intervalo) => dia >= iso(i.inicio) && dia <= iso(i.fim);

export type Recebido = { confirmado: number; porConfirmar: number };
export function recebidoPorVenda(recs: Receb[]): Map<string, Recebido> {
  const m = new Map<string, Recebido>();
  for (const r of recs) {
    if (!r.venda_id) continue;
    const a = m.get(r.venda_id) ?? { confirmado: 0, porConfirmar: 0 };
    if (r.confirmado) a.confirmado += r.valor;
    else a.porConfirmar += r.valor;
    m.set(r.venda_id, a);
  }
  return m;
}

export type EstadoVenda = { nome: string; tom: "verde" | "azul" | "ambar" | "cinza" | "vermelho" };
export function estadoVenda(v: Venda, rec?: Recebido): EstadoVenda {
  if (v.estado === "cancelada") return { nome: "Cancelado", tom: "vermelho" };
  if (v.estado === "reembolsada") return { nome: "Reembolsado", tom: "vermelho" };
  if (v.e_sinal) return { nome: "Sinal recebido", tom: "ambar" };
  const pago = rec?.confirmado ?? 0;
  if (pago >= v.valor && v.valor > 0) return { nome: "Pago", tom: "verde" };
  if (pago > 0) return { nome: "Parcialmente pago", tom: "azul" };
  return { nome: "Aguardando pagamento", tom: "cinza" };
}

export type Filtro = { closer?: string; sdr?: string };

/** Todos os números de um período, calculados do Kanban, da agenda e das vendas. */
export function resumo(b: Base, i: Intervalo, f: Filtro = {}) {
  const agora = new Date();
  const foraDoTicket = new Set(b.produtos.filter((p) => !p.conta_ticket).map((p) => p.nome));
  const daPessoa = <T extends { closer_id: string | null; sdr_id: string | null }>(x: T) =>
    (!f.closer || x.closer_id === f.closer) && (!f.sdr || x.sdr_id === f.sdr);

  const leadsPorId = new Map(b.leads.map((l) => [l.id, l]));
  const leadsNovos = b.leads.filter((l) => noIntervalo(l.created_at, i) && (!f.sdr || l.sdr_id === f.sdr));
  const ev = b.eventos.filter((e) => noIntervalo(e.created_at, i) && (!f.sdr || e.autor_id === f.sdr));
  const distintos = (tipo: string) => new Set(ev.filter((e) => e.tipo === tipo).map((e) => e.lead_id));
  const conversas = distintos("abordagem");
  const respostas = distintos("respondeu");
  const ligacoes = ev.filter((e) => e.tipo === "ligacao").length;
  const atendidas = ev.filter((e) => e.tipo === "atendeu").length;
  let qualificados = 0;
  for (const id of conversas) {
    const c = leadsPorId.get(id)?.classificacao;
    if (c === "A" || c === "B") qualificados += 1;
  }

  const calls = b.calls.filter((c) => noIntervalo(c.inicio, i) && c.estado !== "cancelada" && daPessoa(c));
  const realizadas = calls.filter((c) => c.estado === "realizada");
  const noShow = calls.filter((c) => c.estado === "no_show");
  const semResultado = calls.filter((c) => c.estado === "marcada" && new Date(c.inicio) < agora);
  const porAcontecer = calls.filter((c) => c.estado === "marcada" && new Date(c.inicio) >= agora);
  const remarcadas = calls.reduce((s, c) => s + c.remarcacoes, 0);

  const doPeriodo = b.vendas.filter((v) => diaNoIntervalo(v.data_venda, i) && daPessoa(v));
  const fechadas = doPeriodo.filter((v) => !v.e_sinal && v.estado === "ativa");
  const sinais = doPeriodo.filter((v) => v.e_sinal && v.estado === "ativa");
  const rec = recebidoPorVenda(b.recebimentos);
  const bruto = fechadas.reduce((s, v) => s + v.valor, 0);
  const cash = fechadas.reduce((s, v) => s + (rec.get(v.id)?.confirmado ?? 0), 0);
  const paraTicket = fechadas.filter((v) => !foraDoTicket.has(v.produto ?? ""));
  const ticket = paraTicket.length ? paraTicket.reduce((s, v) => s + v.valor, 0) / paraTicket.length : 0;
  const sinalRecebido = sinais.reduce((s, v) => s + (rec.get(v.id)?.confirmado ?? 0) + (rec.get(v.id)?.porConfirmar ?? 0), 0);
  const pct = (a: number, t: number) => (t > 0 ? (a / t) * 100 : 0);

  return {
    leadsNovos: leadsNovos.length, semSdr: b.leads.filter((l) => !l.sdr_id && l.etapa === "novo").length,
    conversas: conversas.size, respostas: respostas.size, ligacoes, atendidas, qualificados,
    callsMarcadas: calls.length, realizadas: realizadas.length, noShow: noShow.length,
    semResultado, porAcontecer: porAcontecer.length, remarcadas,
    vendasDoPeriodo: doPeriodo, fechadas, sinais, sinalRecebido, bruto, cash, ticket,
    porReceber: Math.max(bruto - cash, 0), canceladas: doPeriodo.filter((v) => v.estado !== "ativa").length,
    taxaResposta: pct(respostas.size, conversas.size), taxaMarcacao: pct(calls.length, conversas.size),
    taxaCall: pct(calls.length, respostas.size), callsPorLigacao: pct(calls.length, ligacoes),
    comparecimento: pct(realizadas.length, realizadas.length + noShow.length),
    taxaNoShow: pct(noShow.length, realizadas.length + noShow.length),
    conversao: pct(fechadas.length, realizadas.length), pctCash: pct(cash, bruto),
  };
}
export type Resumo = ReturnType<typeof resumo>;

/** Próximo vencimento de um plano de parcelas e se já passou. */
export function situacaoPlano(p: Plano, hoje = new Date()) {
  const entrada = new Date(`${p.data_entrada}T00:00:00`);
  const dia = p.dia_pagamento ?? entrada.getDate();
  const alvo = new Date(entrada.getFullYear(), entrada.getMonth() + p.pagas, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  const proxima = new Date(alvo.getFullYear(), alvo.getMonth(), Math.min(dia, ultimo));
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const dias = Math.round((proxima.getTime() - h.getTime()) / 86400000);
  const quitado = p.pagas >= p.n_parcelas;
  return { proxima, dias, atrasado: !quitado && dias < 0, quitado, emAberto: Math.max(p.n_parcelas - p.pagas, 0) * p.valor_parcela };
}
