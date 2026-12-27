import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ExternalLink, Mail, MessageCircle, Minus, NotebookPen, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { SERVICE_LABEL, STORE_PHASES, COLUMNS, newStep, patchStep, withSteps, type DeliveryStep, type DeliveryView } from "@/lib/commercial/delivery-rules";
import { toInternationalPhone } from "@/lib/commercial/phone-display";
import { cn } from "@/lib/utils";
import { PaidLabel, ProgressBar, type ChangeDelivery } from "./deliveries-page";

const stamp = () => new Date().toISOString();

/** Texto que se guarda ao sair do campo, e também se a ficha fechar com o campo ainda aberto. */
function useCommit(value: string, onCommit: (v: string) => void) {
  const [text, setText] = useState(value);
  const live = useRef({ text, value, onCommit });
  live.current = { text, value, onCommit };
  const commit = () => { const { text: t, value: v, onCommit: save } = live.current; if (t !== v) save(t); };
  useEffect(() => { setText(value); }, [value]);
  useEffect(() => commit, []);
  return { text, setText, commit };
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Ficha de uma entrega: passo a passo da loja, ou as sessões da mentoria. */
export function DeliverySheet({ d, onClose, onChange }: { d: DeliveryView; onClose: () => void; onChange: ChangeDelivery }) {
  const mentoring = d.service === "mentoria";
  const phone = toInternationalPhone(d.phone)?.e164;
  const set = (patch: Partial<DeliveryView>) => onChange(d.id, (x) => ({ ...x, ...patch }));
  const steps = (change: (list: DeliveryStep[]) => DeliveryStep[]) => onChange(d.id, (x) => withSteps(x, change(x.steps), stamp()));
  const step = (id: string, patch: Partial<DeliveryStep>) => onChange(d.id, (x) => patchStep(x, id, patch, stamp()));
  const lastFree = [...d.steps].reverse().find((s) => !s.doneAt && !s.at && !s.notes);
  const link = useCommit(d.link, (v) => set({ link: v.trim() }));
  const notes = useCommit(d.notes, (v) => set({ notes: v }));
  const href = /^https?:\/\//i.test(d.link) ? d.link : d.link ? `https://${d.link}` : null;
  const dismiss = () => {
    set({ dismissedAt: stamp() });
    onClose();
    toast(`${d.name} saiu das entregas`, { action: { label: "Anular", onClick: () => onChange(d.id, (x) => ({ ...x, dismissedAt: null })) } });
  };
  const row = (s: DeliveryStep) => <StepRow key={s.id} s={s} index={mentoring ? d.steps.indexOf(s) + 1 : null} onPatch={(p) => step(s.id, p)} onRemove={d.steps.length > 1 ? () => steps((l) => l.filter((x) => x.id !== s.id)) : null} />;

  return <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
    <SheetContent onOpenAutoFocus={(e) => e.preventDefault()} className="admin-shell commercial-shell w-full overflow-y-auto bg-background p-5 text-foreground sm:max-w-xl sm:p-6">
      <SheetTitle className="pr-8 text-xl">{d.name}</SheetTitle>
      <SheetDescription className="mt-1">{SERVICE_LABEL[d.service]} · comprou a {new Date(d.boughtAt).toLocaleDateString("pt-PT")}{d.sales.length > 0 && " · "}<PaidLabel sales={d.sales} /></SheetDescription>
      <div className="mt-3 flex flex-wrap gap-2">
        {phone && <Button asChild size="sm" variant="outline"><a href={`https://wa.me/${phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>}
        {d.email && <Button asChild size="sm" variant="outline"><a href={`mailto:${d.email}`}><Mail /> {d.email}</a></Button>}
      </div>
      <div className="mt-5"><ProgressBar d={d} /></div>

      <div className="mt-6">
        {mentoring ? <>
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">Sessões</h3>
            <div className="flex items-center gap-1.5">
              <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Tirar uma sessão" disabled={!lastFree || d.steps.length <= 1} onClick={() => steps((l) => l.filter((x) => x.id !== lastFree!.id))}><Minus /></Button>
              <span className="w-8 text-center text-sm font-medium tabular-nums">{d.steps.length}</span>
              <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Juntar uma sessão" onClick={() => steps((l) => [...l, newStep("mentoria", l.length)])}><Plus /></Button>
            </div>
          </div>
          <ul className="mt-2 divide-y divide-border/70">{d.steps.map(row)}</ul>
        </> : <>
          {STORE_PHASES.map((p) => { const list = d.steps.filter((s) => (s.phase ?? "construcao") === p); return list.length > 0 && <div key={p} className="mb-4">
            <h3 className="font-semibold">{COLUMNS.loja.find((c) => c.key === p)!.label}</h3>
            <ul className="mt-1 divide-y divide-border/70">{list.map(row)}</ul>
          </div>; })}
          <Button size="sm" variant="ghost" onClick={() => steps((l) => [...l, newStep("loja", l.length)])}><Plus /> Juntar um passo em construção</Button>
        </>}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">{mentoring ? "Fim da mentoria" : "Prazo de entrega"}
          <Input type="date" className="mt-1.5" value={d.dueOn ?? ""} onChange={(e) => set({ dueOn: e.target.value || null })} /></label>
        <div className="text-sm font-medium"><label htmlFor="entrega-link">{mentoring ? "Link das sessões" : "Link da loja"}</label>
          <div className="mt-1.5 flex gap-2"><Input id="entrega-link" inputMode="url" maxLength={500} placeholder={mentoring ? "Zoom, Meet…" : "minhaloja.com"} value={link.text} onChange={(e) => link.setText(e.target.value)} onBlur={link.commit} />
            {href && <Button asChild size="icon" variant="outline" className="shrink-0"><a href={href} target="_blank" rel="noreferrer" aria-label="Abrir o link"><ExternalLink /></a></Button>}</div></div>
      </div>
      <div className="mt-4 text-sm font-medium"><label htmlFor="entrega-notas">Notas</label>
        <Textarea id="entrega-notas" className="mt-1.5 min-h-24 font-normal" maxLength={8000} placeholder="O que combinaste com o cliente, preferências, pedidos…" value={notes.text} onChange={(e) => notes.setText(e.target.value)} onBlur={notes.commit} /></div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        {d.deliveredAt
          ? <Button variant="outline" onClick={() => set({ deliveredAt: null, startedAt: d.startedAt ?? stamp() })}>Reabrir</Button>
          : <Button onClick={() => { set({ deliveredAt: stamp(), startedAt: d.startedAt ?? stamp() }); onClose(); toast.success(mentoring ? "Mentoria concluída" : "Loja entregue"); }}><Check /> {mentoring ? "Mentoria concluída" : "Já foi entregue"}</Button>}
        <Button variant="ghost" className="text-muted-foreground" onClick={dismiss}>Não é uma entrega</Button>
      </div>
    </SheetContent>
  </Sheet>;
}

function StepRow({ s, index, onPatch, onRemove }: { s: DeliveryStep; index: number | null; onPatch: (p: Partial<DeliveryStep>) => void; onRemove: (() => void) | null }) {
  const [openNotes, setOpenNotes] = useState(false);
  const title = useCommit(s.title, (v) => { if (v.trim()) onPatch({ title: v.trim() }); });
  const notes = useCommit(s.notes, (v) => onPatch({ notes: v }));
  const showNotes = openNotes || Boolean(s.notes);
  return <li className="py-2.5">
    <div className="flex items-center gap-1.5">
      <button type="button" role="checkbox" aria-checked={Boolean(s.doneAt)} aria-label={`${s.title}: feito`} onClick={() => onPatch({ doneAt: s.doneAt ? null : stamp() })} className="-m-1.5 shrink-0 p-1.5">
        <span className={cn("grid h-6 w-6 place-items-center rounded-full border-2 transition-colors", s.doneAt ? "border-primary bg-primary" : "border-muted-foreground/50 hover:border-primary")}>{s.doneAt && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
      </button>
      {index !== null && <span className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{index}.</span>}
      <TitleField label={index !== null ? `Tema da sessão ${index}` : "Nome do passo"} done={Boolean(s.doneAt)} value={title.text} onChange={title.setText} onBlur={() => { if (!title.text.trim()) title.setText(s.title); else title.commit(); }} />
      <Button size="icon" variant="ghost" className={cn("h-9 w-9 shrink-0", showNotes ? "text-primary" : "text-muted-foreground")} aria-label={`Notas de ${s.title}`} aria-expanded={showNotes} onClick={() => setOpenNotes((v) => !v)}><NotebookPen /></Button>
      {onRemove && <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Apagar ${s.title}`} onClick={onRemove}><Trash2 /></Button>}
    </div>
    {(index !== null || showNotes) && <div className="ml-9 mt-1.5 space-y-2">
      {index !== null && <DateTimeField label={`Dia e hora da sessão ${index}`} value={s.at} onCommit={(at) => onPatch({ at })} />}
      {showNotes && <Textarea aria-label={`Notas de ${s.title}`} className="min-h-16" maxLength={4000} placeholder={index !== null ? "O que ficou combinado e a tarefa até à próxima" : "Notas deste passo"} value={notes.text} onChange={(e) => notes.setText(e.target.value)} onBlur={notes.commit} />}
    </div>}
  </li>;
}

/** Título editável que quebra a linha quando não cabe. */
function TitleField({ label, value, done, onChange, onBlur }: { label: string; value: string; done: boolean; onChange: (v: string) => void; onBlur: () => void }) {
  return <textarea aria-label={label} rows={1} maxLength={160} value={value} onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))} onBlur={onBlur} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
    className={cn("min-w-0 flex-1 resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm leading-snug [field-sizing:content] hover:border-border focus:border-ring focus:outline-none", done && "text-muted-foreground")} />;
}

function DateTimeField({ label, value, onCommit }: { label: string; value: string | null; onCommit: (iso: string | null) => void }) {
  const [text, setText] = useState(toLocalInput(value));
  useEffect(() => { setText(toLocalInput(value)); }, [value]);
  return <Input type="datetime-local" aria-label={label} className="h-9 w-fit max-w-full" value={text} onChange={(e) => {
    const v = e.target.value;
    setText(v);
    if (!v) { if (value) onCommit(null); return; }
    // Enquanto se escreve o ano à mão, o campo passa por anos como 0002: só se guarda uma data completa.
    const d = new Date(v);
    if (d.getFullYear() >= 2024 && d.getFullYear() < 2100) onCommit(d.toISOString());
  }} />;
}
