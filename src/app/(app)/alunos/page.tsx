"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { GraduationCap, Plus, Search, Trash2, X } from "lucide-react";
import { ESTADOS_ALUNO, supabase, type Aluno } from "@/lib/db";
import { dataCompleta, diaHora, euros, haQuanto } from "@/lib/formato";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Avatar, Botao, Cabecalho, Campo, Chip, Gaveta, Modal, Tabela, Td, Th, Vazio, area, campo } from "@/components/ui";

const NOME_ESTADO = Object.fromEntries(ESTADOS_ALUNO);
const PASSOS = ESTADOS_ALUNO.slice(0, 4);
const COMPORTAMENTOS = ["Engajado", "Exigente", "Inseguro", "Disperso"];
const FASES = ["Por iniciar", "Fase 1", "Fase 2", "Fase 3", "Fase 4", "Concluído"];
const TIPOS = ["Onboarding", "Check-in", "Suporte", "Tarefa", "Presença na call", "Resultado", "Nota"];
const EM_CURSO = ["onboarding_pendente", "onboarding_feito", "plano_definido", "acompanhamento"];

export default function Alunos() {
  const crm = useCrm();
  const [chip, setChip] = useState("todos");
  const [curso, setCurso] = useState("");
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("curso");
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [f, setF] = useState({ nome: "", email: "", whatsapp: "", produto: "" });

  const ha7 = new Date(Date.now() - 7 * 86400000).toISOString();
  const chips: [string, string, (a: Aluno) => boolean][] = [
    ["todos", "Todos", () => true], ["novos", "Novos alunos (7 dias)", (a) => a.created_at > ha7],
    ["pendente", "Onboarding pendente", (a) => a.estado === "onboarding_pendente"], ["feito", "Onboarding feito", (a) => a.estado !== "onboarding_pendente"],
    ["contrato", "Sem contrato", (a) => !a.contrato_url],
  ];
  const cursos = useMemo(() => [...new Set(crm.alunos.map((a) => a.produto).filter(Boolean) as string[])], [crm.alunos]);
  const lista = crm.alunos.filter((a) =>
    chips.find((c) => c[0] === chip)![2](a) && (!curso || a.produto === curso) && (!q || a.nome.toLowerCase().includes(q.toLowerCase())) &&
    (estado === "todos" || (estado === "curso" ? EM_CURSO.includes(a.estado) : a.estado === estado)));

  async function criar() {
    if (!f.nome.trim()) return;
    await supabase.from("alunos").insert({ nome: f.nome.trim(), email: f.email || null, whatsapp: f.whatsapp || null, produto: f.produto || null });
    setF({ nome: "", email: "", whatsapp: "", produto: "" }); setNovo(false);
    await crm.recarregar("alunos");
  }
  const alunoAberto = crm.alunos.find((a) => a.id === aberto);

  return (
    <>
      <Cabecalho titulo="Alunos" sub="Novos alunos entram aqui automaticamente quando o pagamento é confirmado">
        <Botao variante="primario" icone={Plus} onClick={() => setNovo(true)}>Adicionar aluno</Botao>
      </Cabecalho>
      <div className="mt-4 flex flex-wrap gap-2">
        {chips.map(([k, nome, fn]) => <button key={k} type="button" onClick={() => setChip(k)} aria-pressed={chip === k} className={`h-8 rounded-full border px-3 text-[13px] font-semibold ${chip === k ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{nome} <span className="num opacity-70">{crm.alunos.filter(fn).length}</span></button>)}
      </div>
      {cursos.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><span className="text-muted">Curso:</span>
          {[["", "Todos os cursos"] as const, ...cursos.map((c) => [c, c] as const)].map(([k, nome]) => <button key={k} type="button" onClick={() => setCurso(k)} aria-pressed={curso === k} className={`h-7 rounded-full border px-3 font-semibold ${curso === k ? "border-gold bg-gold-wash text-gold-deep" : "border-line bg-white"}`}>{nome} <span className="num opacity-70">{crm.alunos.filter((a) => !k || a.produto === k).length}</span></button>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="relative w-full sm:w-[260px]"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={`${campo} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar aluno" aria-label="Procurar aluno" /></label>
        <select aria-label="Estado" className={`${campo} !w-auto`} value={estado} onChange={(e) => setEstado(e.target.value)}><option value="curso">Em curso</option><option value="todos">Todos</option>{ESTADOS_ALUNO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      </div>
      <div className="mt-3">
        {lista.length === 0 ? <Vazio icone={GraduationCap} titulo={crm.alunos.length ? "Nenhum aluno com estes filtros" : "Ainda não há alunos"} texto="Quando um fundador confirma o pagamento de uma venda, o aluno aparece aqui sozinho." /> : (
          <Tabela cabecalho={<><Th>Aluno</Th><Th>Produto</Th><Th direita>Fechamento</Th><Th>Closer</Th><Th>SDR</Th><Th>Estado</Th><Th>Grupo e contrato</Th><Th>Fase</Th><Th>Responsável</Th><Th>Última atividade</Th></>}>
            {lista.map((a) => (
              <tr key={a.id} onClick={() => setAberto(a.id)} className="cursor-pointer hover:bg-paper">
                <Td><span className="flex items-center gap-2 font-semibold"><Avatar nome={a.nome} tamanho={26} />{a.nome}</span></Td>
                <Td>{a.produto ? <Chip tom="ambar">{a.produto}</Chip> : "–"}</Td><Td direita className="font-bold">{a.valor ? euros(a.valor) : "–"}</Td>
                <Td>{a.closer_id ? crm.nomeDe(a.closer_id) : "–"}</Td><Td>{a.sdr_id ? crm.nomeDe(a.sdr_id) : "–"}</Td>
                <Td><Chip tom={a.estado === "onboarding_pendente" ? "ambar" : a.estado === "cancelado" || a.estado === "inativo" ? "cinza" : "azul"}>{NOME_ESTADO[a.estado]}</Chip></Td>
                <Td><span className="flex flex-wrap gap-1"><Chip tom={a.link_grupo ? "verde" : "cinza"}>{a.link_grupo ? "Grupo" : "Sem grupo"}</Chip><Chip tom={a.contrato_url ? "verde" : "cinza"}>{a.contrato_url ? "Contrato" : "Sem contrato"}</Chip></span></Td>
                <Td className="text-muted">{a.fase ?? "–"}</Td><Td className="text-muted">{a.responsavel_id ? crm.nomeDe(a.responsavel_id) : "Sem responsável"}</Td><Td className="text-muted">{haQuanto(a.ultima_atividade)}</Td>
              </tr>
            ))}
          </Tabela>
        )}
      </div>
      <Modal aberto={novo} onFechar={() => setNovo(false)} titulo="Adicionar aluno" sub="Para alunos que não vieram de uma venda registada no CRM." rodape={<><Botao variante="fantasma" onClick={() => setNovo(false)}>Cancelar</Botao><Botao variante="primario" onClick={criar}>Adicionar</Botao></>}>
        <Campo rotulo="Nome"><input className={campo} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="E-mail"><input type="email" className={campo} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
          <Campo rotulo="WhatsApp"><input className={campo} value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Campo>
        </div>
        <Campo rotulo="Produto"><select className={campo} value={f.produto} onChange={(e) => setF({ ...f, produto: e.target.value })}><option value="">Sem produto</option>{crm.produtos.map((p) => <option key={p.id}>{p.nome}</option>)}</select></Campo>
      </Modal>
      {alunoAberto && <AlunoGaveta key={alunoAberto.id} a={alunoAberto} onFechar={() => setAberto(null)} />}
    </>
  );
}

const Caixa = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => <div className="space-y-3 rounded-xl border border-line bg-white p-4"><p className="text-[14px] font-bold">{titulo}</p>{children}</div>;

type Registo = { id: string; tipo: string; texto: string | null; autor_id: string | null; created_at: string };

function AlunoGaveta({ a, onFechar }: { a: Aluno; onFechar: () => void }) {
  const crm = useCrm();
  const { perfil } = useSessao();
  const [registos, setRegistos] = useState<Registo[]>([]);
  const [tipo, setTipo] = useState(TIPOS[1]);
  const [texto, setTexto] = useState("");
  const [apagar, setApagar] = useState(false);
  const venda = crm.vendas.find((v) => v.id === a.venda_id);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("aluno_registos").select("*").eq("aluno_id", a.id).order("created_at", { ascending: false });
    setRegistos((data ?? []) as Registo[]);
  }, [a.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  async function mudar(p: Partial<Aluno>) {
    await supabase.from("alunos").update({ ...p, ultima_atividade: new Date().toISOString() }).eq("id", a.id);
    await crm.recarregar("alunos");
  }
  async function registar() {
    if (!texto.trim()) return;
    await supabase.from("aluno_registos").insert({ aluno_id: a.id, tipo, texto: texto.trim(), autor_id: perfil?.id });
    setTexto("");
    await mudar({});
    await carregar();
  }
  const passo = PASSOS.findIndex((p) => p[0] === a.estado);
  const proximo = passo >= 0 && passo < PASSOS.length - 1 ? PASSOS[passo + 1] : null;
  const texto_ = (rotulo: string, k: "link_grupo" | "contrato_url" | "gravacao_url" | "notas", dica?: string, tipoInput = "text") => (
    <Campo key={k} rotulo={rotulo} dica={dica}>{k === "notas" ? <textarea className={area} defaultValue={a[k] ?? ""} onBlur={(e) => e.target.value !== (a[k] ?? "") && mudar({ [k]: e.target.value || null })} /> : <input type={tipoInput} className={campo} defaultValue={a[k] ?? ""} placeholder="https://…" onBlur={(e) => e.target.value !== (a[k] ?? "") && mudar({ [k]: e.target.value || null })} />}</Campo>
  );

  return (
    <Gaveta aberto onFechar={onFechar} titulo={a.nome}>
      <div className="border-b border-line bg-white px-5 py-4">
        <div className="flex items-center justify-between">
          <Chip tom="ambar">{NOME_ESTADO[a.estado]}</Chip>
          <span className="flex items-center gap-1">
            {apagar ? <><Botao pequeno variante="perigo" onClick={async () => { await supabase.from("alunos").delete().eq("id", a.id); await crm.recarregar("alunos"); onFechar(); }}>Apagar mesmo</Botao><Botao pequeno variante="fantasma" onClick={() => setApagar(false)}>Não</Botao></> : <Botao pequeno variante="fantasma" icone={Trash2} onClick={() => setApagar(true)}>Apagar</Botao>}
            <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><X size={16} /></button>
          </span>
        </div>
        <h2 className="mt-2 text-[22px] font-extrabold">{a.nome}</h2>
        <p className="text-[13px] text-muted">Aluno desde {dataCompleta(a.created_at)}</p>
        <div className="mt-3 grid grid-cols-4 gap-1">{PASSOS.map(([k, nome], i) => <button key={k} type="button" onClick={() => mudar({ estado: k })} className={`h-7 truncate rounded-md px-1 text-[11.5px] font-semibold ${i <= passo ? "bg-ink text-gold" : "bg-black/[0.05] text-muted"}`}>{nome}</button>)}</div>
        {proximo && <Botao variante="ouro" pequeno className="mt-3" onClick={() => mudar({ estado: proximo[0] })}>Marcar: {proximo[1]}</Botao>}
      </div>
      <div className="space-y-4 p-5">
        {venda && <Caixa titulo="Venda"><p className="num text-[20px] font-extrabold">{euros(venda.valor)} {venda.produto && <Chip tom="ambar" className="ml-1 align-middle">{venda.produto}</Chip>}</p><p className="text-[13px] text-muted">Fechada a {dataCompleta(venda.data_venda)} · {venda.forma_pagamento ?? "–"} · Closer {crm.nomeDe(venda.closer_id)}{venda.sdr_id ? ` · SDR ${crm.nomeDe(venda.sdr_id)}` : ""}</p></Caixa>}
        <Caixa titulo="Grupo e contrato">{texto_("Link do grupo individual", "link_grupo")}{texto_("Contrato assinado (link do PDF)", "contrato_url", a.contrato_url ? undefined : "Falta o contrato.")}</Caixa>
        <Caixa titulo="Onboarding">
          {texto_("Gravação do onboarding", "gravacao_url", a.gravacao_url ? undefined : "Falta a gravação. Cole o link (Drive, Zoom, Loom).")}
          <div><p className="mb-1.5 text-[13px] font-semibold">Como o aluno se comportou na call</p><div className="flex flex-wrap gap-2">{COMPORTAMENTOS.map((c) => { const on = a.comportamento.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => mudar({ comportamento: on ? a.comportamento.filter((x) => x !== c) : [...a.comportamento, c] })} className={`h-8 rounded-full border px-3 text-[13px] font-semibold ${on ? "border-gold bg-gold-wash text-gold-deep" : "border-line"}`}>{c}</button>; })}</div></div>
          {texto_("Notas sobre o aluno (opcional)", "notas")}
        </Caixa>
        <Caixa titulo="Acompanhamento">
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Responsável (CS)"><select className={campo} value={a.responsavel_id ?? ""} onChange={(e) => mudar({ responsavel_id: e.target.value || null })}><option value="">Sem responsável</option>{crm.ativos.filter((p) => p.papel === "cs" || p.papel === "fundador" || p.papel === "gestor").map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
            <Campo rotulo="Produto"><select className={campo} value={a.produto ?? ""} onChange={(e) => mudar({ produto: e.target.value || null })}><option value="">Sem produto</option>{[...new Set([a.produto, ...crm.produtos.map((p) => p.nome)])].filter(Boolean).map((p) => <option key={p}>{p}</option>)}</select></Campo>
            <Campo rotulo="Fase do plano"><select className={campo} value={a.fase ?? FASES[0]} onChange={(e) => mudar({ fase: e.target.value })}>{FASES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            <Campo rotulo="Estado"><select className={campo} value={a.estado} onChange={(e) => mudar({ estado: e.target.value })}>{ESTADOS_ALUNO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
            <Campo rotulo="Próximo acompanhamento"><input type="datetime-local" className={campo} defaultValue={a.proximo_acompanhamento?.slice(0, 16) ?? ""} onBlur={(e) => mudar({ proximo_acompanhamento: e.target.value ? new Date(e.target.value).toISOString() : null })} /></Campo>
            <Campo rotulo="Primeira venda do aluno"><input type="date" className={campo} defaultValue={a.primeira_venda ?? ""} onBlur={(e) => mudar({ primeira_venda: e.target.value || null })} /></Campo>
            <Campo rotulo="Satisfação (1 a 5)"><select className={campo} value={a.satisfacao ?? ""} onChange={(e) => mudar({ satisfacao: e.target.value ? Number(e.target.value) : null })}><option value="">Sem avaliação</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></Campo>
          </div>
        </Caixa>
        <Caixa titulo="Registar acompanhamento">
          <select aria-label="Tipo de registo" className={campo} value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select>
          <textarea aria-label="Registo" className={area} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="O que foi feito, dificuldades, próximos passos" />
          <Botao onClick={registar} disabled={!texto.trim()}>Guardar</Botao>
        </Caixa>
        <div><p className="mb-2 text-[13px] font-bold">Histórico</p>{registos.length === 0 ? <p className="text-[13px] text-muted">Sem registos ainda.</p> : <ul className="space-y-2.5">{registos.map((r) => <li key={r.id} className="border-l-2 border-gold-line pl-3 text-[13.5px]"><b>{r.tipo}</b><span className="block">{r.texto}</span><span className="text-[12px] text-muted">{diaHora(r.created_at)}{r.autor_id ? `, ${crm.nomeDe(r.autor_id)}` : ""}</span></li>)}</ul>}</div>
      </div>
    </Gaveta>
  );
}
