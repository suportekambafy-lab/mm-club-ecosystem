import { bucketByDay } from "@/lib/commercial/dashboard-rules";
import { dayWindow, monthlyWindow, previousMonthWindow } from "@/lib/commercial/goal-rules";

type Entry = { at: string; cents: number };
type Sale = { at: string; kind: string; product: string | null; grossCents: number };

const DAY = 86_400_000;
const CHART_DAYS = 14;

/** Datas que o resumo precisa: o mês anterior inteiro até ao fim do mês atual (Lisboa). */
export function summaryRange(now: Date) {
  return { fromIso: previousMonthWindow(now).startIso, toIso: monthlyWindow(now).endIso };
}

/**
 * Totais para o widget do iPhone, com as mesmas contas da Visão geral do /webinar (todas as vendas):
 * bruto = valor total de cada venda no dia da venda; líquido = dinheiro no dia em que entrou.
 * Só totais e nomes de produtos: nunca nomes, emails ou telefones de clientes.
 */
export function revenueSummary(
  all: { gross: Entry[]; net: Entry[]; rows: Sale[] },
  goalCents: number,
  now: Date,
) {
  const sales = all.rows.filter((r) => r.kind !== "charge");
  const totals = (startIso: string, endIso: string) => {
    const a = Date.parse(startIso),
      b = Date.parse(endIso);
    const inside = (e: { at: string }) => Date.parse(e.at) >= a && Date.parse(e.at) < b;
    const sum = (list: Entry[]) => list.filter(inside).reduce((t, e) => t + e.cents, 0) / 100;
    return { bruto: sum(all.gross), liquido: sum(all.net), vendas: sales.filter(inside).length };
  };
  const today = dayWindow(now),
    month = monthlyWindow(now),
    last = previousMonthWindow(now);
  const yesterday = dayWindow(new Date(Date.parse(today.startIso) - DAY / 2));
  const chartFrom = dayWindow(
    new Date(Date.parse(today.startIso) + DAY / 2 - (CHART_DAYS - 1) * DAY),
  ).startIso;
  return {
    atualizado: now.toISOString(),
    moeda: "EUR",
    hoje: totals(today.startIso, today.endIso),
    ontem: totals(yesterday.startIso, yesterday.endIso),
    mes: { chave: month.monthKey, ...totals(month.startIso, month.endIso), meta: goalCents / 100 },
    mes_anterior: { chave: last.monthKey, ...totals(last.startIso, last.endIso) },
    dias: bucketByDay(all.gross, chartFrom, today.endIso).map((d) => ({
      dia: d.day,
      bruto: d.cents / 100,
    })),
    ultimas_vendas: [...sales]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, 5)
      .map((s) => ({ quando: s.at, produto: s.product ?? "Venda", valor: s.grossCents / 100 })),
  };
}
