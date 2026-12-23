import { useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, Copy, ExternalLink, Loader2, MessageCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  adminDeleteGroupLink,
  adminSaveGroupLink,
  adminSetGroupLinkActive,
  adminSaveWorkshopSettings,
  adminWorkshopOverview,
} from "@/lib/workshop/workshop.functions";
import { WORKSHOP_INVESTMENTS, WORKSHOP_SEGMENTS, roomOf } from "@/lib/workshop/segments";
import { WorkshopDayRooms } from "./workshop-day-rooms";
import { WorkshopSegmentLinks } from "./workshop-segment-links";
import { WORKSHOP_GOALS, dateForTag, lisbonToday, sessionDayMonth, workshopSessionFor } from "@/lib/workshop/session";

const WEEKDAY = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const weekday = (iso: string) => WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const roomLabel = (id: string | null | undefined) => WORKSHOP_SEGMENTS.find((s) => s.id === roomOf(id))?.label ?? "";
const investmentLabel = (id: string | null | undefined) => WORKSHOP_INVESTMENTS.find((i) => i.id === id)?.label ?? "sem resposta";
const goalLabel = (id: string | null) => WORKSHOP_GOALS.find((g) => g.id === id)?.label ?? "—";

function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** /webinar/workshop: reservas do Workshop Marca Milionária, Grupos VIP por data e WhatsApp de reserva. */
export function WorkshopAdminPage() {
  const qc = useQueryClient();
  const overview = useServerFn(adminWorkshopOverview);
  const saveGroup = useServerFn(adminSaveGroupLink);
  const setActive = useServerFn(adminSetGroupLinkActive);
  const delGroup = useServerFn(adminDeleteGroupLink);
  const saveSettings = useServerFn(adminSaveWorkshopSettings);
  const next = workshopSessionFor(new Date()).date;
  const [day, setDay] = useState<string>(next);
  const [att, setAtt] = useState<"all" | "yes" | "no">("all");
  const [pay, setPay] = useState<"all" | "yes" | "no">("all");
  const [goalF, setGoalF] = useState<string>("all");
  const listRef = useRef<HTMLElement>(null);
  const [segF, setSegF] = useState<string>("all");
  const q = useQuery({ queryKey: ["workshop-admin", day], queryFn: () => overview({ data: { sessionDate: day || null } }), placeholderData: keepPreviousData });

  const [gDate, setGDate] = useState(next);
  const [gUrl, setGUrl] = useState("");
  const [gNotes, setGNotes] = useState("");
  const [calOpen, setCalOpen] = useState(false);
  const [toDelete, setToDelete] = useState<{ id: string; tag: string } | null>(null);
  const urlOk = gUrl.trim().startsWith("https://chat.whatsapp.com/") && gUrl.trim().length > 36;
  const [showPast, setShowPast] = useState(false);
  const [wa, setWa] = useState<string | null>(null);
  const [seats, setSeats] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["workshop-admin"] });
  const addGroup = useMutation({
    mutationFn: () => saveGroup({ data: { sessionTag: sessionDayMonth(gDate), inviteUrl: gUrl.trim(), notes: gNotes, active: true } }),
    onSuccess: () => { toast.success(`Link do grupo de ${sessionDayMonth(gDate)} guardado.`); setGUrl(""); setGNotes(""); setGDate(addDays(gDate, 1)); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggleGroup = useMutation({
    mutationFn: (g: { id: string; active: boolean }) => setActive({ data: { id: g.id, active: g.active } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const removeGroup = useMutation({
    mutationFn: (id: string) => delGroup({ data: { id } }),
    onSuccess: () => { toast.success("Link apagado."); setToDelete(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const settingsMut = useMutation({
    mutationFn: () => saveSettings({ data: { whatsappNumber: wa ?? q.data?.settings.whatsappNumber ?? "", seatsPerSession: Number(seats ?? q.data?.settings.seatsPerSession ?? 100) || 100 } }),
    onSuccess: () => { toast.success("Guardado."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = q.data?.reservations ?? [];
  const byGoal = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.goal ?? "", (m.get(r.goal ?? "") ?? 0) + 1));
    return m;
  }, [rows]);
  const attendedCount = useMemo(() => rows.filter((r) => r.attended_at).length, [rows]);
  const paidCount = useMemo(() => rows.filter((r) => r.paid_at).length, [rows]);
  const shown = useMemo(() => rows.filter((r) =>
    (att === "all" || (att === "yes" ? !!r.attended_at : !r.attended_at)) &&
    (pay === "all" || (pay === "yes" ? !!r.paid_at : !r.paid_at)) &&
    (segF === "all" || (segF === "" ? !r.investment : roomOf(r.investment) === segF)) &&
    (goalF === "all" || (r.goal ?? "") === goalF)), [rows, att, pay, goalF, segF]);
  const segCount = (id: string) => rows.filter((r) => (id === "" ? !r.investment : roomOf(r.investment) === id)).length;
  const today = lisbonToday();
  // Da sessão mais próxima (hoje/amanhã) para a mais distante; as que já passaram ficam fechadas em "Ver dias anteriores".
  const { upcoming, past } = useMemo(() => {
    const list = (q.data?.groups ?? []).map((g) => ({ ...g, date: dateForTag(g.session_tag, today) }));
    const upcoming = list.filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const past = list.filter((g) => g.date < today).sort((a, b) => b.date.localeCompare(a.date));
    return { upcoming, past };
  }, [q.data, today]);

  const groupRow = (g: (typeof upcoming)[number]) => (
    <li key={g.id} className={`flex items-center gap-3 py-2 ${g.date < today ? "opacity-55" : ""}`}>
      <div className="w-16 shrink-0 text-center">
        <p className="text-base font-bold tabular-nums leading-none">{g.session_tag}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{g.date === today ? "Hoje" : g.date === addDays(today, 1) ? "Amanhã" : weekday(g.date)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-primary">{g.invite_url.replace("https://", "")}</p>
        {g.notes && <p className="truncate text-xs text-muted-foreground">{g.notes}</p>}
      </div>
      <button type="button" title="Copiar link" aria-label="Copiar link" onClick={() => { void navigator.clipboard.writeText(g.invite_url); toast.success("Link copiado."); }} className="text-muted-foreground hover:text-foreground"><Copy className="h-4 w-4" /></button>
      <a href={g.invite_url} target="_blank" rel="noreferrer" title="Abrir link" aria-label="Abrir link" className="text-muted-foreground hover:text-foreground"><ExternalLink className="h-4 w-4" /></a>
      <Switch checked={g.active} onCheckedChange={(v) => toggleGroup.mutate({ id: g.id, active: v })} aria-label={g.active ? "Desativar link" : "Ativar link"} />
      <button type="button" aria-label="Apagar" onClick={() => setToDelete({ id: g.id, tag: g.session_tag })} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
    </li>
  );

  if (q.data?.tablesMissing) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
        <h1 className="text-xl font-semibold">Workshop</h1>
        <p className="mt-2 text-sm text-muted-foreground">Falta criar as tabelas do workshop na base de dados (migração 0049_workshop_reservations.sql). Depois disso, esta página mostra as reservas e os Grupos VIP.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Workshop Marca Milionária</h1>
          <p className="text-sm text-muted-foreground">Reservas de mmclub.pt/workshop. Sessão todos os dias às 20:30 (Lisboa); inscrições depois das 18:30 vão para o dia seguinte.</p>
        </div>
        <a href="/workshop" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">Abrir a página <ExternalLink className="h-3.5 w-3.5" /></a>
      </div>

      {day && q.data && !q.data.segmentsMissing && (
        <WorkshopDayRooms
          day={day}
          dayName={day === today ? "hoje" : day === addDays(today, 1) ? "amanhã" : weekday(day).toLowerCase()}
          investments={rows.map((r) => r.investment)}
          loading={q.isPlaceholderData}
          seats={q.data.settings.seatsPerSession}
          links={q.data.segmentLinks}
          normalGroupUrl={[...upcoming, ...past].find((g) => g.date === day && g.active)?.invite_url ?? null}
          onPrev={() => setDay(addDays(day, -1))}
          onNext={() => setDay(addDays(day, 1))}
          onShowList={(room) => { setSegF(room); setAtt("all"); setPay("all"); setGoalF("all"); listRef.current?.scrollIntoView({ behavior: "smooth" }); }}
        />
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Links de Grupos WhatsApp</h2>
          <p className="mt-1 text-sm text-muted-foreground">Um link por sessão (DD/MM). Quem reserva para esse dia é levado para o grupo 3 segundos depois da confirmação.</p>
          <div className="mt-4 grid gap-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Popover open={calOpen} onOpenChange={setCalOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="justify-start sm:w-48"><CalendarDays />{sessionDayMonth(gDate)} · {weekday(gDate)}</Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-auto p-0">
                  <Calendar mode="single" selected={new Date(`${gDate}T12:00:00`)} onSelect={(d) => { if (d) { setGDate(toIso(d)); setCalOpen(false); } }} />
                </PopoverContent>
              </Popover>
              <Input value={gUrl} onChange={(e) => setGUrl(e.target.value)} placeholder="https://chat.whatsapp.com/…" aria-invalid={!!gUrl && !urlOk} />
            </div>
            {gUrl && !urlOk && <p className="text-xs text-destructive">O link tem de começar por https://chat.whatsapp.com/</p>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={gNotes} onChange={(e) => setGNotes(e.target.value)} maxLength={300} placeholder="Notas (opcional), ex.: Grupo da sessão de sábado" />
              <Button onClick={() => addGroup.mutate()} disabled={!urlOk || addGroup.isPending}>{addGroup.isPending ? <Loader2 className="animate-spin" /> : "Guardar link"}</Button>
            </div>
            <p className="text-xs text-muted-foreground">Se já existir um link para {sessionDayMonth(gDate)}, é substituído.</p>
          </div>
          <ul className="mt-4 divide-y divide-border text-sm">
            {upcoming.map(groupRow)}
            {!q.isLoading && !upcoming.length && <li className="py-3 text-muted-foreground">Ainda não há links para hoje nem para os próximos dias. Sem link, a confirmação mostra o botão do WhatsApp privado.</li>}
          </ul>
          {past.length > 0 && (
            <div className="mt-2 border-t border-border pt-2">
              <button type="button" aria-expanded={showPast} aria-controls="ws-past-groups" onClick={() => setShowPast((v) => !v)} className="flex min-h-10 w-full items-center justify-between gap-2 text-sm text-muted-foreground hover:text-foreground">
                <span>{showPast ? "Esconder dias anteriores" : `Ver dias anteriores (${past.length})`}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${showPast ? "rotate-180" : ""}`} />
              </button>
              {showPast && <ul id="ws-past-groups" className="max-h-72 divide-y divide-border overflow-y-auto pr-2 text-sm">{past.map(groupRow)}</ul>}
            </div>
          )}
          <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Apagar o link de {toDelete?.tag}?</AlertDialogTitle>
                <AlertDialogDescription>Quem reservar para esse dia deixa de ser levado para o grupo. Se só quiseres pausar, usa o interruptor.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => toDelete && removeGroup.mutate(toDelete.id)}>Apagar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Definições</h2>
          <label className="mt-4 block text-sm">
            <span className="flex items-center gap-1.5 text-muted-foreground"><MessageCircle className="h-4 w-4" /> WhatsApp privado (quando não há Grupo VIP)</span>
            <Input className="mt-1.5" value={wa ?? q.data?.settings.whatsappNumber ?? ""} onChange={(e) => setWa(e.target.value)} placeholder="351912345678 (com indicativo, sem +)" inputMode="tel" />
          </label>
          {!q.isLoading && !(wa ?? q.data?.settings.whatsappNumber) && <p className="mt-1.5 text-xs text-amber-600">Sem número: nos dias sem Grupo VIP não aparece nenhum botão de WhatsApp.</p>}
          <label className="mt-4 block text-sm">
            <span className="text-muted-foreground">Vagas por sessão (para a barra de vagas preenchidas)</span>
            <Input className="mt-1.5 w-40" type="number" min={1} value={seats ?? String(q.data?.settings.seatsPerSession ?? 100)} onChange={(e) => setSeats(e.target.value)} />
          </label>
          <Button className="mt-4" onClick={() => settingsMut.mutate()} disabled={settingsMut.isPending}>Guardar definições</Button>
        </section>
      </div>

      {q.data && <WorkshopSegmentLinks links={q.data.segmentLinks} missing={q.data.segmentsMissing} replayMissing={q.data.replayMissing} checkoutMissing={q.data.checkoutMissing} nextDate={next} onSaved={refresh} />}

      <section ref={listRef} className="scroll-mt-4 rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 className="font-semibold">Reservas {day ? `da sessão de ${sessionDayMonth(day)}` : "(todas, últimas 500)"}</h2>
            <p className="text-sm text-muted-foreground">{q.isLoading || q.isPlaceholderData ? "A carregar…" : `${rows.length} reserva${rows.length === 1 ? "" : "s"} · ${attendedCount} participa${attendedCount === 1 ? "ou" : "ram"} na live · ${paidCount} paga${paidCount === 1 ? "" : "ram"}${shown.length !== rows.length ? ` · a mostrar ${shown.length}` : ""}`}{byGoal.size ? ` · ${WORKSHOP_GOALS.map((g) => `${g.label}: ${byGoal.get(g.id) ?? 0}`).join(" · ")}` : ""}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-44" />
            <Button variant="ghost" onClick={() => setDay("")}>Todas</Button>
            <select value={att} onChange={(e) => setAtt(e.target.value as typeof att)} aria-label="Presença" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option value="all">Presença: todos</option>
              <option value="yes">Participou ({attendedCount})</option>
              <option value="no">Não participou ({rows.length - attendedCount})</option>
            </select>
            <select value={pay} onChange={(e) => setPay(e.target.value as typeof pay)} aria-label="Pagamento" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option value="all">Pagamento: todos</option>
              <option value="yes">Pagou ({paidCount})</option>
              <option value="no">Não pagou ({rows.length - paidCount})</option>
            </select>
            <select value={segF} onChange={(e) => setSegF(e.target.value)} aria-label="Sala" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option value="all">Sala: todas</option>
              {WORKSHOP_SEGMENTS.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.range.charAt(0).toLowerCase() + s.range.slice(1)} ({segCount(s.id)})</option>)}
              <option value="">Sem resposta ({segCount("")})</option>
            </select>
            <select value={goalF} onChange={(e) => setGoalF(e.target.value)} aria-label="Objetivo" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option value="all">Objetivo: todos</option>
              {WORKSHOP_GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              <option value="">Sem objetivo</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-4 py-2.5">Nome</th><th className="px-4 py-2.5">WhatsApp</th><th className="px-4 py-2.5">Email</th><th className="px-4 py-2.5">Sessão</th><th className="px-4 py-2.5">Investimento</th><th className="px-4 py-2.5">Objetivo</th><th className="px-4 py-2.5">Origem</th><th className="px-4 py-2.5">Inscrição</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium">
                    <span>{r.full_name}</span>
                    {r.attended_at && (
                      <span
                        title={`Entrou na live (NovaWebinar) ${new Date(r.attended_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`}
                        className="ml-2 inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                      >Participou</span>
                    )}
                    {r.paid_at && (
                      <span
                        title={`Pagou ${r.paid_cents ? (r.paid_cents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" }) : ""} em ${new Date(r.paid_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`}
                        className="ml-2 inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                      >Pagou</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5"><a className="text-primary hover:underline" href={`https://wa.me/${r.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{r.phone}</a></td>
                  <td className="px-4 py-2.5">{r.email}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">{sessionDayMonth(r.session_date)} {r.session_time}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">{roomLabel(r.investment)} · {investmentLabel(r.investment)}</td>
                  <td className="px-4 py-2.5">{goalLabel(r.goal)}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{[r.utm_source, r.utm_campaign].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                </tr>
              ))}
              {!q.isLoading && !shown.length && <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">{rows.length ? "Ninguém com estes filtros." : "Ainda sem reservas."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
