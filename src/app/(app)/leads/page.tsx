"use client";

import { useEffect, useMemo, useState } from "react";
import { AlarmClock, ChevronDown, Clock, Plus, Search, Users } from "lucide-react";
import { ETAPAS, supabase, type Etapa, type Lead } from "@/lib/db";
import { diaHora, euros, haQuanto } from "@/lib/formato";
import { resumo } from "@/lib/metricas";
import { intervaloDe } from "@/lib/periodo";
import { useCrm } from "@/components/Crm";
import { useSessao } from "@/components/Sessao";
import { Abas, Avatar, Botao, Cabecalho, Chip, campo } from "@/components/ui";
import { LeadGaveta, type AcaoLead } from "@/components/LeadGaveta";
import { LeadFormModal } from "@/components/LeadModais";

const TEMP = { frio: ["Frio", "azul"], morno: ["Morno", "ambar"], quente: ["Quente", "vermelho"] } as const;
const PEDE_FORM: Partial<Record<Etapa, AcaoLead>> = { call_marcada: "marcar", venda: "venda", sinal: "sinal", follow_up: "follow", perdido: "perdido" };

export default function Leads() {
  const crm = useCrm();
  const { perfil } = useSessao();
  const [janela, setJanela] = useState<"hoje" | "esta-semana" | "este-mes">("hoje");
  const [porPessoa, setPorPessoa] = useState(false);
  const [procura, setProcura] = useState("");
  const [quem, setQuem] = useState("");
  const [origem, setOrigem] = useState("");
  const [parados, setParados] = useState(false);
  const [aberto, setAberto] = useState<{ id: string; acao?: AcaoLead } | null>(null);
  const [novoEm, setNovoEm] = useState<Etapa | null>(null);
  const [arrastado, setArrastado] = useState<string | null>(null);
  const [sobre, setSobre] = useState<Etapa | null>(null);
  const [mais, setMais] = useState<Partial<Record<Etapa, number>>>({});

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("lead");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (id) setAberto({ id });
  }, []);
  function abrir(v: { id: string; acao?: AcaoLead } | null) {
    setAberto(v);
    window.history.replaceState(null, "", v ? `/comercial/leads?lead=${v.id}` : "/comercial/leads");
  }

  const r = useMemo(() => resumo(crm, intervaloDe(janela, crm.hoje)), [crm, janela]);
  const proximaCall = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of crm.calls) if (c.estado === "marcada" && (!m.has(c.lead_id) || c.inicio > m.get(c.lead_id)!)) m.set(c.lead_id, c.inicio);
    return m;
  }, [crm.calls]);

  const inicioDoMes = new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), 1).toISOString();
  const ha30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const abertas: Etapa[] = ["novo", "contacto", "call_marcada", "call_realizada", "no_show", "sinal", "follow_up"];
  const paradosN = crm.leads.filter((l) => abertas.includes(l.etapa) && l.etapa_desde < ha30).length;

  const visiveis = useMemo(() => {
    const q = procura.trim().toLowerCase();
    return crm.leads.filter((l) => {
      if ((l.etapa === "venda" || l.etapa === "perdido") && l.etapa_desde < inicioDoMes) return false;
      if (crm.verComo === "sdr" && l.sdr_id && l.sdr_id !== perfil?.id) return false;
      if (crm.verComo === "closer" && l.closer_id !== perfil?.id) return false;
      if (q && !`${l.nome} ${l.whatsapp ?? ""} ${l.email ?? ""}`.toLowerCase().includes(q)) return false;
      if (quem === "meus" && l.sdr_id !== perfil?.id && l.closer_id !== perfil?.id) return false;
      if (quem === "sem" && l.sdr_id) return false;
      if (quem && quem !== "meus" && quem !== "sem" && l.sdr_id !== quem && l.closer_id !== quem) return false;
      if (origem && l.origem !== origem) return false;
      if (parados && !(abertas.includes(l.etapa) && l.etapa_desde < ha30)) return false;
      return true;
    });
  }, [crm.leads, crm.verComo, procura, quem, origem, parados, perfil?.id, inicioDoMes]); // eslint-disable-line react-hooks/exhaustive-deps

  const origens = useMemo(() => [...new Set([...crm.origens, ...crm.leads.map((l) => l.origem).filter(Boolean) as string[]])], [crm.origens, crm.leads]);
  const emAberto = crm.leads.filter((l) => abertas.includes(l.etapa)).length;

  async function largar(etapa: Etapa) {
    const id = arrastado;
    setArrastado(null);
    setSobre(null);
    const lead = crm.leads.find((l) => l.id === id);
    if (!lead || lead.etapa === etapa) return;
    const pede = PEDE_FORM[etapa];
    if (pede) return abrir({ id: lead.id, acao: pede });
    await supabase.from("leads").update({ etapa, etapa_desde: new Date().toISOString() }).eq("id", lead.id);
    await crm.registar(lead.id, "etapa", `Passou para ${ETAPAS.find((e) => e.chave === etapa)?.nome}`);
    await crm.recarregar("leads", "eventos");
  }

  const leadAberto = aberto ? crm.leads.find((l) => l.id === aberto.id) : null;
  const numeros: [string, React.ReactNode, string?][] = [
    ["Leads que entraram", r.leadsNovos],
    ["Contactados", r.conversas, `${r.respostas} responderam`],
    ["Ligações", r.ligacoes, `${r.atendidas} atendidas`],
    ["Calls marcadas", r.callsMarcadas],
    ["Calls realizadas", r.realizadas, `${r.noShow} no-show`],
    ["Follow-ups em aberto", crm.leads.filter((l) => l.etapa === "follow_up").length, "agora no Kanban"],
    ["Vendas", r.fechadas.length, euros(r.bruto)],
  ];

  return (
    <>
      <Cabecalho titulo="Leads" sub={`${emAberto} em aberto. Vendas e perdidos deste mês. Use o filtro de parados para rever quem está sem ação.`}>
        <Botao variante="primario" icone={Plus} onClick={() => setNovoEm("novo")}>Novo lead</Botao>
      </Cabecalho>

      <section className="mt-5 rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3">
          <p className="text-[14px] font-bold">Números da equipa <span className="ml-1 text-[12.5px] font-normal text-muted">Contam pelo Kanban, Agenda, Vendas e Fecho do dia.</span></p>
          <Abas itens={[["hoje", "Hoje"], ["esta-semana", "Semana"], ["este-mes", "Mês"]] as const} valor={janela} onChange={setJanela} />
        </div>
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 xl:grid-cols-7">
          {numeros.map(([nome, valor, nota]) => (
            <div key={nome} className="rounded-xl bg-paper px-3 py-2.5">
              <p className="text-[12px] text-muted">{nome}</p>
              <p className="num text-[20px] font-extrabold leading-tight">{valor}</p>
              {nota && <p className="text-[11.5px] text-muted">{nota}</p>}
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setPorPessoa((v) => !v)} aria-expanded={porPessoa} className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-[13px] font-semibold text-muted hover:text-text">
          <ChevronDown size={15} className={porPessoa ? "rotate-180" : ""} /> Ver por pessoa
        </button>
        {porPessoa && (
          <div className="overflow-x-auto border-t border-line px-4 py-3">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-semibold">Pessoa</th><th className="font-semibold">Contactados</th><th className="font-semibold">Ligações</th><th className="font-semibold">Calls marcadas</th><th className="font-semibold">Realizadas</th><th className="font-semibold">Vendas</th></tr></thead>
              <tbody>
                {crm.ativos.filter((p) => p.papel !== "cs").map((p) => {
                  const x = resumo(crm, intervaloDe(janela, crm.hoje), p.papel === "sdr" ? { sdr: p.id } : { closer: p.id });
                  const s = resumo(crm, intervaloDe(janela, crm.hoje), { sdr: p.id });
                  return <tr key={p.id} className="border-t border-line"><td className="py-1.5 font-semibold">{p.nome}</td><td className="num">{s.conversas}</td><td className="num">{s.ligacoes}</td><td className="num">{x.callsMarcadas}</td><td className="num">{x.realizadas}</td><td className="num">{x.fechadas.length}</td></tr>;
                })}
                {crm.ativos.length === 0 && <tr><td colSpan={6} className="py-3 text-muted">Sem equipa ainda.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-[260px]"><Search size={15} className="absolute left-3 top-3 text-muted" /><input className={`${campo} pl-9`} value={procura} onChange={(e) => setProcura(e.target.value)} placeholder="Procurar nome, telefone, e-mail" aria-label="Procurar lead" /></label>
        <select className={`${campo} !w-auto`} value={quem} onChange={(e) => setQuem(e.target.value)} aria-label="Filtrar por pessoa">
          <option value="">Todos os leads</option><option value="meus">Os meus</option><option value="sem">Sem SDR</option>
          {crm.ativos.filter((p) => p.papel !== "cs").map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <select className={`${campo} !w-auto`} value={origem} onChange={(e) => setOrigem(e.target.value)} aria-label="Filtrar por origem"><option value="">Todas as origens</option>{origens.map((o) => <option key={o}>{o}</option>)}</select>
        <button type="button" onClick={() => setParados((v) => !v)} aria-pressed={parados} className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-[13.5px] font-semibold ${parados ? "border-gold bg-gold-wash text-gold-deep" : "border-line bg-white"}`}>
          <Clock size={15} /> Parados há mais de 30 dias <span className="num rounded-full bg-black/[0.06] px-1.5 text-[12px]">{paradosN}</span>
        </button>
      </div>

      <div className="mt-4 flex gap-3 overflow-x-auto pb-4">
        {ETAPAS.map((col) => {
          const cartoes = visiveis.filter((l) => l.etapa === col.chave);
          const limite = mais[col.chave] ?? 40;
          return (
            <div
              key={col.chave}
              onDragOver={(e) => { e.preventDefault(); setSobre(col.chave); }}
              onDragLeave={() => setSobre((s) => (s === col.chave ? null : s))}
              onDrop={() => largar(col.chave)}
              className={`flex w-[272px] shrink-0 flex-col rounded-2xl p-2 ${sobre === col.chave ? "bg-gold-wash ring-1 ring-gold-line" : "bg-black/[0.035]"}`}
            >
              <div className="flex items-center gap-2 px-2 py-1.5">
                <span className={`h-2 w-2 rounded-full ${col.chave === "venda" ? "bg-emerald-500" : col.chave === "perdido" ? "bg-red-400" : "bg-gold"}`} />
                <h3 className="flex-1 text-[13.5px] font-bold">{col.nome}</h3>
                <span className="num rounded-full bg-white px-2 text-[12px] font-semibold text-muted">{cartoes.length}</span>
                {col.chave !== "call_realizada" && <button type="button" onClick={() => setNovoEm(col.chave)} aria-label={`Criar lead em ${col.nome}`} className="grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-white"><Plus size={14} /></button>}
              </div>
              <div className="mt-1 flex-1 space-y-2">
                {cartoes.length === 0 && <p className="px-2 py-6 text-center text-[12.5px] text-muted">Ninguém aqui</p>}
                {cartoes.slice(0, limite).map((l) => <CartaoLead key={l.id} l={l} call={proximaCall.get(l.id)} onAbrir={() => abrir({ id: l.id })} onArrastar={setArrastado} />)}
                {cartoes.length > limite && <button type="button" onClick={() => setMais((m) => ({ ...m, [col.chave]: limite + 40 }))} className="w-full rounded-xl py-2 text-[12.5px] font-semibold text-gold-deep hover:bg-white">Mostrar mais {cartoes.length - limite}</button>}
              </div>
            </div>
          );
        })}
      </div>
      {crm.leads.length === 0 && <p className="flex items-center justify-center gap-2 text-[13.5px] text-muted"><Users size={16} /> Ainda não há leads. Cria o primeiro com «Novo lead» ou liga o formulário em Configurações.</p>}

      {leadAberto && <LeadGaveta key={`${leadAberto.id}-${aberto?.acao ?? ""}`} lead={leadAberto} acaoInicial={aberto?.acao} onFechar={() => abrir(null)} />}
      {novoEm && <LeadFormModal aberto onFechar={() => setNovoEm(null)} etapa={novoEm} />}
    </>
  );
}

function CartaoLead({ l, call, onAbrir, onArrastar }: { l: Lead; call?: string; onAbrir: () => void; onArrastar: (id: string | null) => void }) {
  const crm = useCrm();
  const resp = l.etapa === "novo" || l.etapa === "contacto" || l.etapa === "follow_up" ? (l.sdr_id ?? l.closer_id) : (l.closer_id ?? l.sdr_id);
  const atrasada = call ? new Date(call) < new Date() : false;
  return (
    <article
      draggable onDragStart={() => onArrastar(l.id)} onDragEnd={() => onArrastar(null)} onClick={onAbrir}
      tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onAbrir()} role="button" aria-label={`Abrir ${l.nome}`}
      className="cursor-pointer rounded-xl border border-line bg-white p-3 shadow-[0_1px_0_rgba(0,0,0,0.02)] hover:border-gold-line"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-[14px] font-bold">{l.nome}</p>
        {l.classificacao && <span className="num grid h-5 w-5 shrink-0 place-items-center rounded-md bg-ink text-[11px] font-bold text-gold">{l.classificacao}</span>}
      </div>
      {(l.origem || l.pais) && <p className="mt-0.5 truncate text-[12px] text-muted">{[l.origem, l.pais].filter(Boolean).join(", ")}</p>}
      {(l.temperatura || l.etiquetas.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {l.temperatura && <Chip tom={TEMP[l.temperatura][1]}>{TEMP[l.temperatura][0]}</Chip>}
          {l.etiquetas.slice(0, 3).map((e) => <Chip key={e}>{e}</Chip>)}
        </div>
      )}
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px]">
        {resp ? <span className="flex min-w-0 items-center gap-1.5"><Avatar nome={crm.nomeDe(resp)} tamanho={20} /><span className="truncate">{crm.nomeDe(resp).split(" ")[0]}</span></span> : <Chip>livre</Chip>}
        {call ? <span className={`num flex items-center gap-1 ${atrasada ? "font-semibold text-[#b5372b]" : "text-muted"}`}><AlarmClock size={12} />{diaHora(call)}</span> : <span className={l.etapa === "novo" ? "font-semibold text-gold-deep" : "text-muted"}>{l.etapa === "novo" ? `entrou ${haQuanto(l.created_at)}` : haQuanto(l.etapa_desde)}</span>}
      </div>
    </article>
  );
}
