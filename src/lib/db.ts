import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_KEY!,
);

export type Papel = "fundador" | "gestor" | "sdr" | "closer" | "cs";
export const NOME_PAPEL: Record<Papel, string> = {
  fundador: "Fundador",
  gestor: "Gestor comercial",
  sdr: "SDR",
  closer: "Closer",
  cs: "Customer Success",
};

export type Perfil = {
  id: string; nome: string; email: string | null; papel: Papel; cargo: string | null; vende: boolean;
  comissao: number | null; fixo: number | null; telefone: string | null; ordem_agenda: number | null;
  notif: Record<string, boolean>; notif_lidas_ate: string; ativo: boolean;
};

export const ETAPAS = [
  { chave: "novo", nome: "Novo lead" },
  { chave: "contacto", nome: "Em contacto" },
  { chave: "call_marcada", nome: "Call marcada" },
  { chave: "call_realizada", nome: "Call realizada" },
  { chave: "venda", nome: "Venda concluída" },
  { chave: "no_show", nome: "No-show" },
  { chave: "sinal", nome: "Sinal" },
  { chave: "follow_up", nome: "Follow-up" },
  { chave: "perdido", nome: "Perdido" },
] as const;
export type Etapa = (typeof ETAPAS)[number]["chave"];
export const NOME_ETAPA = Object.fromEntries(ETAPAS.map((e) => [e.chave, e.nome])) as Record<Etapa, string>;

export type Lead = {
  id: string; nome: string; whatsapp: string | null; email: string | null; instagram: string | null;
  profissao: string | null; pais: string | null; cidade: string | null; origem: string | null;
  classificacao: "A" | "B" | "C" | null; temperatura: "frio" | "morno" | "quente" | null;
  etiquetas: string[]; notas: string | null; etapa: Etapa; etapa_desde: string;
  sdr_id: string | null; closer_id: string | null; motivo_perda: string | null; detalhe_perda: string | null;
  follow_up_em: string | null; follow_up_acao: string | null; follow_up_resp: string | null;
  created_at: string; updated_at: string;
};
export type Evento = { id: string; lead_id: string; tipo: string; texto: string | null; autor_id: string | null; created_at: string };
export type Briefing = { idade?: string; investir?: string; instagram?: string; perfil?: string; resumo?: string; notas?: string };
export type Call = {
  id: string; lead_id: string; closer_id: string | null; sdr_id: string | null; inicio: string; duracao_min: number;
  estado: "marcada" | "realizada" | "no_show" | "cancelada"; resumo: string | null; briefing: Briefing;
  remarcacoes: number; created_at: string;
};
export type Venda = {
  id: string; lead_id: string | null; cliente_nome: string; email: string | null; whatsapp: string | null;
  produto: string | null; valor: number; data_venda: string; forma_pagamento: string | null; parcelas: number;
  closer_id: string | null; sdr_id: string | null; e_sinal: boolean; fecho_previsto: string | null; sinal_em: string | null;
  estado: "ativa" | "cancelada" | "reembolsada"; teve_call: boolean; observacoes: string | null; created_at: string;
};
export type Receb = {
  id: string; venda_id: string | null; plano_id: string | null; valor: number; data: string;
  tipo: "venda" | "sinal" | "parcela"; confirmado: boolean; created_at: string;
};
export type Plano = {
  id: string; venda_id: string | null; aluno_nome: string; email: string | null; whatsapp: string | null;
  valor_total: number; n_parcelas: number; valor_parcela: number; data_entrada: string; dia_pagamento: number | null;
  pagas: number; metodo: string | null; observacoes: string | null; estado: "ativo" | "quitado" | "cancelado"; created_at: string;
};
export type Aluno = {
  id: string; venda_id: string | null; nome: string; email: string | null; whatsapp: string | null; produto: string | null;
  valor: number | null; closer_id: string | null; sdr_id: string | null; estado: string; link_grupo: string | null;
  contrato_url: string | null; gravacao_url: string | null; comportamento: string[]; notas: string | null;
  responsavel_id: string | null; caminho: string | null; fase: string | null; proximo_acompanhamento: string | null;
  primeira_venda: string | null; satisfacao: number | null; created_at: string; ultima_atividade: string;
};
export type Produto = { id: string; nome: string; preco: number | null; ativo: boolean; conta_ticket: boolean; ordem: number };

export const FORMAS = ["Cartão à vista", "MB WAY", "Transferência", "Klarna", "Scalapay", "Pagamento Recorrente", "Revolut", "Outro"];
export const ESTADOS_ALUNO: [string, string][] = [
  ["onboarding_pendente", "Onboarding pendente"], ["onboarding_feito", "Onboarding feito"], ["plano_definido", "Plano definido"],
  ["acompanhamento", "Em acompanhamento"], ["inativo", "Inativo"], ["concluido", "Concluído"], ["cancelado", "Cancelado"],
];

/** Lê uma tabela inteira, página a página (o limite por pedido é 1000 linhas). */
export async function todos<T>(tabela: string, ordem = "created_at", asc = false): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from(tabela).select("*").order(ordem, { ascending: asc }).range(de, de + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    linhas.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return linhas;
}

const NUMERICOS: Record<string, string[]> = {
  vendas: ["valor"], recebimentos: ["valor"], planos: ["valor_total", "valor_parcela"], alunos: ["valor"],
  produtos: ["preco"], profiles: ["comissao", "fixo"],
};
/** O Postgres devolve numeric como texto: converte para número. */
export function numeros<T>(tabela: string, linhas: T[]): T[] {
  const campos = NUMERICOS[tabela];
  if (!campos) return linhas;
  for (const l of linhas as Record<string, unknown>[]) for (const c of campos) if (l[c] !== null && l[c] !== undefined) l[c] = Number(l[c]);
  return linhas;
}
