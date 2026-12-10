"use client";

import { useMemo, useState } from "react";
import { AtSign, CalendarClock, CircleCheck, CircleX, Clock, Copy, HandCoins, MapPin, MessageCircle, MessageSquareReply, Pencil, Phone, PhoneCall, PhoneIncoming, Receipt, Trash2, X } from "lucide-react";
import { NOME_ETAPA, supabase, type Lead } from "@/lib/db";
import { diaHora } from "@/lib/formato";
import { useCrm } from "./Crm";
import { Botao, Chip, Gaveta, area, campo } from "./ui";
import { FollowUpModal, LeadFormModal, MarcarCallModal, PerdidoModal, ResultadoCallModal } from "./LeadModais";
import { VendaModal } from "./VendaModal";

export type AcaoLead = "editar" | "marcar" | "remarcar" | "resultado" | "follow" | "venda" | "sinal" | "perdido" | null;

const NOME_EVENTO: Record<string, string> = {
  criado: "Lead criado", atribuido: "Responsável atribuído", abordagem: "Abordagem registada", respondeu: "Respondeu", ligacao: "Ligação feita",
  atendeu: "Atendeu a ligação", call_marcada: "Call marcada", call_remarcada: "Call remarcada", call_cancelada: "Call cancelada",
  call_resultado: "Resultado da call", nota: "Nota", follow_up: "Follow-up agendado", venda: "Venda registada", sinal: "Sinal registado",
  perdido: "Marcado como perdido", etapa: "Etapa alterada",
};

export function LeadGaveta({ lead, onFechar, acaoInicial }: { lead: Lead; onFechar: () => void; acaoInicial?: AcaoLead }) {
  const crm = useCrm();
  const [acao, setAcao] = useState<AcaoLead>(acaoInicial ?? null);
  const [nota, setNota] = useState("");
  const [apagar, setApagar] = useState(false);
  const [passar, setPassar] = useState("");

  const call = useMemo(() => crm.calls.filter((c) => c.lead_id === lead.id && c.estado !== "cancelada").sort((a, z) => z.inicio.localeCompare(a.inicio))[0], [crm.calls, lead.id]);
  const historico = useMemo(() => crm.eventos.filter((e) => e.lead_id === lead.id), [crm.eventos, lead.id]);
  const fechar = () => setAcao(null);

  async function umClique(tipo: string, texto: string) {
    const muda: Record<string, unknown> = {};
    if (lead.etapa === "novo") Object.assign(muda, { etapa: "contacto", etapa_desde: new Date().toISOString() });
    if (Object.keys(muda).length) await supabase.from("leads").update(muda).eq("id", lead.id);
    await crm.registar(lead.id, tipo, texto);
    await crm.recarregar("leads", "eventos");
  }
  async function atribuir(campoId: "sdr_id" | "closer_id", id: string) {
    await supabase.from("leads").update({ [campoId]: id || null }).eq("id", lead.id);
    await crm.registar(lead.id, "atribuido", `${campoId === "sdr_id" ? "SDR" : "Closer"}: ${id ? crm.nomeDe(id) : "sem responsável"}`);
    if (id) await crm.avisar("atribuido", "Lead atribuído a ti", lead.nome, id);
    await crm.recarregar("leads", "eventos");
  }
  async function guardarNota() {
    if (!nota.trim()) return;
    await crm.registar(lead.id, "nota", nota.trim());
    setNota("");
    await crm.recarregar("eventos");
  }
  async function cancelarCall() {
    if (!call) return;
    await supabase.from("calls").update({ estado: "cancelada" }).eq("id", call.id);
    await supabase.from("leads").update({ etapa: "contacto", etapa_desde: new Date().toISOString() }).eq("id", lead.id);
    await crm.registar(lead.id, "call_cancelada", `Call de ${diaHora(call.inicio)} cancelada`);
    await crm.avisar("call_cancelada", "Call cancelada", `${lead.nome} · ${diaHora(call.inicio)}`, call.closer_id);
    await crm.recarregar("leads", "calls", "eventos");
  }
  async function passarCall() {
    if (!call || !passar) return;
    await supabase.from("calls").update({ closer_id: passar }).eq("id", call.id);
    await supabase.from("leads").update({ closer_id: passar }).eq("id", lead.id);
    await crm.registar(lead.id, "atribuido", `Call passada a ${crm.nomeDe(passar)}`);
    setPassar("");
    await crm.recarregar("leads", "calls", "eventos");
  }
  async function apagarLead() {
    await supabase.from("leads").delete().eq("id", lead.id);
    await crm.recarregar("leads", "calls", "eventos");
    onFechar();
  }
  const briefing = call ? [call.briefing.perfil && `Perfil: ${call.briefing.perfil}`, call.briefing.resumo && `Resumo: ${call.briefing.resumo}`, call.briefing.notas && `Notas: ${call.briefing.notas}`].filter(Boolean).join("\n") : "";

  const B = ({ icone, children, onClick, primario }: { icone: typeof Phone; children: React.ReactNode; onClick: () => void; primario?: boolean }) => (
    <Botao pequeno icone={icone} variante={primario ? "primario" : "secundario"} onClick={onClick}>{children}</Botao>
  );

  return (
    <>
      <Gaveta aberto onFechar={onFechar} titulo={lead.nome}>
        <div className="border-b border-line bg-white px-5 pb-4 pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2"><Chip tom="ambar">{NOME_ETAPA[lead.etapa]}</Chip><span className="text-[12px] text-muted">Nesta etapa desde {diaHora(lead.etapa_desde)}</span></span>
            <span className="flex items-center gap-1">
              {apagar ? <><Botao pequeno variante="perigo" onClick={apagarLead}>Apagar mesmo</Botao><Botao pequeno variante="fantasma" onClick={() => setApagar(false)}>Não</Botao></> : <Botao pequeno variante="fantasma" icone={Trash2} onClick={() => setApagar(true)}>Apagar</Botao>}
              <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-black/5"><X size={16} /></button>
            </span>
          </div>
          <div className="mt-3 flex items-start justify-between gap-3">
            <h2 className="text-[22px] font-extrabold leading-tight">{lead.nome} {lead.classificacao && <Chip tom="preto" className="ml-1 align-middle">{lead.classificacao}</Chip>}</h2>
            <Botao pequeno icone={Pencil} onClick={() => setAcao("editar")}>Editar dados</Botao>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {lead.whatsapp && <a className="flex items-center gap-1.5 hover:text-text" href={`https://wa.me/${lead.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><Phone size={13} />{lead.whatsapp}</a>}
            {lead.email && <span className="flex items-center gap-1.5"><AtSign size={13} />{lead.email}</span>}
            {lead.instagram && <span className="flex items-center gap-1.5"><AtSign size={13} />{lead.instagram}</span>}
            {(lead.pais || lead.cidade) && <span className="flex items-center gap-1.5"><MapPin size={13} />{[lead.cidade, lead.pais].filter(Boolean).join(", ")}</span>}
            {lead.origem && <span>Origem: {lead.origem}</span>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <B primario icone={MessageCircle} onClick={() => umClique("abordagem", "Abordagem registada")}>Registar abordagem</B>
            <B icone={MessageSquareReply} onClick={() => umClique("respondeu", "O lead respondeu")}>Respondeu</B>
            <B icone={PhoneCall} onClick={() => umClique("ligacao", "Ligação feita")}>Liguei</B>
            <B icone={PhoneIncoming} onClick={() => umClique("atendeu", "O lead atendeu")}>Atendeu</B>
            <B icone={CalendarClock} onClick={() => setAcao(call && call.estado === "marcada" ? "remarcar" : "marcar")}>{call && call.estado === "marcada" ? "Remarcar call" : "Marcar call"}</B>
            {call && <B icone={CircleCheck} onClick={() => setAcao("resultado")}>Resultado da call</B>}
            <B icone={Clock} onClick={() => setAcao("follow")}>Follow-up</B>
            <B icone={Receipt} onClick={() => setAcao("venda")}>Venda</B>
            <B icone={HandCoins} onClick={() => setAcao("sinal")}>Sinal</B>
            <B icone={CircleX} onClick={() => setAcao("perdido")}>Perdido</B>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-3">
            {([["sdr_id", "SDR", "Sem SDR", crm.ativos.filter((p) => p.papel !== "cs")], ["closer_id", "Closer", "Sem closer", crm.closers]] as const).map(([k, nome, vazio, lista]) => (
              <label key={k} className="block rounded-xl border border-line bg-white p-3">
                <span className="mb-1 block text-[12px] text-muted">{nome}</span>
                <select className={campo} value={lead[k] ?? ""} onChange={(e) => atribuir(k, e.target.value)}><option value="">{vazio}</option>{lista.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
              </label>
            ))}
          </div>

          {lead.follow_up_em && (lead.etapa === "follow_up" || lead.etapa === "sinal") && (
            <div className="rounded-xl border border-gold-line bg-gold-wash p-4 text-[13.5px]"><b>Follow-up:</b> {diaHora(lead.follow_up_em)}{lead.follow_up_acao ? ` · ${lead.follow_up_acao}` : ""} · {crm.nomeDe(lead.follow_up_resp)}</div>
          )}
          {lead.etapa === "perdido" && lead.motivo_perda && <div className="rounded-xl border border-line bg-white p-4 text-[13.5px]"><b>Motivo da perda:</b> {lead.motivo_perda}{lead.detalhe_perda ? ` · ${lead.detalhe_perda}` : ""}</div>}

          {call && (
            <div className="rounded-xl border border-gold-line bg-white p-4">
              <p className="text-[12.5px] font-semibold text-gold-deep">{call.estado === "marcada" ? "Call marcada" : call.estado === "realizada" ? "Call realizada" : "Não compareceu"}</p>
              <p className="text-[15px] font-bold">{diaHora(call.inicio)} com {crm.nomeDe(call.closer_id)}</p>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px]">
                <div><dt className="text-[11px] font-bold uppercase tracking-wide text-muted">Idade</dt><dd>{call.briefing.idade ?? "—"}</dd></div>
                <div><dt className="text-[11px] font-bold uppercase tracking-wide text-muted">Quanto pode investir</dt><dd>{call.briefing.investir ?? "—"}</dd></div>
              </dl>
              {briefing && (
                <div className="mt-3 rounded-lg border border-line p-3 text-[13.5px]">
                  <p className="mb-1 font-bold">Briefing do SDR · {crm.nomeDe(call.sdr_id)}</p>
                  <p className="whitespace-pre-line text-text/90">{briefing}</p>
                  <Botao pequeno icone={Copy} className="mt-2" onClick={() => navigator.clipboard?.writeText(briefing)}>Copiar briefing</Botao>
                </div>
              )}
              {call.resumo && <p className="mt-3 text-[13.5px]"><b>Resumo da call:</b> {call.resumo}</p>}
              {call.estado === "marcada" && (
                <>
                  <div className="mt-3 flex gap-2"><Botao pequeno onClick={() => setAcao("remarcar")}>Remarcar</Botao><Botao pequeno variante="fantasma" onClick={cancelarCall}>Cancelar call</Botao></div>
                  <div className="mt-3 border-t border-line pt-3">
                    <p className="mb-1.5 text-[12.5px] font-semibold">Passar a call a outro closer</p>
                    <div className="flex gap-2">
                      <select className={campo} value={passar} onChange={(e) => setPassar(e.target.value)} aria-label="Escolher closer"><option value="">Escolher closer</option>{crm.closers.filter((p) => p.id !== call.closer_id).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
                      <Botao onClick={passarCall} disabled={!passar}>Passar</Botao>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {lead.notas && <div className="rounded-xl border border-line bg-white p-4 text-[13.5px]"><p className="mb-1 font-bold">Notas</p><p className="whitespace-pre-line">{lead.notas}</p></div>}

          <div className="rounded-xl border border-line bg-white p-4">
            <label className="block text-[13px] font-semibold" htmlFor="nota-lead">Adicionar nota</label>
            <textarea id="nota-lead" className={`${area} mt-1.5`} value={nota} onChange={(e) => setNota(e.target.value)} />
            <Botao pequeno className="mt-2" onClick={guardarNota} disabled={!nota.trim()}>Guardar nota</Botao>
          </div>

          <div>
            <p className="mb-2 text-[13px] font-bold">Histórico</p>
            {historico.length === 0 && <p className="text-[13px] text-muted">Sem registos ainda.</p>}
            <ul className="space-y-2.5">
              {historico.map((e) => (
                <li key={e.id} className="border-l-2 border-gold-line pl-3 text-[13.5px]">
                  <span className="font-semibold">{NOME_EVENTO[e.tipo] ?? e.tipo}</span>
                  {e.texto && e.texto !== NOME_EVENTO[e.tipo] && <span className="block text-text/85">{e.texto}</span>}
                  <span className="block text-[12px] text-muted">{diaHora(e.created_at)}{e.autor_id ? `, ${crm.nomeDe(e.autor_id)}` : ""}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Gaveta>

      {acao === "editar" && <LeadFormModal aberto onFechar={fechar} lead={lead} />}
      {acao === "marcar" && <MarcarCallModal aberto onFechar={fechar} lead={lead} />}
      {acao === "remarcar" && call && <MarcarCallModal aberto onFechar={fechar} lead={lead} remarcar={call} />}
      {acao === "resultado" && call && <ResultadoCallModal aberto onFechar={fechar} lead={lead} call={call} />}
      {acao === "follow" && <FollowUpModal aberto onFechar={fechar} lead={lead} />}
      {acao === "venda" && <VendaModal aberto onFechar={fechar} lead={lead} />}
      {acao === "sinal" && <VendaModal aberto onFechar={fechar} lead={lead} soSinal />}
      {acao === "perdido" && <PerdidoModal aberto onFechar={fechar} lead={lead} />}
    </>
  );
}
