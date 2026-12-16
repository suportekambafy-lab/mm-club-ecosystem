import { useMemo, useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Search } from "lucide-react";
import { workshopCallList } from "@/lib/commercial/workshop-calls.functions";
import { DEFAULT_CALL_FILTERS, callTotals, filterCalls, recentSessions, type CallFilters, type Tri } from "@/lib/commercial/workshop-calls-rules";
import { WORKSHOP_GOALS, sessionDayMonth } from "@/lib/workshop/session";
import { PhoneCell } from "@/components/commercial/phone-cell";
import { Tiles } from "@/components/commercial/sales-board";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { cn } from "@/lib/utils";

/**
 * Lista de chamadas do workshop (pedido do Victor, 16/12/2026): o suporte vê quem participou numa sessão e
 * ainda não pagou, para ligar. Só leitura; a página completa (links, definições, números) é /webinar/workshop.
 */
export const Route = createFileRoute("/_authenticated/comercial/workshop")({
  // Acesso total ou suporte; o servidor confirma.
  beforeLoad: ({ context }) => { const c = context as { isAdmin?: boolean; isSupport?: boolean }; if (!c.isAdmin && !c.isSupport) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Quem participou no workshop e ainda não pagou, para ligar." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WorkshopCalls,
  pendingComponent: PageSkeleton,
});

const WEEKDAY = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const weekday = (iso: string) => WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const goalLabel = (id: string | null) => WORKSHOP_GOALS.find(g => g.id === id)?.label ?? "—";
const FIELD = "h-10 rounded-xl border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TH = "whitespace-nowrap px-3.5 py-3 text-left text-xs font-medium text-muted-foreground first:pl-5 last:pr-5";
const TD = "px-3.5 py-3 first:pl-5 last:pr-5";
const chip = (on: boolean) => cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");
const TRI: [keyof Pick<CallFilters, "attended" | "paid">, string, [Tri, string][]][] = [
  ["attended", "Presença", [["yes", "Participou"], ["no", "Não participou"], ["all", "Presença: todos"]]],
  ["paid", "Pagamento", [["no", "Não pagou"], ["yes", "Pagou"], ["all", "Pagamento: todos"]]],
];

function WorkshopCalls() {
  const sessions = useMemo(() => recentSessions(new Date(), 5), []);
  const [day, setDay] = useState<string>(sessions[0]!);
  const [f, setF] = useState<CallFilters>(DEFAULT_CALL_FILTERS);
  const q = useQuery({ queryKey: ["workshop-calls", day], queryFn: () => workshopCallList({ data: { sessionDate: day || null } }) });
  const rows = q.data?.rows ?? [];
  const totals = useMemo(() => callTotals(rows), [rows]);
  const shown = useMemo(() => filterCalls(rows, f), [rows, f]);
  const n = (v: number) => (q.data ? String(v) : q.isError ? "Erro" : "…");
  return <div className="commercial-enter space-y-5">
    <section>
      <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Workshop</h1>
      <p className="mt-1 text-sm text-muted-foreground">Quem se inscreveu no workshop. Por omissão vês quem participou na live e ainda não pagou, para ligares.</p>
    </section>
    <div className="flex flex-wrap items-center gap-2">
      <div role="tablist" aria-label="Sessão" className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1">
        {sessions.map(s => <button key={s} type="button" role="tab" aria-selected={day === s} onClick={() => setDay(s)} className={chip(day === s)}>{sessionDayMonth(s)} · {weekday(s)}</button>)}
        <button type="button" role="tab" aria-selected={day === ""} onClick={() => setDay("")} className={chip(day === "")}>Todas</button>
      </div>
      <label className="flex items-center gap-2 text-sm text-muted-foreground">Outra sessão<input type="date" aria-label="Outra sessão" value={day} onChange={e => setDay(e.target.value)} className={FIELD} /></label>
    </div>
    <Tiles items={[
      ["Inscritos", n(totals.total), day ? `sessão de ${sessionDayMonth(day)}` : "últimas 500 inscrições"],
      ["Participaram", n(totals.attended), "entraram na live"],
      ["Por ligar", n(totals.toCall), "participaram e não pagaram"],
      ["Já pagaram", n(totals.paid), "depois da inscrição"],
    ]} />
    {q.data && !q.data.hasAttendance && <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">As presenças desta sessão ainda não estão registadas, por isso não dá para saber quem participou. Muda a Presença para "todos" para veres os inscritos.</p>}
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-[170px] flex-1 sm:max-w-[280px]">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input aria-label="Procurar inscrito" placeholder="Procurar por nome, email ou telefone" value={f.q} onChange={e => setF(v => ({ ...v, q: e.target.value }))} className={cn(FIELD, "w-full pl-9")} />
      </label>
      {TRI.map(([key, label, opts]) => <select key={key} aria-label={label} value={f[key]} onChange={e => setF(v => ({ ...v, [key]: e.target.value as Tri }))} className={FIELD}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>)}
      <select aria-label="Objetivo" value={f.goal} onChange={e => setF(v => ({ ...v, goal: e.target.value }))} className={cn(FIELD, "max-w-[220px]")}>
        <option value="all">Objetivo: todos</option>
        {WORKSHOP_GOALS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
        <option value="">Sem objetivo</option>
      </select>
    </div>
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-muted/40"><tr>{["Nome", "Telefone", "Sessão", "Objetivo", "Estado"].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
        <tbody>
          {shown.map(r => <tr key={r.id} className="border-t border-border">
            <td className={cn(TD, "max-w-[260px]")}><p className="truncate font-semibold">{r.name}</p><p className="truncate text-xs text-muted-foreground">{r.email}</p></td>
            <td className={cn(TD, "whitespace-nowrap")}>
              <span className="inline-flex items-center gap-2">
                <PhoneCell phone={r.phone} />
                <a href={`https://wa.me/${r.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" aria-label={`Abrir WhatsApp de ${r.name}`} title="Abrir no WhatsApp" className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><MessageCircle className="h-4 w-4" /></a>
              </span>
            </td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{sessionDayMonth(r.sessionDate)} · {r.sessionTime}</td>
            <td className={cn(TD, "max-w-[200px] truncate")} title={goalLabel(r.goal)}>{goalLabel(r.goal)}</td>
            <td className={cn(TD, "whitespace-nowrap")}>
              <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", r.attendedAt ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>{r.attendedAt ? "Participou" : "Não participou"}</span>
              {r.paid && <span className="ml-1.5 inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">Pagou</span>}
            </td>
          </tr>)}
        </tbody>
      </table>
      {!shown.length && <p className="px-4 py-10 text-center text-sm text-muted-foreground">{q.isLoading ? "A carregar…" : q.isError ? "Não foi possível carregar as inscrições." : rows.length ? "Ninguém com estes filtros." : "Sem inscrições nesta sessão."}</p>}
    </div>
    {q.data && shown.length > 0 && <p className="text-xs text-muted-foreground">A mostrar {shown.length} de {rows.length}.</p>}
  </div>;
}
