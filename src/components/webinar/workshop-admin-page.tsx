import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ExternalLink, Loader2, MessageCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  adminDeleteVipGroup,
  adminSaveVipGroup,
  adminSaveWorkshopSettings,
  adminWorkshopOverview,
} from "@/lib/workshop/workshop.functions";
import { WORKSHOP_GOALS, lisbonToday, sessionDayMonth, workshopSessionFor } from "@/lib/workshop/session";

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
  const saveGroup = useServerFn(adminSaveVipGroup);
  const delGroup = useServerFn(adminDeleteVipGroup);
  const saveSettings = useServerFn(adminSaveWorkshopSettings);
  const next = workshopSessionFor(new Date()).date;
  const [day, setDay] = useState<string>(next);
  const q = useQuery({ queryKey: ["workshop-admin", day], queryFn: () => overview({ data: { sessionDate: day || null } }) });

  const [gDate, setGDate] = useState(next);
  const [gUrl, setGUrl] = useState("");
  const [wa, setWa] = useState<string | null>(null);
  const [seats, setSeats] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["workshop-admin"] });
  const addGroup = useMutation({
    mutationFn: () => saveGroup({ data: { sessionDate: gDate, inviteUrl: gUrl, active: true } }),
    onSuccess: () => { toast.success(`Grupo VIP de ${sessionDayMonth(gDate)} guardado.`); setGUrl(""); setGDate(addDays(gDate, 1)); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggleGroup = useMutation({
    mutationFn: (g: { session_date: string; invite_url: string; active: boolean }) => saveGroup({ data: { sessionDate: g.session_date, inviteUrl: g.invite_url, active: !g.active } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const removeGroup = useMutation({
    mutationFn: (d: string) => delGroup({ data: { sessionDate: d } }),
    onSuccess: refresh,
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
  const today = lisbonToday();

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

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Grupos VIP do WhatsApp</h2>
          <p className="mt-1 text-sm text-muted-foreground">Um link por data de sessão. Quem reserva para esse dia é levado para o grupo 3 segundos depois da confirmação.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Input type="date" value={gDate} onChange={(e) => setGDate(e.target.value)} className="sm:w-44" />
            <Input value={gUrl} onChange={(e) => setGUrl(e.target.value)} placeholder="https://chat.whatsapp.com/…" />
            <Button onClick={() => addGroup.mutate()} disabled={!gUrl || addGroup.isPending}>{addGroup.isPending ? <Loader2 className="animate-spin" /> : "Guardar"}</Button>
          </div>
          <ul className="mt-4 divide-y divide-border text-sm">
            {(q.data?.groups ?? []).map((g) => (
              <li key={g.session_date} className="flex items-center gap-3 py-2.5">
                <span className={`w-14 font-semibold tabular-nums ${g.session_date < today ? "text-muted-foreground" : ""}`}>{sessionDayMonth(g.session_date)}</span>
                <a href={g.invite_url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-primary hover:underline">{g.invite_url.replace("https://", "")}</a>
                <button type="button" onClick={() => toggleGroup.mutate(g)} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${g.active ? "bg-emerald-500/15 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{g.active ? "Ativo" : "Desligado"}</button>
                <button type="button" aria-label="Apagar" onClick={() => removeGroup.mutate(g.session_date)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
            {!q.isLoading && !(q.data?.groups ?? []).length && <li className="py-3 text-muted-foreground">Ainda não há grupos. Sem grupo, a página mostra o botão do WhatsApp privado.</li>}
          </ul>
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

      <section className="rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 className="font-semibold">Reservas {day ? `da sessão de ${sessionDayMonth(day)}` : "(todas, últimas 500)"}</h2>
            <p className="text-sm text-muted-foreground">{q.isLoading ? "A carregar…" : `${rows.length} reserva${rows.length === 1 ? "" : "s"}`}{byGoal.size ? ` · ${WORKSHOP_GOALS.map((g) => `${g.label}: ${byGoal.get(g.id) ?? 0}`).join(" · ")}` : ""}</p>
          </div>
          <div className="flex items-center gap-2">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-44" />
            <Button variant="ghost" onClick={() => setDay("")}>Todas</Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-4 py-2.5">Nome</th><th className="px-4 py-2.5">WhatsApp</th><th className="px-4 py-2.5">Email</th><th className="px-4 py-2.5">Sessão</th><th className="px-4 py-2.5">Objetivo</th><th className="px-4 py-2.5">Origem</th><th className="px-4 py-2.5">Inscrição</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-medium">{r.full_name}</td>
                  <td className="whitespace-nowrap px-4 py-2.5"><a className="text-primary hover:underline" href={`https://wa.me/${r.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{r.phone}</a></td>
                  <td className="px-4 py-2.5">{r.email}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">{sessionDayMonth(r.session_date)} {r.session_time}</td>
                  <td className="px-4 py-2.5">{goalLabel(r.goal)}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{[r.utm_source, r.utm_campaign].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                </tr>
              ))}
              {!q.isLoading && !rows.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Ainda sem reservas.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
