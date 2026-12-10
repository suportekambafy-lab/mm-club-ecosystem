"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { numeros, supabase, todos, type Aluno, type Call, type Evento, type Lead, type Papel, type Perfil, type Plano, type Produto, type Receb, type Venda } from "@/lib/db";
import { iso } from "@/lib/formato";
import { useSessao } from "./Sessao";

type Dados = {
  equipa: Perfil[]; produtos: Produto[]; leads: Lead[]; eventos: Evento[]; calls: Call[]; vendas: Venda[];
  recebimentos: Receb[]; planos: Plano[]; alunos: Aluno[]; origens: string[]; motivos: string[]; niveis: number[];
};
const VAZIO: Dados = {
  equipa: [], produtos: [], leads: [], eventos: [], calls: [], vendas: [], recebimentos: [], planos: [], alunos: [],
  origens: [], motivos: [], niveis: [],
};
type Tabela = "equipa" | "produtos" | "leads" | "eventos" | "calls" | "vendas" | "recebimentos" | "planos" | "alunos" | "config" | "niveis";

type Estado = Dados & {
  aCarregar: boolean; erro: string | null; hoje: Date;
  recarregar: (...t: Tabela[]) => Promise<void>;
  pessoa: (id: string | null | undefined) => Perfil | undefined;
  nomeDe: (id: string | null | undefined) => string;
  ativos: Perfil[]; closers: Perfil[]; sdrs: Perfil[];
  /** Papel com que o ecrã é visto (os fundadores podem ver como outro papel). */
  verComo: Papel; setVerComo: (p: Papel) => void;
  registar: (leadId: string, tipo: string, texto?: string | null) => Promise<void>;
  avisar: (tipo: string, titulo: string, texto?: string, para?: string | null) => Promise<void>;
};
const Ctx = createContext<Estado | null>(null);
export const useCrm = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCrm fora do CrmProvider");
  return v;
};

const LEITORES: Record<Tabela, () => Promise<Partial<Dados>>> = {
  equipa: async () => ({ equipa: numeros("profiles", await todos<Perfil>("profiles", "nome", true)) }),
  produtos: async () => ({ produtos: numeros("produtos", await todos<Produto>("produtos", "ordem", true)) }),
  leads: async () => ({ leads: await todos<Lead>("leads") }),
  eventos: async () => ({ eventos: await todos<Evento>("lead_eventos") }),
  calls: async () => ({ calls: await todos<Call>("calls", "inicio") }),
  vendas: async () => ({ vendas: numeros("vendas", await todos<Venda>("vendas", "data_venda")) }),
  recebimentos: async () => ({ recebimentos: numeros("recebimentos", await todos<Receb>("recebimentos", "data")) }),
  planos: async () => ({ planos: numeros("planos", await todos<Plano>("planos")) }),
  alunos: async () => ({ alunos: numeros("alunos", await todos<Aluno>("alunos")) }),
  config: async () => {
    const { data } = await supabase.from("config").select("chave, valor");
    const m = new Map((data ?? []).map((c) => [c.chave as string, c.valor as string[]]));
    return { origens: m.get("origens") ?? [], motivos: m.get("motivos_perda") ?? [] };
  },
  niveis: async () => {
    const h = new Date();
    const { data } = await supabase.from("metas_mensais").select("niveis").eq("mes", iso(new Date(h.getFullYear(), h.getMonth(), 1))).maybeSingle();
    return { niveis: ((data?.niveis as number[] | undefined) ?? []).map(Number) };
  },
};

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const { perfil } = useSessao();
  const [hoje] = useState(() => new Date());
  const [dados, setDados] = useState<Dados>(VAZIO);
  const [aCarregar, setACarregar] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [verComo, setVerComo] = useState<Papel>(perfil?.papel ?? "sdr");

  const recarregar = useCallback(async (...t: Tabela[]) => {
    const quais = t.length ? t : (Object.keys(LEITORES) as Tabela[]);
    try {
      const partes = await Promise.all(quais.map((q) => LEITORES[q]()));
      setDados((d) => Object.assign({}, d, ...partes));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar os dados");
    }
    setACarregar(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    recarregar();
  }, [recarregar]);

  const valor = useMemo<Estado>(() => {
    const porId = new Map(dados.equipa.map((p) => [p.id, p]));
    const ativos = dados.equipa.filter((p) => p.ativo);
    return {
      ...dados, aCarregar, erro, hoje, recarregar, verComo, setVerComo, ativos,
      pessoa: (id) => (id ? porId.get(id) : undefined),
      nomeDe: (id) => (id ? (porId.get(id)?.nome ?? "—") : "—"),
      closers: ativos.filter((p) => p.vende || p.papel === "closer"),
      sdrs: ativos.filter((p) => p.papel === "sdr"),
      registar: async (leadId, tipo, texto) => {
        await supabase.from("lead_eventos").insert({ lead_id: leadId, tipo, texto: texto ?? null, autor_id: perfil?.id });
      },
      avisar: async (tipo, titulo, texto, para) => {
        await supabase.from("notificacoes").insert({ tipo, titulo, texto: texto ?? null, para: para ?? null });
      },
    };
  }, [dados, aCarregar, erro, hoje, recarregar, verComo, perfil?.id]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
