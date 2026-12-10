"use client";

import { useMemo, useState } from "react";
import { supabase, type Call, type Lead } from "@/lib/db";
import { diaHora, iso } from "@/lib/formato";
import { horariosLivres, useDisponibilidade } from "@/lib/agenda";
import { useCrm } from "./Crm";
import { useSessao } from "./Sessao";
import { Abas, Botao, Campo, Modal, area, campo } from "./ui";

const Erro = ({ t }: { t: string | null }) => (t ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[13.5px]">{t}</p> : null);
type Fecho = { aberto: boolean; onFechar: () => void };

export function LeadFormModal({ aberto, onFechar, lead, etapa }: Fecho & { lead?: Lead | null; etapa?: string }) {
  const crm = useCrm();
  const { perfil } = useSessao();
  const [f, setF] = useState(() => ({
    nome: lead?.nome ?? "", whatsapp: lead?.whatsapp ?? "", email: lead?.email ?? "", instagram: lead?.instagram ?? "", profissao: lead?.profissao ?? "",
    pais: lead?.pais ?? "", cidade: lead?.cidade ?? "", origem: lead?.origem ?? crm.origens[0] ?? "", classificacao: lead?.classificacao ?? "",
    temperatura: lead?.temperatura ?? "", notas: lead?.notas ?? "",
  }));
  const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((a) => ({ ...a, [k]: v }));

  async function guardar() {
    if (!f.nome.trim()) return setErro("Falta o nome.");
    const dados = { nome: f.nome.trim(), whatsapp: f.whatsapp || null, email: f.email || null, instagram: f.instagram || null, profissao: f.profissao || null, pais: f.pais || null, cidade: f.cidade || null, origem: f.origem || null, classificacao: f.classificacao || null, temperatura: f.temperatura || null, notas: f.notas || null };
    if (lead) {
      const { error } = await supabase.from("leads").update({ ...dados, updated_at: new Date().toISOString() }).eq("id", lead.id);
      if (error) return setErro("Não foi possível guardar.");
    } else {
      const { data, error } = await supabase.from("leads").insert({ ...dados, etapa: etapa ?? "novo", sdr_id: perfil?.papel === "sdr" ? perfil.id : null }).select("id").single();
      if (error || !data) return setErro("Não foi possível criar o lead.");
      await crm.registar(data.id, "criado", "Lead criado");
      await crm.avisar("novo_lead", "Novo lead no funil", `${dados.nome}${dados.origem ? ` · ${dados.origem}` : ""}`);
    }
    await crm.recarregar("leads", "eventos");
    onFechar();
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={lead ? "Editar dados do lead" : "Novo lead"} rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar}>{lead ? "Guardar" : "Criar lead"}</Botao></>}>
      <Campo rotulo="Nome"><input className={campo} value={f.nome} onChange={(e) => set("nome", e.target.value)} autoFocus /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="WhatsApp"><input className={campo} value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="+351 9…" /></Campo>
        <Campo rotulo="E-mail"><input type="email" className={campo} value={f.email} onChange={(e) => set("email", e.target.value)} /></Campo>
        <Campo rotulo="Instagram"><input className={campo} value={f.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@utilizador" /></Campo>
        <Campo rotulo="País"><input className={campo} value={f.pais} onChange={(e) => set("pais", e.target.value)} /></Campo>
        {lead && <Campo rotulo="Profissão"><input className={campo} value={f.profissao} onChange={(e) => set("profissao", e.target.value)} /></Campo>}
        {lead && <Campo rotulo="Cidade"><input className={campo} value={f.cidade} onChange={(e) => set("cidade", e.target.value)} /></Campo>}
        <Campo rotulo="Origem"><select className={campo} value={f.origem} onChange={(e) => set("origem", e.target.value)}>{[...new Set([f.origem, ...crm.origens])].filter(Boolean).map((o) => <option key={o}>{o}</option>)}</select></Campo>
        <Campo rotulo="Classificação"><select className={campo} value={f.classificacao} onChange={(e) => set("classificacao", e.target.value)}><option value="">Sem classificação</option><option>A</option><option>B</option><option>C</option></select></Campo>
        <Campo rotulo="Temperatura"><select className={campo} value={f.temperatura} onChange={(e) => set("temperatura", e.target.value)}><option value="">Por definir</option><option value="frio">Frio</option><option value="morno">Morno</option><option value="quente">Quente</option></select></Campo>
      </div>
      <Campo rotulo="Notas"><textarea className={area} value={f.notas} onChange={(e) => set("notas", e.target.value)} /></Campo>
      <Erro t={erro} />
    </Modal>
  );
}

const IDADES = ["Não sei", "Menos de 18", "18 a 24", "25 a 34", "35 a 44", "45 a 54", "55 ou mais"];
const INVESTE = ["Não sei", "Até 100€", "Entre 300€ e 600€", "Entre 600€ e 1.000€", "Mais de 1.000€", "Não consigo investir"];

/** Marca uma call (lead existente ou novo) ou remarca uma call já existente. */
export function MarcarCallModal({ aberto, onFechar, lead, remarcar, diaInicial }: Fecho & { lead?: Lead | null; remarcar?: Call | null; diaInicial?: string }) {
  const crm = useCrm();
  const { perfil } = useSessao();
  const { disp, excecoes } = useDisponibilidade();
  const ordenados = useMemo(() => [...crm.closers].sort((a, z) => (a.ordem_agenda ?? 99) - (z.ordem_agenda ?? 99)), [crm.closers]);
  const [modo, setModo] = useState<"existente" | "novo">("existente");
  const [procura, setProcura] = useState("");
  const [escolhido, setEscolhido] = useState<Lead | null>(lead ?? null);
  const [novo, setNovo] = useState({ nome: "", whatsapp: "" });
  const [closer, setCloser] = useState(remarcar?.closer_id ?? lead?.closer_id ?? ordenados[0]?.id ?? "");
  const [dia, setDia] = useState(diaInicial ?? iso(new Date()));
  const [horaSel, setHoraSel] = useState("");
  const [jaAconteceu, setJaAconteceu] = useState(false);
  const [b, setB] = useState({ idade: IDADES[0], investir: INVESTE[0], instagram: lead?.instagram ?? "", perfil: "", resumo: "", notas: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  const { livres, duracao } = useMemo(() => (closer ? horariosLivres(closer, dia, crm.calls, disp, excecoes, remarcar?.id) : { livres: [], duracao: 45 }), [closer, dia, crm.calls, disp, excecoes, remarcar?.id]);
  const [dur, setDur] = useState<number | null>(null);
  const resultados = useMemo(() => {
    const q = procura.trim().toLowerCase();
    if (q.length < 2) return [];
    return crm.leads.filter((l) => `${l.nome} ${l.email ?? ""} ${l.whatsapp ?? ""}`.toLowerCase().includes(q)).slice(0, 6);
  }, [procura, crm.leads]);

  async function guardar() {
    if (!closer) return setErro("Escolhe o closer.");
    if (!horaSel) return setErro("Escolhe a hora.");
    const inicio = new Date(`${dia}T${horaSel}:00`);
    setAGuardar(true);
    setErro(null);
    if (remarcar) {
      await supabase.from("calls").update({ inicio: inicio.toISOString(), closer_id: closer, estado: "marcada", remarcacoes: remarcar.remarcacoes + (jaAconteceu ? 0 : 1) }).eq("id", remarcar.id);
      await supabase.from("leads").update({ etapa: "call_marcada", etapa_desde: new Date().toISOString(), closer_id: closer }).eq("id", remarcar.lead_id);
      await crm.registar(remarcar.lead_id, "call_remarcada", `Call remarcada para ${diaHora(inicio)}`);
      await crm.avisar("call_remarcada", "Call remarcada", `${crm.leads.find((l) => l.id === remarcar.lead_id)?.nome ?? ""} · ${diaHora(inicio)}`, closer);
    } else {
      let alvo = escolhido;
      if (!alvo && modo === "novo") {
        if (!novo.nome.trim()) { setAGuardar(false); return setErro("Falta o nome do lead."); }
        const { data, error } = await supabase.from("leads").insert({ nome: novo.nome.trim(), whatsapp: novo.whatsapp || null, instagram: b.instagram || null, sdr_id: perfil?.id }).select("*").single();
        if (error || !data) { setAGuardar(false); return setErro("Não foi possível criar o lead."); }
        alvo = data as Lead;
        await crm.registar(alvo.id, "criado", "Lead criado");
      }
      if (!alvo) { setAGuardar(false); return setErro("Escolhe o lead."); }
      const sdr = alvo.sdr_id ?? perfil?.id ?? null;
      const { error } = await supabase.from("calls").insert({ lead_id: alvo.id, closer_id: closer, sdr_id: sdr, inicio: inicio.toISOString(), duracao_min: dur ?? duracao, briefing: b });
      if (error) { setAGuardar(false); return setErro("Não foi possível marcar a call."); }
      await supabase.from("leads").update({ etapa: "call_marcada", etapa_desde: new Date().toISOString(), closer_id: closer, sdr_id: sdr }).eq("id", alvo.id);
      await crm.registar(alvo.id, "call_marcada", `Call marcada para ${diaHora(inicio)} com ${crm.nomeDe(closer)}`);
      await crm.avisar("call_marcada", "Call marcada", `${alvo.nome} · ${diaHora(inicio)} · SDR ${crm.nomeDe(sdr)}`, closer);
    }
    await crm.recarregar("leads", "calls", "eventos");
    setAGuardar(false);
    onFechar();
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} largo titulo={remarcar ? "Remarcar call" : "Marcar call"} sub={remarcar ? `Atual: ${diaHora(remarcar.inicio)}` : "Os horários são os do teu fuso."}
      rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar} disabled={aGuardar}>{remarcar ? "Remarcar" : "Marcar call"}</Botao></>}>
      {remarcar ? (
        <Abas itens={[["f", "Nova data (futura)"], ["p", "A call já aconteceu noutra data"]] as const} valor={jaAconteceu ? "p" : "f"} onChange={(v) => setJaAconteceu(v === "p")} />
      ) : !lead && (
        <>
          <Abas itens={[["existente", "Lead existente"], ["novo", "Novo lead"]] as const} valor={modo} onChange={(m) => { setModo(m); setEscolhido(null); }} />
          {modo === "existente" ? (
            escolhido ? <p className="flex items-center justify-between rounded-xl border border-gold-line bg-gold-wash px-3 py-2 text-[14px] font-semibold">{escolhido.nome}<button type="button" onClick={() => setEscolhido(null)} className="text-[12.5px] font-semibold text-gold-deep underline">Trocar</button></p> : (
              <div>
                <input className={campo} value={procura} onChange={(e) => setProcura(e.target.value)} placeholder="Procurar lead por nome, e-mail ou telefone" aria-label="Procurar lead" autoFocus />
                {resultados.length > 0 && <ul className="mt-1 divide-y divide-line rounded-xl border border-line">{resultados.map((l) => <li key={l.id}><button type="button" onClick={() => { setEscolhido(l); setB((x) => ({ ...x, instagram: l.instagram ?? "" })); }} className="flex w-full justify-between px-3 py-2 text-left text-[13.5px] hover:bg-black/[0.03]"><b>{l.nome}</b><span className="text-muted">{l.whatsapp ?? l.email ?? ""}</span></button></li>)}</ul>}
              </div>
            )
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Nome"><input className={campo} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></Campo>
              <Campo rotulo="WhatsApp"><input className={campo} value={novo.whatsapp} onChange={(e) => setNovo({ ...novo, whatsapp: e.target.value })} /></Campo>
            </div>
          )}
        </>
      )}
      <Campo rotulo="Closer">
        <select className={campo} value={closer} onChange={(e) => { setCloser(e.target.value); setHoraSel(""); }}>
          {ordenados.length === 0 && <option value="">Sem closers na equipa</option>}
          {ordenados.map((p) => <option key={p.id} value={p.id}>{p.ordem_agenda ? `${p.ordem_agenda}º ` : ""}{p.nome}</option>)}
        </select>
      </Campo>
      <div className="grid grid-cols-3 gap-3">
        <Campo rotulo={remarcar ? "Novo dia" : "Dia"}><input type="date" className={campo} value={dia} onChange={(e) => { setDia(e.target.value); setHoraSel(""); }} /></Campo>
        <Campo rotulo="Hora"><input type="time" className={campo} value={horaSel} onChange={(e) => setHoraSel(e.target.value)} step={900} /></Campo>
        {!remarcar && <Campo rotulo="Duração"><select className={campo} value={dur ?? duracao} onChange={(e) => setDur(Number(e.target.value))}>{[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Campo>}
      </div>
      {!jaAconteceu && (
        <div>
          <p className={`mb-1.5 text-[12.5px] ${horaSel && !livres.includes(horaSel) ? "font-semibold text-[#b5372b]" : "text-muted"}`}>{horaSel && !livres.includes(horaSel) ? "Este horário não está livre. " : ""}Horários livres neste dia:</p>
          <div className="flex flex-wrap gap-1.5">
            {livres.length === 0 && <span className="text-[13px] text-muted">Sem horários livres neste dia.</span>}
            {livres.map((h) => <button key={h} type="button" onClick={() => setHoraSel(h)} className={`num h-8 rounded-lg border px-2.5 text-[13px] font-semibold ${horaSel === h ? "border-gold bg-gold-wash text-gold-deep" : "border-line bg-white hover:bg-black/[0.03]"}`}>{h}</button>)}
          </div>
        </div>
      )}
      {!remarcar && (
        <div className="space-y-3 rounded-xl border border-line bg-paper p-4">
          <div><p className="text-[14px] font-bold">Briefing para o closer</p><p className="text-[12.5px] text-muted">Fica na call. O closer lê isto antes de entrar.</p></div>
          <div className="grid grid-cols-3 gap-3">
            <Campo rotulo="Idade"><select className={campo} value={b.idade} onChange={(e) => setB({ ...b, idade: e.target.value })}>{IDADES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            <Campo rotulo="Quanto pode investir"><select className={campo} value={b.investir} onChange={(e) => setB({ ...b, investir: e.target.value })}>{INVESTE.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            <Campo rotulo="Instagram"><input className={campo} value={b.instagram} onChange={(e) => setB({ ...b, instagram: e.target.value })} placeholder="@utilizador ou link" /></Campo>
          </div>
          <Campo rotulo="Perfil" dica="Onde vive, o que faz hoje, situação de vida."><textarea className={area} value={b.perfil} onChange={(e) => setB({ ...b, perfil: e.target.value })} /></Campo>
          <Campo rotulo="Resumo do lead" dica="Experiência, o que lhe falta, prioridade, disposição para investir."><textarea className={area} value={b.resumo} onChange={(e) => setB({ ...b, resumo: e.target.value })} /></Campo>
          <Campo rotulo="Outras notas (opcional)"><textarea className={area} value={b.notas} onChange={(e) => setB({ ...b, notas: e.target.value })} /></Campo>
        </div>
      )}
      <Erro t={erro} />
    </Modal>
  );
}

export function ResultadoCallModal({ aberto, onFechar, lead, call }: Fecho & { lead: Lead; call: Call }) {
  const crm = useCrm();
  const [realizada, setRealizada] = useState(true);
  const [resumo, setResumo] = useState("");
  const [follow, setFollow] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  async function guardar() {
    if (realizada && !resumo.trim()) return setErro("O resumo da call é obrigatório.");
    await supabase.from("calls").update({ estado: realizada ? "realizada" : "no_show", resumo: resumo || null }).eq("id", call.id);
    await supabase.from("leads").update({ etapa: realizada ? "call_realizada" : "no_show", etapa_desde: new Date().toISOString(), ...(follow ? { follow_up_em: new Date(follow).toISOString() } : {}) }).eq("id", lead.id);
    await crm.registar(lead.id, "call_resultado", realizada ? `Call realizada. ${resumo}` : `Não compareceu. ${resumo}`);
    if (!realizada) await crm.avisar("no_show", "No-show para recuperar", `${lead.nome} · ${diaHora(call.inicio)}`, call.sdr_id);
    await crm.recarregar("leads", "calls", "eventos");
    onFechar();
  }
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Resultado da call" sub={`${lead.nome}, ${diaHora(call.inicio)}`} rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar}>Guardar resultado</Botao></>}>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((v) => <button key={String(v)} type="button" onClick={() => setRealizada(v)} className={`h-10 rounded-xl border text-[14px] font-semibold ${realizada === v ? "border-gold bg-gold-wash text-gold-deep" : "border-line"}`}>{v ? "Call realizada" : "Não compareceu"}</button>)}
      </div>
      <Campo rotulo="Resumo da call" dica={realizada ? "Obrigatório: situação do lead, objeções e próximo passo." : "Opcional."}><textarea className={area} value={resumo} onChange={(e) => setResumo(e.target.value)} /></Campo>
      <Campo rotulo="Agendar follow-up (opcional)"><input type="datetime-local" className={campo} value={follow} onChange={(e) => setFollow(e.target.value)} /></Campo>
      <Erro t={erro} />
    </Modal>
  );
}

export function FollowUpModal({ aberto, onFechar, lead }: Fecho & { lead: Lead }) {
  const crm = useCrm();
  const { perfil } = useSessao();
  const [quando, setQuando] = useState("");
  const [resp, setResp] = useState(lead.closer_id ?? lead.sdr_id ?? perfil?.id ?? "");
  const [acao, setAcao] = useState("");
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  async function guardar() {
    if (!quando) return setErro("Indica quando é o follow-up.");
    await supabase.from("leads").update({ etapa: "follow_up", etapa_desde: new Date().toISOString(), follow_up_em: new Date(quando).toISOString(), follow_up_acao: acao || null, follow_up_resp: resp || null }).eq("id", lead.id);
    await crm.registar(lead.id, "follow_up", `Follow-up para ${diaHora(quando)}${acao ? ` · ${acao}` : ""}${nota ? ` · ${nota}` : ""}`);
    await crm.recarregar("leads", "eventos");
    onFechar();
  }
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Agendar follow-up" sub={lead.nome} rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar}>Agendar</Botao></>}>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Quando"><input type="datetime-local" className={campo} value={quando} onChange={(e) => setQuando(e.target.value)} /></Campo>
        <Campo rotulo="Responsável"><select className={campo} value={resp} onChange={(e) => setResp(e.target.value)}>{crm.ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
      </div>
      <Campo rotulo="Próxima ação"><input className={campo} value={acao} onChange={(e) => setAcao(e.target.value)} placeholder="Ex.: fechar o sinal, retomar a conversa" /></Campo>
      <Campo rotulo="Nota"><textarea className={area} value={nota} onChange={(e) => setNota(e.target.value)} /></Campo>
      <Erro t={erro} />
    </Modal>
  );
}

export function PerdidoModal({ aberto, onFechar, lead }: Fecho & { lead: Lead }) {
  const crm = useCrm();
  const [motivo, setMotivo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  async function guardar() {
    if (!motivo) return setErro("Escolhe o motivo.");
    await supabase.from("leads").update({ etapa: "perdido", etapa_desde: new Date().toISOString(), motivo_perda: motivo, detalhe_perda: detalhe || null }).eq("id", lead.id);
    await crm.registar(lead.id, "perdido", `Perdido: ${motivo}${detalhe ? ` · ${detalhe}` : ""}`);
    await crm.recarregar("leads", "eventos");
    onFechar();
  }
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Marcar como perdido" sub={lead.nome} rodape={<><Botao variante="fantasma" onClick={onFechar}>Cancelar</Botao><Botao variante="primario" onClick={guardar}>Marcar como perdido</Botao></>}>
      <div className="flex flex-wrap gap-2">
        {crm.motivos.map((m) => <button key={m} type="button" onClick={() => setMotivo(m)} className={`h-9 rounded-xl border px-3 text-[13.5px] font-semibold ${motivo === m ? "border-gold bg-gold-wash text-gold-deep" : "border-line hover:bg-black/[0.03]"}`}>{m}</button>)}
      </div>
      <Campo rotulo="Detalhe (opcional)"><textarea className={area} value={detalhe} onChange={(e) => setDetalhe(e.target.value)} /></Campo>
      <Erro t={erro} />
    </Modal>
  );
}
