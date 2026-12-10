import { Suspense, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { commercialApplicationsOptions } from "@/lib/commercial/queries";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/comercial/agenda")({
  loader: ({ context }) => { void context.queryClient.prefetchQuery(commercialApplicationsOptions); },
  head: () => ({ meta: [{ title: "Agenda — Comercial MM Club" }, { name: "description", content: "Calls marcadas da equipa comercial, por dia." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: () => <Suspense fallback={<PageSkeleton />}><Agenda /></Suspense>,
  pendingComponent: PageSkeleton,
});

type Call = { id: string; nome?: string | null; responsavel?: string | null; call_scheduled_at: string; call_outcome?: string | null; status: string };
const lisbonDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const hour = (iso: string) => new Date(iso).toLocaleTimeString("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" });
const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const shift = (ymd: string, days: number) => new Date(at(ymd).getTime() + days * 864e5).toISOString().slice(0, 10);

/** Estado de uma call: o resultado registado ou, sem ele, marcada (futura) ou por registar (passada). */
function callState(c: Call, now: number): { label: string; cls: string } {
  if (c.call_outcome === "realizada" || c.status === "fechou") return { label: "Realizada", cls: "bg-primary/15 text-primary" };
  if (c.call_outcome === "faltou") return { label: "Faltou", cls: "bg-destructive/15 text-destructive" };
  if (c.call_outcome === "remarcada") return { label: "Remarcada", cls: "bg-muted text-muted-foreground" };
  return Date.parse(c.call_scheduled_at) < now ? { label: "Por registar", cls: "bg-[oklch(0.95_0.05_60)] text-[oklch(0.45_0.14_50)]" } : { label: "Marcada", cls: "bg-secondary text-secondary-foreground" };
}

function Agenda() {
  const { data } = useSuspenseQuery(commercialApplicationsOptions);
  const [week, setWeek] = useState(0);
  const [who, setWho] = useState("all");
  const now = Date.now();
  const today = lisbonDay(new Date());
  const calls = useMemo(() => (data.leads as unknown as Call[]).filter(l => l.call_scheduled_at), [data.leads]);
  const people = useMemo(() => [...new Set(calls.map(c => c.responsavel).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt")), [calls]);
  const shown = who === "all" ? calls : calls.filter(c => c.responsavel === who);
  const monday = shift(today, -((at(today).getUTCDay() + 6) % 7) + week * 7);
  const days = Array.from({ length: 7 }, (_, i) => shift(monday, i));
  const byDay = (ymd: string) => shown.filter(c => lisbonDay(new Date(c.call_scheduled_at)) === ymd).sort((a, b) => a.call_scheduled_at.localeCompare(b.call_scheduled_at));
  const inWeek = days.flatMap(byDay);
  const done = inWeek.filter(c => c.call_outcome === "realizada" || c.status === "fechou").length;
  const missed = inWeek.filter(c => c.call_outcome === "faltou").length;
  const pending = shown.filter(c => !c.call_outcome && c.status === "call_marcada" && Date.parse(c.call_scheduled_at) < now).length;
  const tiles = [
    ["Calls hoje", String(byDay(today).length)],
    ["Calls na semana", String(inWeek.length)],
    ["Por registar resultado", String(pending)],
    ["Comparecimento na semana", done + missed ? `${Math.round((done / (done + missed)) * 100)}%` : "—"],
  ];
  const range = `${at(days[0]).toLocaleDateString("pt-PT", { day: "numeric", month: "short", timeZone: "UTC" })} – ${at(days[6]).toLocaleDateString("pt-PT", { day: "numeric", month: "short", timeZone: "UTC" })}`;

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Agenda</h1><p className="mt-1 text-sm text-muted-foreground">Calls marcadas no pipeline, por dia.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {people.length > 1 && <select aria-label="Responsável" value={who} onChange={e => setWho(e.target.value)} className="h-9 rounded-xl border border-border bg-card px-3 text-xs"><option value="all">Toda a equipa</option>{people.map(p => <option key={p} value={p}>{p}</option>)}</select>}
        <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Semana anterior" onClick={() => setWeek(w => w - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <button type="button" onClick={() => setWeek(0)} className="min-w-[132px] px-2 text-center text-xs font-medium">{week === 0 ? "Esta semana" : range}</button>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Semana seguinte" onClick={() => setWeek(w => w + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
    </section>
    <section aria-label="Resumo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(([l, v]) => <div key={l} className="rounded-2xl border border-border bg-card p-4"><p className="truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{l}</p><p className="mt-2 text-2xl font-bold tabular-nums">{v}</p></div>)}
    </section>
    <section aria-label="Semana" className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
      {days.map(d => { const list = byDay(d); return <div key={d} className={cn("min-h-28 rounded-2xl border bg-card p-3", d === today ? "border-primary" : "border-border")}>
        <p className="flex items-baseline justify-between text-xs"><span className={cn("font-semibold capitalize", d === today && "text-primary")}>{at(d).toLocaleDateString("pt-PT", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" })}</span><span className="text-muted-foreground">{list.length || ""}</span></p>
        <ul className="mt-2 space-y-2">
          {list.map(c => { const s = callState(c, now); return <li key={c.id}><Link to="/comercial/aplicacoes" search={{ lead: c.id }} className="block rounded-xl border border-border/70 p-2 text-xs transition-colors hover:bg-muted/50">
            <span className="flex items-center justify-between gap-2"><span className="font-semibold tabular-nums">{hour(c.call_scheduled_at)}</span><span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-medium", s.cls)}>{s.label}</span></span>
            <span className="mt-1 block truncate font-medium">{c.nome || "Lead"}</span>
            {c.responsavel && <span className="block truncate text-muted-foreground">{c.responsavel}</span>}
          </Link></li>; })}
          {!list.length && <li className="py-3 text-center text-xs text-muted-foreground">Sem calls</li>}
        </ul>
      </div>; })}
    </section>
  </div>;
}
