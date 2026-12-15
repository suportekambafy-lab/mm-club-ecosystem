import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { duplicateIds, type DupLead } from "@/lib/aplicacao/duplicate-rules";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Download, Loader2, MessageCircle, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { setCallOutcome } from "@/lib/aplicacao/aplicacao.functions";
import { cn } from "@/lib/utils";
import { createManualLead, listLeads, updateLead, saveSettings, leadPaidSale } from "@/lib/aplicacao/aplicacao.functions";
import { contactStats } from "@/lib/commercial/day-close.functions";
import { daysToRange, periodDays } from "@/lib/commercial/sales-view-rules";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { SaleCelebration, useSaleBell } from "./sale-celebration";
import { broadcastSale } from "./sale-broadcast";
import { parseCallDateTime } from "@/lib/aplicacao/call-rules";
import { CALL_OUTCOME_LABEL, LOST_REASONS, formatSaleAmount, parseSaleAmount, type CallOutcome, type ContactOutcome } from "@/lib/aplicacao/sale-rules";
import { canScheduleCall, isLeadLocked, leadAttribution } from "@/lib/aplicacao/lead-presentation";
import { statusChangeProblem } from "@/lib/commercial/closer-rules";
import { supabase } from "@/integrations/supabase/client";
import { csvCell } from "@/lib/security/input-boundaries";
import { LeadPaymentLinks } from "@/components/commercial/lead-payment-links";
import { listLeadPaymentProducts } from "@/lib/commercial/lead-payment.functions";
import { BOARD_LABEL, BOARD_STAGES, LOST_VISIBLE_DAYS, lostLongAgo, boardStage, dayAndTime, lastActivityAt, timeAgo, type BoardStage, type LeadPayment, PIPELINE_STAGES, SAVED_VIEWS, STAGE_LABEL, dealValueCents, idleDays, initials, leadSource, matchesView, nextAction, pipelineStage, type LeadProposal, type PipelineLead, type PipelineStage, type SavedView } from "@/lib/commercial/pipeline-rules";
import { LeadTimeline } from "@/components/commercial/lead-timeline";

const STATUS: Record<string, string> = {
  novo: "Novo", incompleto: "Incompleto", em_contato: "Em contacto",
  call_marcada: "Call marcada", fechou: "Fechou", perdido: "Perdido",
};
const OUTCOME: Record<string, string> = { contactei: "Contactei", atendeu: "Atendeu", nao_atendeu: "Não atendeu" };
const CLS_STYLE: Record<string, string> = {
  A: "bg-primary text-primary-foreground",
  B: "bg-muted-foreground/30 text-foreground",
  C: "bg-surface-2 text-muted-foreground ring-1 ring-border",
};
type Lead = Record<string, any>;
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(d);

/** `ownNumbers`: quem vê só os seus leads (SDR e closer) lê "Os meus números" em vez dos números da equipa toda. */
export function AplicacoesPage({ commercial = false, ownNumbers = false }: { commercial?: boolean; ownNumbers?: boolean }) {
  const fetchFn = useServerFn(listLeads);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["aplicacao-leads"], queryFn: () => fetchFn(), refetchInterval: 15_000 });
  const [fCls, setFCls] = useState(""); const [fStatus, setFStatus] = useState("");
  const [fFrom, setFFrom] = useState(""); const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Lead | null>(null);
  const [openAction, setOpenAction] = useState<"fechou" | "perdido" | "call_marcada" | null>(null);
  const [tab, setTab] = useState<"leads" | "config">("leads");
  const [view, setView] = useState<"kanban" | "lista">("kanban");
  const [savedView, setSavedView] = useState<SavedView>("todos");
  const [fOwner, setFOwner] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["aplicacao-leads"] });

  const leads: Lead[] = (data?.leads as Lead[]) ?? [];
  const proposals: Record<string, LeadProposal> = ((data as { proposals?: Record<string, LeadProposal> } | undefined)?.proposals) ?? {};
  const payments: Record<string, LeadPayment> = ((data as { payments?: Record<string, LeadPayment> } | undefined)?.payments) ?? {};
  const closerIds = [...new Set(leads.flatMap(l => [l.status === "fechou" && l.sale_closed_by && l.sale_closed_by !== l.responsavel_id ? String(l.sale_closed_by) : null, l.status === "call_marcada" && l.call_scheduled_by && l.call_scheduled_by !== l.responsavel_id ? String(l.call_scheduled_by) : null]).filter((v): v is string => Boolean(v)))].sort();
  const { data: actorNames = {} } = useQuery({
    queryKey: ["application-closer-names", closerIds],
    enabled: closerIds.length > 0,
    queryFn: async () => {
      const { data: profiles, error } = await supabase.from("profiles").select("id, display_name").in("id", closerIds);
      if (error) throw error;
      return Object.fromEntries((profiles ?? []).flatMap(p => p.display_name ? [[p.id, p.display_name]] : [])) as Record<string, string>;
    },
  });
  useEffect(() => {
    setOpen(current => current ? leads.find(l => l.id === current.id) ?? null : null);
  }, [data?.leads]);
  const agByLead = useMemo(() => new Map((data?.agendamentos ?? []).map((a: any) => [a.lead_id, a.data_hora])), [data]);

  const router = useRouter();
  const rawSearch = router.state.location.search as unknown;
  const leadParam = typeof rawSearch === "object" && rawSearch !== null && "lead" in rawSearch ? String((rawSearch as Record<string, unknown>).lead ?? "") : "";
  useEffect(() => {
    if (!leadParam || isLoading || open) return;
    const found = leads.find((l) => l.id === leadParam);
    if (found) setOpen(found);
  }, [leadParam, isLoading, leads, open]);
  const closeDetail = () => {
    setOpen(null);
    if (leadParam) {
      const loc = router.state.location;
      const params = new URLSearchParams(loc.searchStr);
      params.delete("lead");
      const qs = params.toString();
      router.history.replace(`${loc.pathname}${qs ? `?${qs}` : ""}${loc.hash}`);
    }
  };


  const stats = useMemo(() => {
    const today = dayKey(new Date()); const yest = dayKey(new Date(Date.now() - 86400_000));
    const week = Date.now() - 7 * 86400_000;
    const days: { key: string; n: number }[] = [];
    for (let i = 13; i >= 0; i--) days.push({ key: dayKey(new Date(Date.now() - i * 86400_000)), n: 0 });
    let h = 0, o = 0, w = 0; const c: Record<string, number> = { A: 0, B: 0, C: 0 };
    for (const l of leads) {
      const k = dayKey(new Date(l.created_at));
      if (k === today) h++; if (k === yest) o++;
      if (new Date(l.created_at).getTime() >= week) w++;
      if (l.classificacao) c[l.classificacao]++;
      const d = days.find((x) => x.key === k); if (d) d.n++;
    }
    return { h, o, w, c, days };
  }, [leads]);

  const dupIds = useMemo(() => duplicateIds(leads as unknown as DupLead[]), [leads]);
  const filtered = leads.filter((l) =>
    (!fCls || l.classificacao === fCls) && (fStatus ? l.status === fStatus : l.status !== "incompleto") &&
    (!fFrom || dayKey(new Date(l.created_at)) >= fFrom) &&
    (!search || `${l.nome ?? ""} ${l.whatsapp ?? ""} ${l.email ?? ""}`.toLowerCase().includes(search.toLowerCase())) &&
    (!fOwner || (fOwner === "none" ? !l.responsavel_id : l.responsavel_id === fOwner)) &&
    matchesView(savedView, l as PipelineLead, data?.me ?? "", proposals[l.id]));
  const owners = [...new Map(leads.filter(l => l.responsavel_id).map(l => [String(l.responsavel_id), String(l.responsavel ?? "Equipa")])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const openLeads = filtered.filter(l => { const st = pipelineStage(l as PipelineLead); return st && st !== "fechou" && st !== "perdido"; });
  const openValue = openLeads.reduce((t, l) => t + (dealValueCents(l as PipelineLead, proposals[l.id]) ?? 0), 0);

  const today = dayKey(new Date());
  const callsHoje = (data?.agendamentos ?? [])
    .filter((a: any) => dayKey(new Date(a.data_hora)) === today)
    .sort((a: any, b: any) => a.data_hora.localeCompare(b.data_hora))
    .map((a: any) => ({ ...a, lead: leads.find((l) => l.id === a.lead_id) }));

  function exportCsv() {
    const cols = ["created_at","nome","whatsapp","email","instagram","pais","idade","ocupacao","experiencia","o_que_travou","tempo_dia","verba_anuncios","investimento","decisao","classificacao","status","sale_amount_cents","responsavel","utm_source","utm_medium","utm_campaign","utm_content"];
    const csv = [cols.join(";"), ...filtered.map((l) => cols.map((c) => csvCell(l[c])).join(";"))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `aplicacoes-${today}.csv`; a.click();
  }

  if (isLoading) return <PageSkeleton />;
  const max = Math.max(1, ...stats.days.map((d) => d.n));
  const sel = "h-9 min-w-0 rounded-lg bg-surface-1 px-3 text-sm ring-1 ring-border";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {commercial ? <div><h1 className="text-2xl font-semibold">Pipeline</h1><p className="mt-1 text-sm text-muted-foreground">{openLeads.length} {openLeads.length === 1 ? "lead aberto" : "leads abertos"}{openValue > 0 ? ` · ${formatSaleAmount(openValue)} em links por pagar` : ""}</p></div> : <h1 className="font-display text-2xl">Aplicações</h1>}
        {!commercial && <div className="flex gap-2">
          {(["leads", "config"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn("rounded-full px-4 py-2 text-sm ring-1", tab === t ? "bg-primary text-primary-foreground ring-primary" : "ring-border")}>
              {t === "leads" ? "Leads" : "Horários"}
            </button>
          ))}
        </div>}
      </div>

      {tab === "config" ? <Settings initial={data?.settings} onSaved={refresh} /> : <>
      {!commercial && <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[["Hoje", stats.h], ["Ontem", stats.o], ["7 dias", stats.w], ["Lead A", stats.c.A], ["Lead B", stats.c.B], ["Lead C", stats.c.C]].map(([l, n]) => (
          <div key={l as string} className="rounded-xl bg-surface-1 p-4 ring-1 ring-border">
            <p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 font-display text-2xl">{n}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-surface-1 p-4 ring-1 ring-border">
        <p className="mb-3 text-xs text-muted-foreground">Leads por dia — últimos 14 dias</p>
        <div className="flex h-32 items-end gap-1">
          {stats.days.map((d) => (
            <div key={d.key} className="flex flex-1 flex-col items-center gap-1" title={`${d.key}: ${d.n}`}>
              <span className="text-[10px] text-muted-foreground">{d.n || ""}</span>
              <div className="w-full rounded-t bg-primary" style={{ height: `${(d.n / max) * 100}%`, minHeight: d.n ? 4 : 1 }} />
              <span className="text-[9px] text-muted-foreground">{d.key.slice(8)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-surface-1 p-4 ring-1 ring-border">
        <p className="mb-3 text-sm font-medium">Calls de hoje</p>
        {callsHoje.length === 0 ? <p className="text-sm text-muted-foreground">Sem calls marcadas para hoje.</p> : (
          <ul className="space-y-2 text-sm">
            {callsHoje.map((c: any) => (
              <li key={c.lead_id} className="flex justify-between gap-3">
                <button className="text-left hover:text-primary" onClick={() => c.lead && setOpen(c.lead)}>
                  {new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" }).format(new Date(c.data_hora))} · {c.lead?.nome ?? "—"}
                </button>
                <span className="text-muted-foreground">{c.lead?.whatsapp}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      </>}

      {commercial && !(data as any)?.restrictedCloser && <div className="flex justify-end"><NewLeadButton onCreated={refresh} /></div>}
      {commercial && <TeamNumbers own={ownNumbers} leads={leads} followUps={leads.filter(l => boardStage(l as PipelineLead, proposals[l.id], payments[l.id]) === "follow_up").length} />}

      <div className="space-y-3">
      <div role="group" aria-label="Vistas guardadas" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {SAVED_VIEWS.map(([k, label]) => { const n = leads.filter(l => l.status !== "incompleto" && matchesView(k, l as PipelineLead, data?.me ?? "", proposals[l.id])).length; return <button key={k} type="button" onClick={() => setSavedView(k)} aria-pressed={savedView === k} className={cn("h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-xs ring-1 transition", savedView === k ? "bg-primary font-semibold text-primary-foreground ring-primary" : "bg-surface-1 text-muted-foreground ring-border hover:text-foreground")}>{label}<span className="ml-1.5 tabular-nums opacity-70">{n}</span></button>; })}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar nome, telefone ou email" className={cn(sel, "col-span-2 sm:min-w-56 sm:flex-1")} />
        <select value={fCls} onChange={(e) => setFCls(e.target.value)} className={sel} aria-label="Perfil"><option value="">Todos os perfis</option><option>A</option><option>B</option><option>C</option></select>
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={sel}><option value="">Completas (sem incompletas)</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}{k === "incompleto" ? ` · ${leads.filter(l => l.status === "incompleto").length}` : ""}</option>)}</select>
        <select value={fOwner} onChange={(e) => setFOwner(e.target.value)} className={sel} aria-label="Responsável"><option value="">Todos os responsáveis</option><option value="none">Sem responsável</option>{owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className={sel} aria-label="Desde" />
        <div className="flex h-9 rounded-lg bg-surface-1 p-0.5 ring-1 ring-border">{(["kanban", "lista"] as const).map(v => <button key={v} onClick={() => setView(v)} className={cn("flex-1 rounded-md px-3 text-sm", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{v === "kanban" ? "Kanban" : "Lista"}</button>)}</div>
        <button onClick={exportCsv} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-surface-1 px-3 text-sm ring-1 ring-border hover:ring-primary"><Download className="h-4 w-4" /> Exportar CSV</button>
      </div>
      </div>

      {view === "kanban" ? <Kanban restrictedCloser={!!(data as any)?.restrictedCloser} leads={filtered} dupIds={dupIds} names={actorNames} proposals={proposals} payments={payments} onOpen={(l, action) => { setOpenAction(action ?? null); setOpen(l); }} onMoved={() => { refresh(); qc.invalidateQueries({queryKey:["commercial-home-applications"]}); }} /> :
      <div className="overflow-x-auto rounded-xl ring-1 ring-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-1 text-left text-xs text-muted-foreground">
            <tr><th className="p-3">Lead</th><th className="p-3">Nome</th><th className="p-3">WhatsApp</th><th className="p-3">Estado</th><th className="p-3">Contacto</th><th className="p-3">Responsável</th><th className="p-3">Data</th></tr>
          </thead>
          <tbody>
            {filtered.map((l) => (
              <tr key={l.id} onClick={() => setOpen(l)} className="cursor-pointer border-t border-border hover:bg-surface-1">
                <td className="p-3">{l.classificacao ? <span className={cn("rounded px-2 py-0.5 text-xs font-semibold", CLS_STYLE[l.classificacao])}>{l.classificacao}</span> : "—"}</td>
                <td className="p-3">{l.nome ?? "—"}{((l as any).submission_count ?? 1) > 1 && <DupBadge n={(l as any).submission_count} />}</td><td className="p-3">{l.whatsapp}</td>
                <td className="p-3">{STATUS[l.status] ?? l.status}<Attribution lead={l} names={actorNames} />{l.contact_outcome && <p className="mt-1 text-xs text-muted-foreground">{OUTCOME[l.contact_outcome] ?? l.contact_outcome}{l.last_contact_at ? ` · ${new Date(l.last_contact_at).toLocaleDateString("pt-PT")}` : ""}</p>}{l.status === "fechou" && l.sale_amount_cents != null && <p className="mt-1 text-xs text-primary">{formatSaleAmount(l.sale_amount_cents)}</p>}</td><td className="p-3" onClick={(e) => e.stopPropagation()}><QuickOutcome lead={l} me={data?.me ?? ""} onDone={() => { refresh(); qc.invalidateQueries({queryKey:["commercial-home-applications"]}); }} /></td><td className="p-3"><span className="flex items-center gap-2">{l.responsavel_id && <StaffAvatar id={String(l.responsavel_id)} name={l.responsavel} size={22} />}{l.responsavel ?? "—"}</span></td>
                <td className="p-3 text-muted-foreground">{new Date(l.created_at).toLocaleString("pt-PT")}{l.status === "novo" && <DaysBadge createdAt={l.created_at} />}</td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Ainda sem aplicações.</td></tr>}
          </tbody>
        </table>
      </div>}
      </>}
      {open && <Detail commercial={commercial} restrictedCloser={!!(data as any)?.restrictedCloser} lead={open} actorNames={actorNames} me={data?.me ?? ""} canSchedule={canScheduleCall((data as any)?.myRoles ?? [])} isAdmin={((data as any)?.myRoles ?? []).includes("admin")} closers={((data as any)?.closers ?? []) as { id: string; name: string }[]} agenda={agByLead.get(open.id) as string | undefined} proposal={proposals[open.id]} startAction={openAction} onActionStarted={() => setOpenAction(null)} onClose={closeDetail} onChanged={(l) => { setOpen(l); refresh(); qc.invalidateQueries({queryKey:["commercial-home-applications"]}); }} />}
    </div>
  );
}

const OUTCOME_STYLE: Record<string, string> = { contactei: "ring-border", atendeu: "ring-primary/60 text-primary", nao_atendeu: "ring-destructive/60 text-destructive" };

function QuickOutcome({ lead, me, onDone }: { lead: Lead; me: string; onDone: () => void }) {
  const upd = useServerFn(updateLead);
  const [busy, setBusy] = useState<string | null>(null);
  const locked = isLeadLocked(lead, me);
  if (locked) return <span className="text-xs text-muted-foreground">{lead.contact_outcome ? OUTCOME[lead.contact_outcome] : "—"}</span>;
  return <div className="flex flex-wrap gap-1">
    {(["contactei", "atendeu", "nao_atendeu"] as const).map((o) => (
      <button key={o} type="button" disabled={!!busy} onClick={async () => {
        setBusy(o);
        try { await upd({ data: { id: lead.id, contactOutcome: o } }); toast.success(`Registado: ${OUTCOME[o]}`); onDone(); }
        catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registar."); }
        finally { setBusy(null); }
      }} className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-xs ring-1 transition hover:bg-surface-1 disabled:opacity-50", lead.contact_outcome === o ? cn(OUTCOME_STYLE[o], "bg-surface-1 font-semibold") : "ring-border text-muted-foreground")}>
        {busy === o ? "…" : OUTCOME[o]}
      </button>
    ))}
  </div>;
}

function Attribution({ lead, names }: { lead: Lead; names: Record<string, string> }) {
  const attribution = leadAttribution(lead, names);
  if (!attribution) return null;
  return <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">{attribution.kind === "sale" ? "Fechado por" : "Marcado por"}: <StaffAvatar name={attribution.name} size={16} />{attribution.name}</p>;
}

function Detail({ restrictedCloser = false, lead, actorNames, me, canSchedule, isAdmin = false, closers, agenda, proposal, startAction, onActionStarted, onClose, onChanged, commercial }: { lead: Lead; actorNames: Record<string, string>; me: string; canSchedule: boolean; isAdmin?: boolean; closers: { id: string; name: string }[]; agenda?: string; proposal?: LeadProposal; startAction?: "fechou" | "perdido" | "call_marcada" | null; onActionStarted?: () => void; onClose: () => void; onChanged: (l: Lead) => void; commercial: boolean; restrictedCloser?: boolean }) {
  const upd = useServerFn(updateLead);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [callTime, setCallTime] = useState("");
  const [closerId, setCloserId] = useState("");
  const [amount, setAmount] = useState("");
  const [losing, setLosing] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [lostOther, setLostOther] = useState("");
  const outcomeFn = useServerFn(setCallOutcome);
  async function recordOutcome(outcome: CallOutcome) {
    if (busy) return;
    setBusy(true);
    try { const r = await outcomeFn({ data: { id: lead.id, outcome } }); onChanged(r.lead); toast.success(`Registado: ${CALL_OUTCOME_LABEL[outcome]}`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erro."); }
    finally { setBusy(false); }
  }
  const [celebration, setCelebration] = useState<{ amount: number; closer?: string } | null>(null);
  const dismissCelebration = useCallback(() => setCelebration(null), []);
  const bell = useSaleBell();
  const locked = isLeadLocked(lead, me);
  const products = useQuery({ queryKey: ["lead-payment-products"], queryFn: () => listLeadPaymentProducts(), staleTime: 60_000, enabled: closing });
  const amountChoices = [
    ...(proposal?.amountCents ? [{ key: "proposal", label: `Link enviado: ${proposal.title}`, cents: proposal.amountCents }] : []),
    ...((products.data ?? []).map(p => ({ key: p.id, label: p.title, cents: p.totalCents ?? p.amountCents })).filter((p): p is { key: string; label: string; cents: number } => typeof p.cents === "number" && p.cents > 0)),
  ].filter((c, i, all) => all.findIndex(o => o.cents === c.cents && o.label === c.label) === i).slice(0, 8);
  const paidSaleFn = useServerFn(leadPaidSale);
  const [paidSale, setPaidSale] = useState<{ amountCents: number; paidAt: string | null; title: string | null; linked: boolean } | null>(null);
  const [checkingPaid, setCheckingPaid] = useState(false);
  function openClosing() {
    setPaidSale(null); setCheckingPaid(true);
    void paidSaleFn({ data: { id: String(lead.id) } }).then(r => {
      if (r.sale) { setPaidSale(r.sale); setAmount(String(r.sale.amountCents / 100).replace(".", ",")); }
    }).catch(() => {}).finally(() => setCheckingPaid(false));
    setAmount(lead.sale_amount_cents != null ? String(lead.sale_amount_cents / 100).replace(".", ",") : proposal?.amountCents ? String(proposal.amountCents / 100).replace(".", ",") : ""); setClosing(true); }
  useEffect(() => {
    if (!startAction) return;
    onActionStarted?.();
    if (locked) { toast.error("Este lead é de outra pessoa."); return; }
    if (startAction === "fechou") openClosing();
    else if (startAction === "perdido") { setLostReason(""); setLostOther(""); setLosing(true); }
    else if (canSchedule) { setCallTime(""); setCloserId(""); setScheduling(true); }
    else toast.info("Só o SDR marca calls.");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAction]);
  const canReschedule = canSchedule && lead.status === "call_marcada" && (!locked || lead.call_scheduled_by === me);
  const first = String(lead.nome ?? "").split(" ")[0];
  const wa = `https://wa.me/${String(lead.whatsapp ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(`Olá ${first}, tudo bem? Aqui é da equipa do MM Club, vi a tua aplicação.`)}`;
  async function run(patch: { status?: "novo" | "incompleto" | "em_contato" | "call_marcada" | "fechou" | "perdido"; contactOutcome?: ContactOutcome; assumir?: boolean; saleAmountCents?: number; callScheduledAt?: string; closerId?: string; lostReason?: string }) {
    if ((locked && !(patch.status === "call_marcada" && canReschedule)) || busy) return;
    setBusy(true);
    try {
      const result = await upd({ data: { id: lead.id, ...patch } });
      onChanged(result.lead);
      setScheduling(false);
      setLosing(false);
      void qc.invalidateQueries({ queryKey: ["commercial-my-calls"] });
      void qc.invalidateQueries({ queryKey: ["commercial-my-sales"] });
      if (patch.status === "fechou" && patch.saleAmountCents !== undefined) {
        setClosing(false); setCelebration({ amount: patch.saleAmountCents, closer: result.closerName ?? undefined }); void bell.ring();
        broadcastSale({ amount: patch.saleAmountCents, closer: result.closerName ?? "Equipa", lead: String(result.lead.nome ?? "") });
      } else toast.success("Lead atualizado.");
    }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erro."); }
    finally { setBusy(false); }
  }
  const rows: [string, string][] = [["Email","email"],["Instagram","instagram"],["País","pais"],["Idade","idade"],["Ocupação","ocupacao"],["Experiência","experiencia"],["Tempo por dia","tempo_dia"],["Verba 90 dias","verba_anuncios"],["Investimento","investimento"],["Decisão","decisao"],["Origem","utm_source"],["Campanha","utm_campaign"],["Meio","utm_medium"],["Conteúdo","utm_content"]];
  return (
    <><div className="fixed inset-0 z-50 flex justify-end bg-background/70" onClick={() => { if (!busy && !closing && !scheduling && !losing) onClose(); }}>
      <aside className="h-full w-full max-w-4xl overflow-y-auto bg-background ring-1 ring-border" onClick={(e) => e.stopPropagation()}>
        <header className="sticky top-0 z-10 border-b border-border bg-card px-4 pb-0 pt-4 sm:px-6 sm:pt-5">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm sm:h-12 sm:w-12 sm:text-base font-semibold text-primary">{initials(lead.nome)}</span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-semibold sm:text-xl">{lead.nome ?? "Sem nome"}</h2>
              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground sm:text-sm">{[lead.classificacao ? `Perfil ${lead.classificacao}` : null, leadSource(lead as PipelineLead), `entrou a ${new Date(lead.created_at).toLocaleDateString("pt-PT")}`].filter(Boolean).join(" · ")}</p>
            </div>
            <Button variant="ghost" size="icon" disabled={busy} onClick={onClose} aria-label="Fechar"><X className="h-5 w-5" /></Button>
          </div>
          <StageStepper lead={lead} />
        </header>
        <div className="grid gap-5 p-4 pb-10 sm:p-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            <NextActionCard lead={lead} agenda={agenda} />
            {(lead.call_scheduled_at || agenda) && lead.status === "call_marcada" && <p className="mt-3 rounded-lg p-3 text-sm ring-1 ring-primary/50">Call: {new Date(lead.call_scheduled_at || agenda).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" })} (Lisboa) <Button variant="ghost" size="sm" disabled={!canReschedule || busy} onClick={() => { setCallTime(""); setCloserId(String(lead.responsavel_id ?? "")); setScheduling(true); }}>Alterar</Button></p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {locked || busy ? <>
                <Button disabled><MessageCircle /> WhatsApp</Button>
                <Button variant="outline" disabled><Phone /> Ligar</Button>
              </> : <>
                <Button asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>
                <Button variant="outline" asChild><a href={`tel:${lead.whatsapp}`}><Phone /> Ligar</a></Button>
              </>}
              {!lead.responsavel_id && !restrictedCloser && <Button variant="outline" disabled={busy} onClick={() => run({ assumir: true })}>Assumir lead</Button>}
              {!locked && <Button variant="outline" disabled={busy} onClick={openClosing}>{lead.status === "fechou" ? "Alterar valor da venda" : "Fechar venda"}</Button>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Registar contacto:</span>
              {(["contactei", "atendeu", "nao_atendeu"] as const).map((o) => (
                <Button key={o} variant={lead.contact_outcome === o ? "default" : "outline"} size="sm" disabled={locked || busy} onClick={() => run({ contactOutcome: o })}>{OUTCOME[o]}</Button>
              ))}
            </div>
            {lead.contact_outcome && <p className="mt-2 text-xs text-muted-foreground">Último contacto: {OUTCOME[lead.contact_outcome] ?? lead.contact_outcome} · {lead.last_contact_at ? new Date(lead.last_contact_at).toLocaleString("pt-PT") : "—"}</p>}
            <label className="mt-4 block text-xs text-muted-foreground">Estado
              <select key={`${lead.status}-${closing}-${scheduling}-${busy}`} aria-label="Estado" disabled={busy || locked} value={lead.status} onChange={(e) => { const status = e.target.value as Parameters<typeof run>[0]["status"]; if (status === "call_marcada") { setCallTime(""); setCloserId(""); setScheduling(true); } else if (status === "fechou") openClosing(); else if (status === "perdido") { setLostReason(""); setLostOther(""); setLosing(true); } else void run({status}); }} className="mt-1 block w-full rounded-lg bg-surface-1 px-3 py-2 text-sm text-foreground ring-1 ring-border disabled:cursor-not-allowed disabled:opacity-50">
                {Object.entries(STATUS).map(([k, v]) => { const blocked = k !== "call_marcada" && !!statusChangeProblem(lead, k, { restrictedCloser }); return <option key={k} value={k} disabled={blocked || (k === "call_marcada" && (!canSchedule || restrictedCloser) && lead.status !== "call_marcada")}>{v}{k === "call_marcada" && !canSchedule ? " (só SDR)" : ""}</option>; })}
              </select>
            </label>
            {(() => { const hint = statusChangeProblem(lead, lead.status === "fechou" ? "perdido" : "em_contato", { restrictedCloser }); return hint && lead.status !== "fechou" ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null; })()}
            {lead.call_booked_at && <div className="mt-4 rounded-xl p-4 ring-1 ring-border">
              <p className="text-sm font-semibold">Resultado da call</p>
              <div className="mt-2 flex flex-wrap gap-2">{(Object.keys(CALL_OUTCOME_LABEL) as CallOutcome[]).map(o => <Button key={o} size="sm" variant={lead.call_outcome === o ? "default" : "outline"} disabled={busy || (locked && !isAdmin)} onClick={() => recordOutcome(o)}>{CALL_OUTCOME_LABEL[o]}</Button>)}</div>
              {lead.call_outcome_at && <p className="mt-2 text-xs text-muted-foreground">Registado a {new Date(lead.call_outcome_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" })}</p>}
            </div>}
            {lead.status === "perdido" && lead.lost_reason && <p className="mt-3 text-sm text-muted-foreground">Motivo da perda: {lead.lost_reason}</p>}
            <LeadPaymentLinks lead={{ id: String(lead.id), nome: lead.nome, whatsapp: lead.whatsapp, sale_payment_id: lead.sale_payment_id }} disabled={locked && !isAdmin} />
            <LeadTimeline lead={lead as Lead & { id: string; created_at: string }} />
          </div>
          <div className="space-y-4">
            <section className="crm-card p-4" aria-label="Negócio">
              <p className="text-xs text-muted-foreground">{lead.status === "fechou" ? "Valor fechado" : "Valor do negócio"}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{lead.status === "fechou" && lead.sale_amount_cents != null ? formatSaleAmount(lead.sale_amount_cents) : "—"}</p>
              {lead.sale_commission_cents != null && <p className="mt-2 flex justify-between text-xs"><span className="text-muted-foreground">Comissão closer</span><span className="font-semibold">{formatSaleAmount(lead.sale_commission_cents)}</span></p>}
              {lead.sdr_commission_cents != null && <p className="mt-1 flex justify-between text-xs"><span className="text-muted-foreground">Comissão SDR</span><span className="font-semibold">{formatSaleAmount(lead.sdr_commission_cents)}</span></p>}
            </section>
            <section className="crm-card p-4 text-sm" aria-label="Equipa no lead">
              <p className="text-xs font-medium text-muted-foreground">Equipa no lead</p>
              <p className="mt-2 flex justify-between gap-2"><span className="text-muted-foreground">Responsável</span><span className="flex min-w-0 items-center gap-1.5 font-medium">{lead.responsavel_id && <StaffAvatar id={String(lead.responsavel_id)} name={lead.responsavel} size={20} />}<span className="truncate">{lead.responsavel ?? "—"}</span></span></p>
              {locked && <p className="mt-1 text-xs text-muted-foreground">Bloqueado para ti</p>}
              <Attribution lead={lead} names={actorNames} />
            </section>
            <section className="rounded-xl p-4 ring-1 ring-primary/60">
              <p className="text-xs uppercase tracking-wider text-primary">O que te travou</p>
              <p className="mt-2 whitespace-pre-wrap text-sm">{lead.o_que_travou || "Sem resposta."}</p>
            </section>
            <section className="crm-card p-4" aria-label="Dados do lead">
              <p className="text-xs font-medium text-muted-foreground">Dados do lead</p>
              <dl className="mt-2 space-y-0 text-sm">
                <div className="flex justify-between gap-3 border-b border-border/60 py-1.5"><dt className="text-muted-foreground">WhatsApp</dt><dd className="text-right">{lead.whatsapp || "—"}</dd></div>
                {rows.map(([l, k]) => <div key={k} className="flex justify-between gap-3 border-b border-border/60 py-1.5 last:border-0"><dt className="shrink-0 text-muted-foreground">{l}</dt><dd className="min-w-0 break-words text-right">{lead[k] || "—"}</dd></div>)}
              </dl>
            </section>
          </div>
        </div>
      </aside>
    </div>
    <Dialog open={scheduling} onOpenChange={value => { if (!busy) setScheduling(value); }}><DialogContent className={cn("admin-shell max-w-md text-foreground", commercial && "commercial-shell sale-dialog-dark")}><DialogTitle>Marcar call</DialogTitle><DialogDescription>Call com {lead.nome || "este contacto"} · horário de Lisboa.</DialogDescription>
      <form className="mt-4 space-y-5" onSubmit={e => { e.preventDefault(); const at = parseCallDateTime(callTime); if (!at || Date.parse(at) <= Date.now()) return toast.error("Escolhe uma data e hora futuras."); if (!closerId) return toast.error("Escolhe o closer da call."); void run({ status: "call_marcada", callScheduledAt: at, closerId }); }}>
        <label className="block text-sm">Data e hora (Lisboa)<input type="datetime-local" required autoFocus aria-label="Data e hora da call" value={callTime} disabled={busy} onChange={e => setCallTime(e.target.value)} className="mt-2 h-12 w-full min-w-0 rounded-md border border-border bg-muted px-3 text-foreground" /></label>
        <label className="block text-sm">Closer da call<select required aria-label="Closer da call" value={closerId} disabled={busy} onChange={e => setCloserId(e.target.value)} className="mt-2 h-12 w-full rounded-md border border-border bg-muted px-3 text-foreground"><option value="">Escolher closer…</option>{closers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <p className="text-sm text-muted-foreground">A call fica na agenda do closer escolhido, que recebe os lembretes.</p>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" className="btn-dialog-ghost" disabled={busy} onClick={() => setScheduling(false)}>Cancelar</Button><Button type="submit" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Confirmar call</Button></div>
      </form>
    </DialogContent></Dialog>
    <Dialog open={closing} onOpenChange={value => { if (!busy) setClosing(value); }}><DialogContent className={cn("admin-shell max-w-md text-foreground", commercial && "commercial-shell sale-dialog-dark")}><DialogTitle className="font-display text-xl">{paidSale ? "Venda já paga" : "Qual foi o valor da venda?"}</DialogTitle><DialogDescription>Fechar a aplicação de {lead.nome || "este lead"}.</DialogDescription>
      <form className="mt-4 space-y-5" onSubmit={e => { e.preventDefault(); const cents = parseSaleAmount(amount); if (cents === null) return toast.error("Indica um valor superior a zero, com até duas casas decimais."); bell.prepare(); void run({status:"fechou",saleAmountCents:cents}); }}>
        {checkingPaid ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />A ver se esta pessoa já pagou…</p> : paidSale ? <div className="rounded-xl p-4 ring-1 ring-primary/50"><p className="text-2xl font-semibold tabular-nums">{formatSaleAmount(paidSale.amountCents)}</p><p className="mt-1 text-sm text-muted-foreground">{paidSale.linked ? "Este lead já está ligado ao pagamento." : `Pagamento já registado${paidSale.title ? ` · ${paidSale.title}` : ""}${paidSale.paidAt ? ` · ${new Date(paidSale.paidAt).toLocaleDateString("pt-PT")}` : ""}.`} Usamos este valor, para a venda não contar duas vezes.</p></div> : <>
        <label className="block text-sm">Valor da venda (€)<input autoFocus required inputMode="decimal" aria-label="Valor da venda (€)" value={amount} disabled={busy} onChange={e=>setAmount(e.target.value)} placeholder="Ex.: 1500 ou 1.500,00" className="mt-2 h-12 w-full rounded-md border border-border bg-muted px-3 text-lg tabular-nums" /></label>
        {amountChoices.length > 0 && <div><p className="text-xs text-muted-foreground">Ou escolhe o produto vendido:</p><div className="mt-2 flex flex-wrap gap-2">{amountChoices.map(c => <button key={c.key} type="button" disabled={busy} onClick={() => setAmount(String(c.cents / 100).replace(".", ","))} className={cn("btn-dialog-ghost rounded-full border px-3 py-1.5 text-left text-xs", parseSaleAmount(amount) === c.cents && "ring-2 ring-primary")}><span className="font-semibold tabular-nums">{formatSaleAmount(c.cents)}</span> · {c.label}</button>)}</div></div>}
        </>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setClosing(false)} className="btn-dialog-ghost">Cancelar</Button><Button type="submit" disabled={busy || checkingPaid}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Confirmar venda</Button></div>
      </form>
    </DialogContent></Dialog>
    <Dialog open={losing} onOpenChange={value => { if (!busy) setLosing(value); }}><DialogContent className={cn("admin-shell max-w-md text-foreground", commercial && "commercial-shell sale-dialog-dark")}><DialogTitle>Porque se perdeu?</DialogTitle><DialogDescription>Marcar {lead.nome || "este lead"} como perdido.</DialogDescription>
      <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); const reason = lostReason === "outro" ? lostOther.trim() : lostReason; if (reason.length < 2) return toast.error("Escolhe o motivo."); void run({ status: "perdido", lostReason: reason }); }}>
        <div className="space-y-2">{LOST_REASONS.map(r => <label key={r} className="flex items-center gap-2 text-sm"><input type="radio" name="lost" value={r} checked={lostReason === r} onChange={() => setLostReason(r)} />{r}</label>)}<label className="flex items-center gap-2 text-sm"><input type="radio" name="lost" value="outro" checked={lostReason === "outro"} onChange={() => setLostReason("outro")} />Outro</label></div>
        {lostReason === "outro" && <input autoFocus maxLength={300} value={lostOther} onChange={e => setLostOther(e.target.value)} placeholder="Escreve o motivo" className="h-11 w-full rounded-md border border-border bg-muted px-3 text-sm" />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" className="btn-dialog-ghost" disabled={busy} onClick={() => setLosing(false)}>Cancelar</Button><Button type="submit" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Marcar como perdido</Button></div>
      </form>
    </DialogContent></Dialog>
    {celebration !== null && <SaleCelebration amount={celebration.amount} closer={celebration.closer} strike={bell.strike} isRinging={bell.isRinging} onDismiss={dismissCelebration} />}</>
  );
}

function Settings({ initial, onSaved }: { initial: any; onSaved: () => void }) {
  const save = useServerFn(saveSettings);
  const [slots, setSlots] = useState<string>(((initial?.slots as string[]) ?? []).join(", "));
  const [blocked, setBlocked] = useState<string[]>((initial?.blocked_days as string[]) ?? []);
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    const list = slots.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    if (list.some((s) => !/^\d{2}:\d{2}$/.test(s))) return toast.error("Usa o formato HH:MM, separado por vírgulas.");
    setBusy(true);
    try { await save({ data: { slots: list, blocked_days: blocked } }); toast.success("Horários guardados."); onSaved(); }
    catch { toast.error("Não foi possível guardar."); } finally { setBusy(false); }
  }
  return (
    <div className="max-w-2xl space-y-6">
      <label className="block text-sm">Horários disponíveis (hora de Lisboa)
        <textarea rows={4} value={slots} onChange={(e) => setSlots(e.target.value)} className="mt-2 w-full rounded-lg bg-surface-1 p-3 text-sm ring-1 ring-border" />
      </label>
      <div>
        <p className="text-sm">Dias bloqueados</p>
        <div className="mt-2 flex gap-2">
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="rounded-lg bg-surface-1 px-3 py-2 text-sm ring-1 ring-border" />
          <button onClick={() => day && !blocked.includes(day) && setBlocked([...blocked, day].sort())} className="rounded-lg px-3 py-2 text-sm ring-1 ring-border">Adicionar</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {blocked.map((d) => <button key={d} onClick={() => setBlocked(blocked.filter((x) => x !== d))} className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs ring-1 ring-border">{d} <X className="h-3 w-3" /></button>)}
        </div>
      </div>
      <button disabled={busy} onClick={submit} className="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground">Guardar</button>
    </div>
  );
}

function DaysBadge({ createdAt }: { createdAt: string }) {
  const d = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000));
  const label = d === 0 ? "Hoje" : d === 1 ? "1 dia" : `${d} dias`;
  return <span className={cn("ml-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold", d >= 3 ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}>{label}</span>;
}

function DupBadge({ n }: { n: number }) {
  return <span className="ml-2 inline-block rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">Duplicado · inscreveu-se {n}x</span>;
}

const STAGE_DOT: Record<BoardStage, string> = {
  novo: "bg-muted-foreground/60", em_contato: "bg-[oklch(0.7_0.13_75)]", call_marcada: "bg-[oklch(0.6_0.16_300)]", call_realizada: "bg-[oklch(0.6_0.12_230)]",
  venda: "bg-primary", no_show: "bg-[oklch(0.62_0.17_45)]", sinal: "bg-[oklch(0.6_0.13_160)]", follow_up: "bg-[oklch(0.65_0.12_200)]", perdido: "bg-destructive/70",
};

/** "+ Novo lead": cria um lead à mão (indicação, contacto direto). Entra na coluna Novo lead. */
function NewLeadButton({ onCreated }: { onCreated: () => void }) {
  const createFn = useServerFn(createManualLead);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ nome: "", whatsapp: "", email: "", instagram: "" });
  const field = "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary";
  const valid = f.nome.trim().length >= 2 && /^[+\d][\d\s().-]{5,}$/.test(f.whatsapp.trim()) && (!f.email.trim() || /^\S+@\S+\.\S+$/.test(f.email.trim()));
  async function save() {
    setBusy(true);
    try {
      await createFn({ data: { nome: f.nome.trim(), whatsapp: f.whatsapp.trim(), email: f.email.trim() || null, instagram: f.instagram.trim() || null } });
      toast.success("Lead criado."); setF({ nome: "", whatsapp: "", email: "", instagram: "" }); setOpen(false); onCreated();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível criar o lead."); }
    finally { setBusy(false); }
  }
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}>+ Novo lead</Button>
    <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
      <DialogContent className="commercial-shell max-w-md text-foreground">
        <DialogTitle>Novo lead</DialogTitle>
        <DialogDescription>Para quem chegou por indicação ou contacto direto, sem preencher a aplicação. Fica na coluna Novo lead, com a origem "manual".</DialogDescription>
        <form className="space-y-3 text-sm" onSubmit={e => { e.preventDefault(); if (valid && !busy) void save(); }}>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Nome</span><input className={field} value={f.nome} maxLength={120} autoComplete="off" onChange={e => setF(v => ({ ...v, nome: e.target.value }))} /></label>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">WhatsApp (com indicativo)</span><input className={field} value={f.whatsapp} maxLength={30} inputMode="tel" placeholder="+351 912 345 678" autoComplete="off" onChange={e => setF(v => ({ ...v, whatsapp: e.target.value }))} /></label>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Email (opcional)</span><input className={field} type="email" value={f.email} maxLength={200} autoComplete="off" onChange={e => setF(v => ({ ...v, email: e.target.value }))} /></label>
          <label className="block space-y-1"><span className="text-xs text-muted-foreground">Instagram (opcional)</span><input className={field} value={f.instagram} maxLength={80} autoComplete="off" onChange={e => setF(v => ({ ...v, instagram: e.target.value }))} /></label>
          <div className="flex justify-end gap-2 pt-1"><Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Fechar</Button><Button type="submit" disabled={!valid || busy}>{busy ? "A criar…" : "Criar lead"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}

type Span = "hoje" | "semana" | "mes";
const SPANS: [Span, string][] = [["hoje", "Hoje"], ["semana", "Semana"], ["mes", "Mês"]];

/** Números da equipa no topo do Kanban (Hoje / Semana / Mês), contados a partir dos próprios leads. */
function TeamNumbers({ leads, followUps, own = false }: { leads: Lead[]; followUps: number; own?: boolean }) {
  const [span, setSpan] = useState<Span>("hoje");
  const today = dayKey(new Date());
  const noon = new Date(`${today}T12:00:00Z`);
  const monday = new Date(noon.getTime() - ((noon.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
  const inSpan = (iso?: string | null) => {
    if (!iso) return false;
    const k = dayKey(new Date(iso));
    return span === "hoje" ? k === today : span === "semana" ? k >= monday && k <= today : k.slice(0, 7) === today.slice(0, 7);
  };
  const real = leads.filter(l => l.status !== "incompleto");
  const contacted = real.filter(l => inSpan(l.last_contact_at));
  const held = real.filter(l => l.call_outcome === "realizada" && inSpan(l.call_outcome_at));
  const missed = real.filter(l => l.call_outcome === "faltou" && inSpan(l.call_outcome_at));
  const sold = real.filter(l => l.status === "fechou" && inSpan(l.sale_closed_at));
  // Ligações: cada contacto registado num lead (a equipa toda, ou só os meus para SDR e closer).
  const spanRange = useMemo(() => { const d = periodDays(span === "hoje" ? "today" : span === "semana" ? "week" : "month"); return daysToRange(d.from, d.to)!; }, [span]);
  const statsFn = useServerFn(contactStats);
  const stats = useQuery({ queryKey: ["commercial-contact-stats", spanRange.fromIso, spanRange.toIso], queryFn: () => statsFn({ data: spanRange }), refetchInterval: 60_000 });
  const tiles: [string, string, string][] = [
    ["Leads que entraram", String(real.filter(l => inSpan(l.created_at)).length), ""],
    ["Contactados", String(contacted.length), `${contacted.filter(l => l.contact_outcome === "atendeu").length} atenderam`],
    ["Ligações", stats.data ? String(stats.data.contacts) : "…", stats.data ? `${stats.data.answered} atendidas` : ""],
    ["Calls marcadas", String(real.filter(l => inSpan(l.call_booked_at)).length), ""],
    ["Calls realizadas", String(held.length), `${missed.length} no-show`],
    ["Follow-ups em aberto", String(followUps), "agora no Kanban"],
    ["Vendas", String(sold.length), formatSaleAmount(sold.reduce((t, l) => t + (l.sale_amount_cents ?? 0), 0))],
  ];
  return <section aria-label="Números da equipa" className="rounded-2xl bg-card p-4 ring-1 ring-border">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-semibold">{own ? "Os meus números" : "Números da equipa"} <span className="ml-1.5 text-xs font-normal text-muted-foreground">{own ? "Só os leads que estão contigo. Atualizam quando arrastas um cartão." : "Contam pelo Kanban e atualizam quando arrastas um cartão."}</span></p>
      <div role="tablist" aria-label="Período" className="flex items-center gap-0.5 rounded-lg bg-surface-1 p-0.5 ring-1 ring-border">
        {SPANS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={span === k} onClick={() => setSpan(k)} className={cn("rounded-md px-3 py-1 text-xs font-medium", span === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
      </div>
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      {tiles.map(([label, value, sub]) => <div key={label} className="rounded-xl bg-muted/50 px-3 py-2.5">
        <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 text-xl font-bold tabular-nums">{value}</dd>
        <dd className="h-4 truncate text-[11px] text-muted-foreground">{sub}</dd>
      </div>)}
    </dl>
  </section>;
}

function Kanban({ restrictedCloser = false, leads, dupIds, names, proposals, payments, onOpen, onMoved }: { restrictedCloser?: boolean; leads: Lead[]; dupIds: Set<string>; names: Record<string, string>; proposals: Record<string, LeadProposal>; payments: Record<string, LeadPayment>; onOpen: (l: Lead, action?: "fechou" | "perdido" | "call_marcada") => void; onMoved: () => void }) {
  const upd = useServerFn(updateLead);
  const outcomeFn = useServerFn(setCallOutcome);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // O quadro tem mais colunas do que cabem no ecrã: setas, sombra na borda e uma coluna cortada mostram-no.
  const scroller = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; left: number } | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = scroller.current; if (!el) return;
    const next = { left: el.scrollLeft > 8, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 8 };
    setEdges(prev => prev.left === next.left && prev.right === next.right ? prev : next);
  }, []);
  useEffect(() => {
    measure();
    const el = scroller.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [measure, leads.length]);
  const slide = (dir: 1 | -1) => { const el = scroller.current; if (el) el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.7), behavior: "smooth" }); };
  const now = Date.now();
  const stageOf = (l: Lead) => boardStage(l as PipelineLead, proposals[l.id], payments[l.id]);
  async function drop(stage: BoardStage, id: string) {
    setOver(null);
    const lead = leads.find(l => l.id === id);
    if (!lead || stageOf(lead) === stage) return;
    // Mesmas regras do servidor: closer só regista a call e fecha a venda; sair de "Call marcada" pede o resultado da call.
    const target = stage === "venda" ? "fechou" : stage === "call_realizada" || stage === "no_show" || stage === "sinal" || stage === "follow_up" ? null : stage;
    const problem = target ? statusChangeProblem(lead, target, { restrictedCloser }) : null;
    if (problem && !(target === "call_marcada" && !restrictedCloser)) { toast.error(problem); return; }
    // Call, venda e perda precisam de dados: abrem logo a janela certa (data da call, valor ou motivo).
    if (stage === "call_marcada") return onOpen(lead, "call_marcada");
    if (stage === "venda") return onOpen(lead, "fechou");
    if (stage === "perdido") return onOpen(lead, "perdido");
    // Estas duas colunas enchem-se sozinhas: quando o cliente paga, ou quando lhe é enviado um link.
    if (stage === "sinal") { toast.info("O lead passa para Sinal sozinho quando o cliente paga pelo link do closer."); return; }
    if (stage === "follow_up") { toast.info("Envia o link de pagamento a partir do lead: ele passa para Follow-up sozinho."); onOpen(lead); return; }
    if ((stage === "call_realizada" || stage === "no_show") && !lead.call_booked_at) { toast.error("Este lead ainda não teve call marcada."); return; }
    setBusy(id);
    try {
      if (stage === "call_realizada" || stage === "no_show") await outcomeFn({ data: { id, outcome: stage === "no_show" ? "faltou" : "realizada" } });
      else await upd({ data: { id, status: stage } });
      toast.success(`Movido para ${BOARD_LABEL[stage]}`); onMoved();
    }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível mover."); }
    finally { setBusy(null); }
  }
  const byStage = new Map<BoardStage, Lead[]>(BOARD_STAGES.map(s => [s, []]));
  // Perdidos há mais de 5 dias saem do quadro (continuam na Lista e nos números), para a coluna não encher.
  let oldLost = 0;
  for (const l of leads) {
    const st = stageOf(l);
    if (!st) continue;
    if (st === "perdido" && lostLongAgo(l as { status?: string | null; updated_at?: string | null; created_at?: string | null }, now)) { oldLost++; continue; }
    byStage.get(st)!.push(l);
  }
  const maxCount = Math.max(1, ...[...byStage.values()].map(v => v.length));
  return <div>
    <div className="mb-2 flex items-center justify-end gap-2 text-xs text-muted-foreground">
      <span>{BOARD_STAGES.length} colunas · {edges.right ? "há mais à direita, arrasta para o lado" : edges.left ? "estás no fim do quadro" : "todas à vista"}</span>
      <button type="button" aria-label="Colunas anteriores" disabled={!edges.left} onClick={() => slide(-1)} className="grid h-8 w-8 place-items-center rounded-full bg-card ring-1 ring-border transition hover:text-foreground hover:ring-primary disabled:opacity-40 disabled:hover:ring-border"><ChevronLeft className="h-4 w-4" /></button>
      <button type="button" aria-label="Colunas seguintes" disabled={!edges.right} onClick={() => slide(1)} className={cn("grid h-8 w-8 place-items-center rounded-full ring-1 transition disabled:opacity-40", edges.right ? "bg-primary text-primary-foreground ring-primary hover:opacity-90" : "bg-card ring-border")}><ChevronRight className="h-4 w-4" /></button>
    </div>
    <div className="relative">
    <div ref={scroller} onScroll={measure}
      onMouseDown={e => { if ((e.target as HTMLElement).closest("button")) return; e.preventDefault(); pan.current = { x: e.clientX, left: e.currentTarget.scrollLeft }; }}
      onMouseMove={e => { if (pan.current) e.currentTarget.scrollLeft = pan.current.left - (e.clientX - pan.current.x); }}
      onMouseUp={() => { pan.current = null; }} onMouseLeave={() => { pan.current = null; }}
      onDragOver={e => { const el = e.currentTarget; const r = el.getBoundingClientRect(); if (e.clientX > r.right - 90) el.scrollLeft += 22; else if (e.clientX < r.left + 90) el.scrollLeft -= 22; }}
      className="-mx-4 flex cursor-grab snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 [scrollbar-color:var(--color-border)_transparent] [scrollbar-width:thin] active:cursor-grabbing sm:-mx-5 sm:scroll-px-5 sm:px-5 md:mx-0 md:snap-none md:px-0">
    {BOARD_STAGES.map(stage => {
      const items = byStage.get(stage)!;
      const total = items.reduce((t, l) => t + (dealValueCents(l as PipelineLead, proposals[l.id]) ?? 0), 0);
      const late = items.filter(l => nextAction(l as PipelineLead, proposals[l.id], now).late).length;
      return <section key={stage} aria-label={BOARD_LABEL[stage]} onDragOver={e => { e.preventDefault(); setOver(stage); }} onDragLeave={() => setOver(o => o === stage ? null : o)} onDrop={e => { e.preventDefault(); void drop(stage, e.dataTransfer.getData("text/plain")); }}
        className={cn("flex w-[80vw] max-w-[300px] shrink-0 cursor-default snap-start flex-col rounded-2xl bg-muted/60 p-2.5 ring-1 ring-transparent transition-colors sm:w-[264px] md:max-w-none md:w-[calc((100%-1.5rem)/2.4)] lg:w-[calc((100%-2.25rem)/3.4)] xl:w-[calc((100%-3rem)/4.4)] 2xl:w-[calc((100%-3.75rem)/5.4)]", over === stage && "ring-primary")}>
        <div className="px-1.5 pb-2 pt-1">
          <div className="flex items-center gap-2"><span className={cn("h-2 w-2 rounded-full", STAGE_DOT[stage])} /><h3 className="text-[13px] font-semibold">{BOARD_LABEL[stage]}</h3><span className="ml-auto rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold tabular-nums">{items.length}</span></div>
          <p className="mt-1 text-xs text-muted-foreground">{total > 0 ? formatSaleAmount(total) : "—"}{late > 0 && stage !== "venda" && stage !== "perdido" && <span className="ml-2 font-medium text-destructive">{late} {late === 1 ? "atrasado" : "atrasados"}</span>}</p>
          <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-border"><div className={cn("h-full", STAGE_DOT[stage])} style={{ width: `${(items.length / maxCount) * 100}%` }} /></div>
        </div>
        <div className="flex max-h-[68vh] min-h-24 flex-col gap-2 overflow-y-auto px-0.5 pb-1">
          {items.map(l => {
            const p = proposals[l.id]; const pay = payments[l.id];
            const act = stage === "sinal" && pay ? { label: `Pagou ${formatSaleAmount(pay.amountCents)} a ${dayAndTime(pay.paidAt).slice(0, 5)} · fechar venda`, late: false } : nextAction(l as PipelineLead, p, now);
            const value = stage === "sinal" && pay ? pay.amountCents : dealValueCents(l as PipelineLead, p);
            const idle = idleDays(l as PipelineLead, now);
            // Canto do cartão, como no CRM de referência: a data da call, ou há quanto tempo.
            const callAt = (stage === "call_marcada" && l.call_scheduled_at) ? String(l.call_scheduled_at) : null;
            const callLate = callAt ? Date.parse(callAt) < now : false;
            const last = lastActivityAt(l as PipelineLead);
            return <button key={l.id} draggable onDragStart={e => e.dataTransfer.setData("text/plain", l.id)} onClick={() => onOpen(l)}
            className={cn("cursor-grab rounded-xl bg-card p-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-border transition hover:ring-primary active:cursor-grabbing", busy === l.id && "opacity-50")}>
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">{initials(l.nome)}</span>
              <p className="min-w-0 flex-1 truncate text-[13px] font-semibold">{l.nome ?? "—"}</p>
              {l.classificacao && <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", CLS_STYLE[l.classificacao])}>{l.classificacao}</span>}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-xs"><span className="truncate text-muted-foreground">{leadSource(l as PipelineLead)}</span>{value != null && <span className="shrink-0 font-semibold tabular-nums">{formatSaleAmount(value)}</span>}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">Entrou a {dayAndTime(l.created_at)} · <span className={cn(stage === "novo" && now - Date.parse(l.created_at) > 86_400_000 && "font-semibold text-destructive")}>há {timeAgo(l.created_at, now)}</span></p>
            {((l as any).submission_count ?? 1) > 1 && <p className="mt-1"><DupBadge n={(l as any).submission_count} /></p>}
            {pay && !pay.commercial && <p className="mt-1 text-[11px] font-medium text-[oklch(0.5_0.13_160)]">Comprou {formatSaleAmount(pay.amountCents)} a {dayAndTime(pay.paidAt).slice(0, 5)} · compra direta</p>}
            <p className={cn("mt-2 rounded-md px-2 py-1 text-[11.5px]", act.late ? "bg-destructive/10 font-medium text-destructive" : "bg-muted/70 text-muted-foreground")}>{act.label}</p>
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground"><span className="flex min-w-0 items-center gap-1.5">{l.responsavel_id && <StaffAvatar id={String(l.responsavel_id)} name={l.responsavel} size={18} />}<span className="truncate">{l.responsavel ?? "livre"}</span></span>
              {callAt ? <span className={cn("shrink-0 tabular-nums", callLate && "font-semibold text-destructive")} title="Data da call">{dayAndTime(callAt)}</span>
                : stage !== "venda" && stage !== "perdido" && stage !== "novo" && <span className={cn("shrink-0 tabular-nums", idle >= 3 && "font-semibold text-destructive")} title={`Última atividade: ${dayAndTime(last)}`}>há {timeAgo(last, now)}</span>}
            </div>
            <Attribution lead={l} names={names} />
          </button>; })}
          {stage === "perdido" && oldLost > 0 && <p className="px-1 py-3 text-center text-[11px] text-muted-foreground">Mais {oldLost} {oldLost === 1 ? "perdido" : "perdidos"} há mais de {LOST_VISIBLE_DAYS} dias. Estão na Lista, no estado Perdido.</p>}
          {!items.length && !(stage === "perdido" && oldLost > 0) && <p className="px-1 py-6 text-center text-xs text-muted-foreground">{stage === "sinal" ? "Enche-se quando um cliente paga pelo link do closer" : stage === "follow_up" ? "Enche-se quando envias um link" : "Arrasta leads para aqui"}</p>}
        </div>
      </section>;
    })}
    </div>
    {edges.left && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-10 bg-gradient-to-r from-background to-transparent md:block" />}
    {edges.right && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-16 bg-gradient-to-l from-background to-transparent md:block" />}
    </div>
  </div>;
}

/** Etapas do lead no topo da ficha. */
function StageStepper({ lead }: { lead: Lead }) {
  const steps = ["novo", "em_contato", "call_marcada", "fechou"] as const;
  const lost = lead.status === "perdido";
  const idx = lost ? -1 : Math.max(0, steps.indexOf(lead.status as (typeof steps)[number]));
  return <ol aria-label="Etapa do lead" className="mt-4 grid grid-cols-4 gap-1 pb-4">
    {steps.map((st, i) => <li key={st} aria-current={i === idx ? "step" : undefined} className={cn("truncate px-1 py-1.5 text-center text-[11px] font-medium sm:px-2 sm:text-xs first:rounded-l-lg last:rounded-r-lg", lost ? "bg-destructive/10 text-destructive" : i < idx ? "bg-primary/15 text-primary" : i === idx ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{lost && i === 0 ? "Perdido" : STAGE_LABEL[st]}</li>)}
  </ol>;
}

/** Cartão escuro com a próxima ação sugerida. */
function NextActionCard({ lead, agenda }: { lead: Lead; agenda?: string }) {
  const act = nextAction({ ...(lead as PipelineLead), call_scheduled_at: lead.call_scheduled_at || agenda || null }, null);
  return <div className={cn("rounded-xl p-4", act.late ? "bg-destructive/10 ring-1 ring-destructive/40" : "bg-[#072135] text-white")}>
    <p className={cn("text-xs", act.late ? "text-destructive" : "text-[#D3B78A]")}>Próxima ação</p>
    <p className="mt-1 text-base font-semibold">{act.label}</p>
  </div>;
}
