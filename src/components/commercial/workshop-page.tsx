import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Search, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneCell } from "@/components/commercial/phone-cell";
import { commercialWorkshopList } from "@/lib/workshop/commercial-list.functions";
import {
  NO_FILTERS, WORKSHOP_PERIODS, filterWorkshopRows, periodRange, sourceKey,
  type WorkshopListFilters, type WorkshopListRow, type WorkshopPeriod, type YesNo,
} from "@/lib/workshop/list-rules";
import { WORKSHOP_INVESTMENTS, WORKSHOP_SEGMENTS, roomOf } from "@/lib/workshop/segments";
import { WORKSHOP_GOALS, lisbonToday, sessionDayMonth } from "@/lib/workshop/session";
import { cn } from "@/lib/utils";

const STEP = 100;
const investmentLabel = (id: string | null) => WORKSHOP_INVESTMENTS.find((i) => i.id === id)?.label ?? "Sem resposta";
const roomLabel = (id: string | null) => WORKSHOP_SEGMENTS.find((s) => s.id === roomOf(id))?.label ?? "";
const goalLabel = (id: string | null) => WORKSHOP_GOALS.find((g) => g.id === id)?.label ?? "—";
const when = (iso: string) => new Date(iso).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** /comercial/workshop: inscritos do workshop para a equipa contactar (victor, 23/12/2026). Só leitura. */
export function CommercialWorkshopPage({ canManage }: { canManage: boolean }) {
  const list = useServerFn(commercialWorkshopList);
  const today = lisbonToday();
  const [period, setPeriod] = useState<WorkshopPeriod>("hoje");
  const [day, setDay] = useState(today);
  const [f, setF] = useState<WorkshopListFilters>(NO_FILTERS);
  const [limit, setLimit] = useState(STEP);
  const range = periodRange(period, today, day);
  const q = useQuery({
    queryKey: ["commercial-workshop", range.from, range.to],
    queryFn: () => list({ data: range }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const loading = q.isLoading || q.isPlaceholderData;
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const shown = useMemo(() => filterWorkshopRows(rows, f), [rows, f]);
  const sources = useMemo(() => {
    const m = new Map<string, string>();
    rows.forEach((r) => { const k = sourceKey(r.utm_source); if (k && !m.has(k)) m.set(k, r.utm_source!.trim()); });
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "pt"));
  }, [rows]);
  const set = <K extends keyof WorkshopListFilters>(k: K, v: WorkshopListFilters[K]) => { setF((p) => ({ ...p, [k]: v })); setLimit(STEP); };
  const filtered = Object.keys(NO_FILTERS).some((k) => f[k as keyof WorkshopListFilters] !== NO_FILTERS[k as keyof WorkshopListFilters]);
  const num = (n: number) => (loading || q.isError ? "–" : n);

  return (
    <div className="commercial-enter space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Workshop</h1>
          <p className="mt-1 text-sm text-muted-foreground">Quem se inscreveu no workshop, em que sala está, se participou e se já pagou.</p>
        </div>
        {canManage && <Button asChild variant="outline"><Link to="/webinar/workshop"><Settings2 />Links e definições</Link></Button>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Sessão" className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1">
          {WORKSHOP_PERIODS.map((p) => (
            <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => { setPeriod(p.id); setLimit(STEP); }}
              className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors", period === p.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{p.label}</button>
          ))}
        </div>
        {period === "dia" && <Input type="date" aria-label="Dia da sessão" value={day} onChange={(e) => { if (e.target.value) { setDay(e.target.value); setLimit(STEP); } }} className="w-44" />}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Inscritos" value={num(shown.length)} />
        <Stat label="Responderam ao orçamento" value={num(shown.filter((r) => r.investment).length)} />
        <Stat label="Participaram" value={num(shown.filter((r) => r.attended_at).length)} />
        <Stat label="Pagaram" value={num(shown.filter((r) => r.paid_at).length)} />
      </div>

      <section className="crm-card">
        <div className="space-y-3 border-b border-border p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={f.search} onChange={(e) => set("search", e.target.value)} placeholder="Procurar por nome, email ou telefone" aria-label="Procurar" className="pl-9" />
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            <Pick label="Sala" value={f.room} onChange={(v) => set("room", v as WorkshopListFilters["room"])}>
              <option value="all">Todas</option>
              {WORKSHOP_SEGMENTS.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.range}</option>)}
            </Pick>
            <Pick label="Orçamento" value={f.answered} onChange={(v) => set("answered", v as YesNo)}>
              <option value="all">Todos</option><option value="yes">Respondeu</option><option value="no">Não respondeu</option>
            </Pick>
            <Pick label="Presença" value={f.attended} onChange={(v) => set("attended", v as YesNo)}>
              <option value="all">Todos</option><option value="yes">Participou</option><option value="no">Não participou</option>
            </Pick>
            <Pick label="Pagamento" value={f.paid} onChange={(v) => set("paid", v as YesNo)}>
              <option value="all">Todos</option><option value="yes">Pagou</option><option value="no">Não pagou</option>
            </Pick>
            <Pick label="Objetivo" value={f.goal} onChange={(v) => set("goal", v)}>
              <option value="all">Todos</option>
              {WORKSHOP_GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              <option value="">Sem objetivo</option>
            </Pick>
            <Pick label="Origem" value={f.source} onChange={(v) => set("source", v)}>
              <option value="all">Todas</option>
              {f.source && f.source !== "all" && !sources.some(([k]) => k === f.source) && <option value={f.source}>{f.source}</option>}
              {sources.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              <option value="">Sem origem</option>
            </Pick>
          </div>
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span aria-live="polite">{q.isError ? "" : loading ? "A carregar…" : filtered ? `${shown.length} de ${rows.length} inscritos` : `${rows.length} ${rows.length === 1 ? "inscrito" : "inscritos"}`}</span>
            {filtered && <Button variant="ghost" size="sm" onClick={() => { setF(NO_FILTERS); setLimit(STEP); }}><X />Limpar filtros</Button>}
          </div>
        </div>

        {q.isError ? (
          <div className="p-8 text-center text-sm">
            <p className="text-muted-foreground">Não foi possível carregar os inscritos.</p>
            <Button variant="outline" className="mt-3" onClick={() => void q.refetch()}>Tentar outra vez</Button>
          </div>
        ) : !loading && !shown.length ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{rows.length ? "Ninguém com estes filtros." : "Ainda não há inscritos nestas datas."}</p>
        ) : (
          <div className={cn("transition-opacity", loading && "opacity-50")}>
            <ul className="divide-y divide-border md:hidden">
              {shown.slice(0, limit).map((r) => (
                <li key={r.id} className="space-y-1.5 p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.full_name}</span><Badges r={r} /></div>
                  <Contact r={r} />
                  <p className="break-all text-muted-foreground">{r.email}</p>
                  <p>{roomLabel(r.investment)} · {investmentLabel(r.investment)}</p>
                  <p className="text-xs text-muted-foreground">Sessão {sessionDayMonth(r.session_date)} {r.session_time} · inscreveu-se {when(r.created_at)}</p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground"><tr>{["Nome", "Telefone", "Sala e orçamento", "Sessão", "Objetivo", "Origem", "Inscrição"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-3">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-border">
                  {shown.slice(0, limit).map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.full_name}</span><Badges r={r} /></div><p className="text-xs text-muted-foreground">{r.email}</p></td>
                      <td className="px-4 py-3"><Contact r={r} /></td>
                      <td className="whitespace-nowrap px-4 py-3"><p>{roomLabel(r.investment)}</p><p className="text-xs text-muted-foreground">{investmentLabel(r.investment)}</p></td>
                      <td className="whitespace-nowrap px-4 py-3">{sessionDayMonth(r.session_date)} {r.session_time}</td>
                      <td className="px-4 py-3">{goalLabel(r.goal)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{[r.utm_source, r.utm_campaign].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{when(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.length > limit && <div className="border-t border-border p-4 text-center"><Button variant="outline" onClick={() => setLimit((n) => n + STEP)}>Mostrar mais ({shown.length - limit})</Button></div>}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="crm-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p></div>;
}

function Pick({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="min-w-0 text-xs text-muted-foreground">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground">{children}</select>
    </label>
  );
}

function Badges({ r }: { r: WorkshopListRow }) {
  return <>
    {r.attended_at && <span title={`Entrou na live ${when(r.attended_at)}`} className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Participou</span>}
    {r.paid_at && <span title={`Pagou ${when(r.paid_at)}`} className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">Pagou</span>}
  </>;
}

function Contact({ r }: { r: WorkshopListRow }) {
  return (
    <span className="inline-flex items-center gap-1">
      <PhoneCell phone={r.phone} />
      <a href={`https://wa.me/${r.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" aria-label={`Abrir WhatsApp de ${r.full_name}`} title="Abrir WhatsApp" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><MessageCircle className="h-4 w-4" /></a>
    </span>
  );
}
