import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarCheck, CheckCircle2, CircleSlash, Inbox, Link2, MessageSquareText, PhoneCall, Video } from "lucide-react";
import { addLeadNote, listLeadNotes } from "@/lib/aplicacao/aplicacao.functions";
import { listLeadPaymentLinks } from "@/lib/commercial/lead-payment.functions";
import { buildLeadTimeline, formatTimelineWhen, type TimelineKind } from "@/lib/commercial/lead-timeline";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ICON: Record<TimelineKind, { icon: typeof Inbox; tone: string }> = {
  aplicacao: { icon: Inbox, tone: "bg-primary/10 text-primary" },
  contacto: { icon: PhoneCall, tone: "bg-[oklch(0.95_0.04_80)] text-[oklch(0.45_0.1_70)]" },
  call: { icon: CalendarCheck, tone: "bg-[oklch(0.94_0.03_250)] text-[oklch(0.45_0.13_250)]" },
  resultado: { icon: Video, tone: "bg-[oklch(0.94_0.03_250)] text-[oklch(0.45_0.13_250)]" },
  link: { icon: Link2, tone: "bg-[oklch(0.94_0.03_300)] text-[oklch(0.45_0.14_300)]" },
  nota: { icon: MessageSquareText, tone: "bg-muted text-muted-foreground" },
  fecho: { icon: CheckCircle2, tone: "bg-primary text-primary-foreground" },
  perda: { icon: CircleSlash, tone: "bg-destructive/10 text-destructive" },
};

/** Notas e histórico do lead numa só linha do tempo, com a caixa para escrever uma nota nova. */
export function LeadTimeline({ lead }: { lead: Record<string, any> & { id: string; created_at: string } }) {
  const listFn = useServerFn(listLeadNotes);
  const addFn = useServerFn(addLeadNote);
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const notes = useQuery({ queryKey: ["lead-notes", lead.id], queryFn: () => listFn({ data: { leadId: lead.id } }) });
  const links = useQuery({ queryKey: ["lead-payment-links", lead.id], queryFn: () => listLeadPaymentLinks({ data: { leadId: lead.id } }), retry: false });
  const events = buildLeadTimeline(lead, notes.data ?? [], (links.data ?? []).map(l => ({ title: l.title, amountCents: l.amountCents, createdAt: l.createdAt })));

  async function save() {
    if (!text.trim() || saving) return;
    setSaving(true);
    try { await addFn({ data: { leadId: lead.id, body: text } }); setText(""); toast.success("Nota guardada."); void qc.invalidateQueries({ queryKey: ["lead-notes", lead.id] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível guardar a nota."); }
    finally { setSaving(false); }
  }

  return <section aria-label="Histórico do lead" className="crm-card mt-4 p-4">
    <label className="block text-xs font-medium text-muted-foreground">Nova nota
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={2} placeholder="O que aconteceu? Escreve uma nota sobre este lead…" className="mt-1.5 block w-full resize-y rounded-lg bg-muted/50 px-3 py-2 text-sm text-foreground ring-1 ring-border focus:outline-none focus:ring-primary" />
    </label>
    <div className="mt-2 flex justify-end"><Button size="sm" disabled={!text.trim() || saving} onClick={save}>{saving ? "A guardar…" : "Guardar nota"}</Button></div>
    <h3 className="mt-3 text-sm font-semibold">Histórico</h3>
    <ol className="mt-1">
      {notes.isLoading && <li className="my-2 h-10 animate-pulse rounded bg-muted" />}
      {events.map((e, i) => { const { icon: Icon, tone } = ICON[e.kind]; return <li key={`${e.kind}-${e.at}-${i}`} className="relative grid grid-cols-[28px_minmax(0,1fr)_auto] gap-3 py-2.5">
        {i < events.length - 1 && <span aria-hidden="true" className="absolute left-[13.5px] top-9 bottom-[-6px] w-px bg-border" />}
        <span className={cn("relative grid h-7 w-7 place-items-center rounded-full", tone)}><Icon className="h-3.5 w-3.5" /></span>
        <div className="min-w-0"><p className={cn("text-sm", e.kind === "nota" ? "whitespace-pre-wrap" : "font-medium")}>{e.title}</p>{e.detail && <p className="mt-0.5 text-xs text-muted-foreground">{e.detail}</p>}</div>
        <time dateTime={e.at} className="whitespace-nowrap pt-0.5 text-[11px] text-muted-foreground">{formatTimelineWhen(e.at)}</time>
      </li>; })}
    </ol>
  </section>;
}
