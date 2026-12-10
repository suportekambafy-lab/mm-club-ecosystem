"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { supabase, type Call } from "@/lib/db";
import { diaMes, hora, iso } from "@/lib/formato";
import { SEMANA_PADRAO, horariosLivres, useDisponibilidade, type Faixa } from "@/lib/agenda";
import { useCrm } from "@/components/Crm";
import { Avatar, Botao, Campo, Chip, Modal, campo } from "@/components/ui";
import { MarcarCallModal } from "@/components/LeadModais";
import { LeadGaveta } from "@/components/LeadGaveta";

const CORES = ["#eebb58", "#0a0b0c", "#8a661c", "#77726a", "#c98b2b", "#3f3a30"];
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORA_INI = 8, HORA_FIM = 24, PX = 46;
type Vista = "dia" | "semana" | "mes";
const mais = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export default function Agenda() {
  const crm = useCrm();
  const { disp, excecoes, recarregar } = useDisponibilidade();
  const [dia, setDia] = useState(() => new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), crm.hoje.getDate()));
  const [vista, setVista] = useState<Vista>("dia");
  const [escondidos, setEscondidos] = useState<string[]>([]);
  const [marcar, setMarcar] = useState(false);
  const [dispAberta, setDispAberta] = useState(false);
  const [leadAberto, setLeadAberto] = useState<string | null>(null);
  const [diaOrdem, setDiaOrdem] = useState(iso(crm.hoje));

  const closers = useMemo(() => [...crm.closers].sort((a, z) => (a.ordem_agenda ?? 99) - (z.ordem_agenda ?? 99) || a.nome.localeCompare(z.nome)), [crm.closers]);
  const cor = (id: string | null) => CORES[Math.max(0, closers.findIndex((c) => c.id === id)) % CORES.length];
  const visiveis = closers.filter((c) => !escondidos.includes(c.id));
  const leads = useMemo(() => new Map(crm.leads.map((l) => [l.id, l])), [crm.leads]);
  const ativas = useMemo(() => crm.calls.filter((c) => c.estado !== "cancelada"), [crm.calls]);
  const doDia = (d: Date, closer?: string) => ativas.filter((c) => iso(new Date(c.inicio)) === iso(d) && (!closer || c.closer_id === closer) && !escondidos.includes(c.closer_id ?? ""));

  const grelhaMes = useMemo(() => {
    const p = new Date(dia.getFullYear(), dia.getMonth(), 1);
    const ini = mais(p, -((p.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => mais(ini, i));
  }, [dia]);
  const segunda = mais(dia, -((dia.getDay() + 6) % 7));
  const titulo = vista === "mes" ? new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" }).format(dia)
    : vista === "semana" ? `${diaMes(segunda)} a ${diaMes(mais(segunda, 6))}`
    : new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "long", year: "numeric" }).format(dia);
  const andar = (s: number) => setDia(vista === "mes" ? new Date(dia.getFullYear(), dia.getMonth() + s, 1) : mais(dia, s * (vista === "semana" ? 7 : 1)));

  const Evento = ({ c, compacto }: { c: Call; compacto?: boolean }) => (
    <button type="button" onClick={() => setLeadAberto(c.lead_id)} title={`${hora(c.inicio)} · ${leads.get(c.lead_id)?.nome ?? "Lead"} · ${crm.nomeDe(c.closer_id)}`}
      className={`block w-full overflow-hidden rounded-lg px-2 py-1 text-left text-[12px] leading-tight text-white ${c.estado === "no_show" ? "opacity-50 line-through" : ""}`} style={{ background: cor(c.closer_id), color: cor(c.closer_id) === "#eebb58" ? "#0a0b0c" : "#fff" }}>
      <b className="num">{hora(c.inicio)}</b> {compacto ? "" : "· "}{leads.get(c.lead_id)?.nome ?? "Lead"}
    </button>
  );

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
        <aside className="space-y-5">
          <Botao variante="primario" icone={Plus} className="w-full" onClick={() => setMarcar(true)}>Marcar call</Botao>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[13.5px] font-bold first-letter:uppercase">{new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" }).format(dia)}</p>
              <span className="flex"><button type="button" aria-label="Mês anterior" onClick={() => setDia(new Date(dia.getFullYear(), dia.getMonth() - 1, 1))} className="grid h-7 w-7 place-items-center rounded-md hover:bg-black/5"><ChevronLeft size={15} /></button><button type="button" aria-label="Mês seguinte" onClick={() => setDia(new Date(dia.getFullYear(), dia.getMonth() + 1, 1))} className="grid h-7 w-7 place-items-center rounded-md hover:bg-black/5"><ChevronRight size={15} /></button></span>
            </div>
            <div className="grid grid-cols-7 text-center text-[11px] text-muted">{["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => <span key={i} className="py-1">{d}</span>)}</div>
            <div className="grid grid-cols-7 text-center">
              {grelhaMes.map((d) => {
                const sel = iso(d) === iso(dia), hoje = iso(d) === iso(crm.hoje), fora = d.getMonth() !== dia.getMonth();
                return <button key={iso(d)} type="button" onClick={() => setDia(d)} className={`num mx-auto grid h-8 w-8 place-items-center rounded-full text-[12.5px] ${sel ? "bg-ink font-bold text-gold" : hoje ? "font-bold text-gold-deep ring-1 ring-gold" : fora ? "text-muted/50" : "hover:bg-black/5"}`}>{d.getDate()}</button>;
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[13.5px] font-bold">Closers</p>
            {closers.length === 0 && <p className="text-[13px] text-muted">Ainda sem closers. Convida-os em Equipa.</p>}
            <ul className="space-y-1.5">
              {closers.map((c) => (
                <li key={c.id}><label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={!escondidos.includes(c.id)} onChange={() => setEscondidos((e) => (e.includes(c.id) ? e.filter((x) => x !== c.id) : [...e, c.id]))} className="h-4 w-4" style={{ accentColor: cor(c.id) }} />{c.nome}</label></li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-line bg-white p-3 text-[13px]">
            <p className="flex items-center gap-2 font-bold"><CalendarDays size={15} /> Google Calendar</p>
            <p className="mt-1 text-muted">Ainda não está ligado neste CRM. As calls ficam só nesta agenda.</p>
          </div>
          <Botao icone={SlidersHorizontal} className="w-full" onClick={() => setDispAberta(true)}>Disponibilidade</Botao>
        </aside>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Botao onClick={() => setDia(new Date(crm.hoje.getFullYear(), crm.hoje.getMonth(), crm.hoje.getDate()))}>Hoje</Botao>
            <button type="button" aria-label="Anterior" onClick={() => andar(-1)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-black/5"><ChevronLeft size={17} /></button>
            <button type="button" aria-label="Seguinte" onClick={() => andar(1)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-black/5"><ChevronRight size={17} /></button>
            <h1 className="flex-1 text-[20px] font-extrabold first-letter:uppercase">{titulo}</h1>
            <select className={`${campo} !w-auto`} value={vista} onChange={(e) => setVista(e.target.value as Vista)} aria-label="Vista"><option value="dia">Dia</option><option value="semana">Semana</option><option value="mes">Mês</option></select>
          </div>

          <section className="mt-4 rounded-2xl border border-line bg-white p-4">
            <p className="text-[14.5px] font-bold">Ordem para encher a agenda</p>
            <p className="text-[12.5px] text-muted">{closers.filter((c) => c.ordem_agenda).length ? closers.filter((c) => c.ordem_agenda).map((c) => `${c.ordem_agenda}º ${c.nome.split(" ")[0]}`).join(" → ") + ". " : "Define a ordem em Configurações. "}Marque sempre no primeiro da ordem que tiver o horário livre.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Botao pequeno variante={diaOrdem === iso(crm.hoje) ? "primario" : "secundario"} onClick={() => setDiaOrdem(iso(crm.hoje))}>Hoje</Botao>
              <Botao pequeno variante={diaOrdem === iso(mais(crm.hoje, 1)) ? "primario" : "secundario"} onClick={() => setDiaOrdem(iso(mais(crm.hoje, 1)))}>Amanhã</Botao>
              <input type="date" className={`${campo} !h-8 !w-auto`} value={diaOrdem} onChange={(e) => setDiaOrdem(e.target.value)} aria-label="Dia" />
            </div>
            <ul className="mt-3 space-y-2">
              {closers.map((c) => {
                const { livres } = horariosLivres(c.id, diaOrdem, crm.calls, disp, excecoes);
                const marcadas = ativas.filter((x) => x.closer_id === c.id && iso(new Date(x.inicio)) === diaOrdem).length;
                return (
                  <li key={c.id} className="rounded-xl border border-line p-3">
                    <div className="flex items-center gap-2">
                      <span className="num grid h-6 w-6 place-items-center rounded-full bg-ink text-[11.5px] font-bold text-gold">{c.ordem_agenda ?? "–"}</span>
                      <Avatar nome={c.nome} tamanho={24} /><span className="flex-1 text-[14px] font-bold">{c.nome}</span>
                      <span className="text-[12px] text-muted">{livres.length} livres · {marcadas} marcadas</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">{livres.length === 0 ? <span className="text-[12.5px] text-muted">Sem horários livres neste dia.</span> : livres.map((h) => <Chip key={h} className="num">{h}</Chip>)}</div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="mt-4 overflow-x-auto rounded-2xl border border-line bg-white">
            {vista === "mes" ? (
              <div className="grid min-w-[700px] grid-cols-7">
                {DIAS.slice(1).concat(DIAS[0]).map((d) => <div key={d} className="border-b border-line px-2 py-2 text-[12px] font-semibold text-muted">{d}</div>)}
                {grelhaMes.map((d) => (
                  <div key={iso(d)} className={`min-h-[96px] border-b border-r border-line p-1.5 ${d.getMonth() !== dia.getMonth() ? "bg-paper" : ""}`}>
                    <button type="button" onClick={() => { setDia(d); setVista("dia"); }} className={`num mb-1 text-[12px] ${iso(d) === iso(crm.hoje) ? "font-bold text-gold-deep" : "text-muted"}`}>{d.getDate()}</button>
                    <div className="space-y-1">{doDia(d).slice(0, 3).map((c) => <Evento key={c.id} c={c} compacto />)}{doDia(d).length > 3 && <p className="text-[11px] text-muted">+{doDia(d).length - 3}</p>}</div>
                  </div>
                ))}
              </div>
            ) : (
              <Grelha colunas={vista === "dia" ? visiveis.map((c) => ({ chave: c.id, titulo: c.nome, calls: doDia(dia, c.id) })) : Array.from({ length: 7 }, (_, i) => mais(segunda, i)).map((d) => ({ chave: iso(d), titulo: `${DIAS[d.getDay()]} ${d.getDate()}`, calls: doDia(d) }))} Evento={Evento} vazio={vista === "dia" && visiveis.length === 0} />
            )}
          </section>
        </div>
      </div>

      {marcar && <MarcarCallModal aberto onFechar={() => setMarcar(false)} diaInicial={iso(dia)} />}
      {dispAberta && <DisponibilidadeModal onFechar={() => { setDispAberta(false); recarregar(); }} />}
      {leadAberto && leads.get(leadAberto) && <LeadGaveta lead={leads.get(leadAberto)!} onFechar={() => setLeadAberto(null)} />}
    </>
  );
}

function Grelha({ colunas, Evento, vazio }: { colunas: { chave: string; titulo: string; calls: Call[] }[]; Evento: (p: { c: Call }) => React.ReactNode; vazio: boolean }) {
  if (vazio) return <p className="p-10 text-center text-[13.5px] text-muted">Sem closers visíveis. Convida a equipa ou marca um closer na lista.</p>;
  const horas = Array.from({ length: HORA_FIM - HORA_INI }, (_, i) => HORA_INI + i);
  return (
    <div className="flex min-w-[640px]">
      <div className="w-14 shrink-0 border-r border-line pt-10">{horas.map((h) => <div key={h} className="num pr-2 text-right text-[11px] text-muted" style={{ height: PX }}>{String(h).padStart(2, "0")}:00</div>)}</div>
      {colunas.map((col) => (
        <div key={col.chave} className="min-w-0 flex-1 border-r border-line last:border-r-0">
          <div className="flex h-10 items-center justify-center border-b border-line px-2 text-[12.5px] font-bold"><span className="truncate">{col.titulo}</span></div>
          <div className="relative" style={{ height: horas.length * PX }}>
            {horas.map((h) => <div key={h} className="border-b border-line/70" style={{ height: PX }} />)}
            {col.calls.map((c) => {
              const d = new Date(c.inicio);
              const topo = (d.getHours() + d.getMinutes() / 60 - HORA_INI) * PX;
              if (topo < 0) return null;
              return <div key={c.id} className="absolute left-1 right-1" style={{ top: topo, minHeight: Math.max((c.duracao_min / 60) * PX - 2, 22) }}><Evento c={c} /></div>;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function DisponibilidadeModal({ onFechar }: { onFechar: () => void }) {
  const crm = useCrm();
  const { disp, excecoes, recarregar } = useDisponibilidade();
  const [closer, setCloser] = useState(crm.closers[0]?.id ?? "");
  const atual = disp.find((d) => d.closer_id === closer);
  const [edicao, setEdicao] = useState<{ de: string; semanal: Record<string, Faixa[]>; duracao: number; margem: number } | null>(null);
  const e = edicao && edicao.de === closer ? edicao : { de: closer, semanal: atual?.semanal ?? SEMANA_PADRAO, duracao: atual?.duracao ?? 45, margem: atual?.margem ?? 15 };
  const mudar = (p: Partial<typeof e>) => setEdicao({ ...e, ...p });
  const faixas = (d: number) => e.semanal[String(d)] ?? [];
  const setFaixas = (d: number, f: Faixa[]) => mudar({ semanal: { ...e.semanal, [String(d)]: f } });
  const [ex, setEx] = useState({ tipo: "bloqueio", dia: iso(new Date()), de: "14:00", ate: "15:00", motivo: "" });
  const [guardado, setGuardado] = useState(false);

  async function guardar() {
    await supabase.from("disponibilidade").upsert({ closer_id: closer, semanal: e.semanal, duracao: e.duracao, margem: e.margem });
    await recarregar();
    setGuardado(true);
  }
  async function addExcecao() {
    await supabase.from("disponibilidade_excecoes").insert({ closer_id: closer, ...ex, motivo: ex.motivo || null });
    await recarregar();
  }
  async function tirarExcecao(id: string) {
    await supabase.from("disponibilidade_excecoes").delete().eq("id", id);
    await recarregar();
  }

  return (
    <Modal aberto onFechar={onFechar} largo titulo="Disponibilidade" sub="Os SDRs só veem horários livres dentro destas faixas." rodape={<><Botao variante="fantasma" onClick={onFechar}>Fechar</Botao><Botao variante="primario" onClick={guardar} disabled={!closer}>{guardado ? "Guardado" : "Guardar horário semanal"}</Botao></>}>
      <Campo rotulo="Closer"><select className={campo} value={closer} onChange={(ev) => { setCloser(ev.target.value); setGuardado(false); }}>{crm.closers.length === 0 && <option value="">Sem closers na equipa</option>}{crm.closers.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
      <div>
        <div className="mb-2 flex items-center justify-between"><p className="text-[13px] font-bold">Horário semanal</p><button type="button" onClick={() => mudar({ semanal: SEMANA_PADRAO })} className="text-[12.5px] font-semibold text-gold-deep hover:underline">Usar seg. a sex., 14h às 22h</button></div>
        <div className="divide-y divide-line rounded-xl border border-line">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div key={d} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="w-9 text-[13px] font-semibold">{DIAS[d]}</span>
              {faixas(d).length === 0 && <span className="text-[13px] text-muted">Indisponível</span>}
              {faixas(d).map((f, i) => (
                <span key={i} className="flex items-center gap-1">
                  <input type="time" aria-label="Início" className={`${campo} !h-8 !w-[98px]`} value={f[0]} onChange={(ev) => setFaixas(d, faixas(d).map((x, k) => (k === i ? [ev.target.value, x[1]] : x)))} />
                  <span className="text-muted">a</span>
                  <input type="time" aria-label="Fim" className={`${campo} !h-8 !w-[98px]`} value={f[1]} onChange={(ev) => setFaixas(d, faixas(d).map((x, k) => (k === i ? [x[0], ev.target.value] : x)))} />
                  <button type="button" aria-label="Remover faixa" onClick={() => setFaixas(d, faixas(d).filter((_, k) => k !== i))} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-black/5"><Trash2 size={13} /></button>
                </span>
              ))}
              <button type="button" onClick={() => setFaixas(d, [...faixas(d), ["14:00", "18:00"]])} className="ml-auto text-[12.5px] font-semibold text-gold-deep hover:underline">+ {faixas(d).length ? "Faixa" : "Adicionar"}</button>
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Duração padrão da call"><select className={campo} value={e.duracao} onChange={(ev) => mudar({ duracao: Number(ev.target.value) })}>{[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Campo>
        <Campo rotulo="Margem entre calls"><select className={campo} value={e.margem} onChange={(ev) => mudar({ margem: Number(ev.target.value) })}>{[0, 5, 10, 15, 30].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Campo>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-bold">Exceções</p>
        <ul className="mb-2 space-y-1">{excecoes.filter((x) => x.closer_id === closer).map((x) => <li key={x.id} className="flex items-center justify-between rounded-lg bg-paper px-3 py-1.5 text-[13px]"><span><b>{x.tipo === "bloqueio" ? "Bloqueio" : "Horário extra"}</b> · {diaMes(x.dia)} · {x.de.slice(0, 5)}–{x.ate.slice(0, 5)}{x.motivo ? ` · ${x.motivo}` : ""}</span><button type="button" aria-label="Remover exceção" onClick={() => tirarExcecao(x.id)} className="text-muted hover:text-text"><Trash2 size={13} /></button></li>)}</ul>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <select aria-label="Tipo" className={campo} value={ex.tipo} onChange={(ev) => setEx({ ...ex, tipo: ev.target.value })}><option value="bloqueio">Bloqueio</option><option value="extra">Horário extra</option></select>
          <input aria-label="Dia" type="date" className={campo} value={ex.dia} onChange={(ev) => setEx({ ...ex, dia: ev.target.value })} />
          <input aria-label="De" type="time" className={campo} value={ex.de} onChange={(ev) => setEx({ ...ex, de: ev.target.value })} />
          <input aria-label="Até" type="time" className={campo} value={ex.ate} onChange={(ev) => setEx({ ...ex, ate: ev.target.value })} />
          <Botao onClick={addExcecao} disabled={!closer}>Adicionar</Botao>
        </div>
        <input aria-label="Motivo" className={`${campo} mt-2`} placeholder="Motivo (opcional)" value={ex.motivo} onChange={(ev) => setEx({ ...ex, motivo: ev.target.value })} />
      </div>
    </Modal>
  );
}
