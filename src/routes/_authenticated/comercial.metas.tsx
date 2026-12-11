import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getCommercialGoals, saveCommercialGoals } from "@/lib/commercial/goal.functions";
import { goalsAndRecords } from "@/lib/commercial/crm.functions";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { monthlyWindow } from "@/lib/commercial/goal-rules";
import { parseSaleAmount } from "@/lib/aplicacao/sale-rules";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial/metas")({
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "description", content: "Definir metas mensais e diárias da equipa comercial." }, { property: "og:title", content: "Comercial MM Club" }, { property: "og:description", content: "Metas de faturamento, calls e fechos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: GoalsPage,
  pendingComponent: PageSkeleton,
});

function GoalsPage() {
  const [monthKey, setMonthKey] = useState(() => monthlyWindow(new Date()).monthKey);
  const get = useServerFn(getCommercialGoals); const save = useServerFn(saveCommercialGoals);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["commercial-goals", monthKey], queryFn: () => get({ data: { monthKey } }) });
  const rec = useQuery({ queryKey: ["commercial-records", monthKey], queryFn: () => goalsAndRecords({ data: { monthKey } }), refetchInterval: 120_000 });
  const [revenue, setRevenue] = useState(""); const [calls, setCalls] = useState(""); const [closes, setCloses] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) { setRevenue(String(data.revenueGoalCents / 100)); setCalls(String(data.sdrDailyCalls)); setCloses(String(data.closerDailyCloses)); } }, [data]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseSaleAmount(revenue);
    const c = Number(calls), f = Number(closes);
    if (cents == null || !Number.isInteger(c) || !Number.isInteger(f) || c < 0 || f < 0) { toast.error("Verifica os valores."); return; }
    setSaving(true);
    try {
      await save({ data: { monthKey, revenueGoalCents: cents, sdrDailyCalls: c, closerDailyCloses: f } });
      toast.success("Metas guardadas");
      qc.invalidateQueries({ queryKey: ["commercial-goals"] }); qc.invalidateQueries({ queryKey: ["commercial-records"] }); qc.invalidateQueries({ queryKey: ["commercial-monthly-goal"] }); qc.invalidateQueries({ queryKey: ["commercial-daily-goals"] });
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erro ao guardar."); } finally { setSaving(false); }
  }
  const field = "mt-2 w-full rounded-xl bg-surface-1 px-4 py-3 text-sm ring-1 ring-border focus:outline-none focus:ring-primary";
  const r = rec.data;
  const thisMonth = monthlyWindow(new Date()).monthKey;
  const shift = (n: number) => { const [y, m] = monthKey.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 15)); setMonthKey(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`); };
  const monthLabel = new Date(`${monthKey}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  const tiers = r?.month.tiers ?? [];
  const inPlay = tiers.findIndex(t => (r?.month.grossCents ?? 0) < t);
  const GROUPS = [["company", "Empresa"], ["closers", "Closers"], ["sdrs", "SDR"]] as const;
  const loadingText = <p className="py-6 text-center text-sm text-muted-foreground">{rec.isError ? "Não foi possível carregar." : "A carregar…"}</p>;

  return <div className="commercial-enter space-y-6">
    <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Metas e recordes</h1><p className="mt-1 text-sm text-muted-foreground">Calculados a partir das vendas do Comercial e das calls marcadas no pipeline.</p></div>
      <div className="flex w-fit items-center gap-1 rounded-xl border border-border bg-card p-1">
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Mês anterior" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="min-w-[132px] px-2 text-center text-xs font-medium first-letter:uppercase">{monthLabel}</span>
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Mês seguinte" disabled={monthKey >= thisMonth} onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </section>

    <section aria-label="Metas do mês" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[15px] font-semibold">Metas de {monthLabel}</h2><p className="text-sm text-muted-foreground">Faturado no mês: <span className="font-semibold text-foreground tabular-nums">{r ? formatSaleAmount(r.month.grossCents) : "…"}</span>{r ? ` · ${r.month.sales} ${r.month.sales === 1 ? "venda" : "vendas"}` : ""}</p></div>
      {!r ? loadingText : <ul className="mt-4 space-y-3">
        {tiers.map((t, i) => { const pct = Math.min(100, Math.floor((r.month.grossCents / t) * 100)); const done = r.month.grossCents >= t; return <li key={t}>
          <div className="flex items-baseline justify-between gap-3 text-sm"><span><span className="font-semibold">{i + 1}ª meta</span> <span className="tabular-nums">{formatSaleAmount(t)}</span>{i === 0 && <span className="ml-2 text-xs text-muted-foreground">base</span>}{i === inPlay && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">em jogo</span>}{done && <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">batida</span>}</span><span className="font-semibold tabular-nums">{pct}%</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${i + 1}ª meta`}><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
        </li>; })}
        {!tiers.length && <li className="text-sm text-muted-foreground">Sem meta definida para este mês.</li>}
      </ul>}
    </section>

    <section aria-label="Ranking do mês" className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold">Ranking de closers</h2><p className="mt-0.5 text-xs text-muted-foreground">Por faturamento bruto no mês.</p>
        {!r ? loadingText : <ol className="mt-3 space-y-2">
          {r.closers.map((c, i) => <li key={c.id} className={`flex items-center gap-3 rounded-xl border p-3 ${i === 0 ? "border-primary/50 bg-primary/[0.06]" : "border-border"}`}>
            <span className={`w-6 text-center text-sm font-bold tabular-nums ${i === 0 ? "text-primary" : "text-muted-foreground"}`}>{i + 1}</span>
            <StaffAvatar id={c.id} name={c.name} size={i === 0 ? 40 : 32} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{c.name}</span><span className="block text-xs text-muted-foreground">{c.sales} {c.sales === 1 ? "venda" : "vendas"} · ticket {formatSaleAmount(Math.round(c.cents / c.sales))}</span></span>
            <span className={`font-semibold tabular-nums ${i === 0 ? "text-lg" : "text-sm"}`}>{formatSaleAmount(c.cents)}</span>
          </li>)}
          {!r.closers.length && <li className="py-6 text-center text-sm text-muted-foreground">Ainda sem vendas atribuídas neste mês.</li>}
        </ol>}
      </div>
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold">Ranking de SDR</h2><p className="mt-0.5 text-xs text-muted-foreground">Pelas vendas das calls que marcaram; depois pelas calls marcadas.</p>
        {!r ? loadingText : <ol className="mt-3 space-y-2">
          {r.sdrs.map((c, i) => <li key={c.id} className={`flex items-center gap-3 rounded-xl border p-3 ${i === 0 ? "border-primary/50 bg-primary/[0.06]" : "border-border"}`}>
            <span className={`w-6 text-center text-sm font-bold tabular-nums ${i === 0 ? "text-primary" : "text-muted-foreground"}`}>{i + 1}</span>
            <StaffAvatar id={c.id} name={c.name} size={i === 0 ? 40 : 32} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{c.name}</span><span className="block text-xs text-muted-foreground">{c.calls} {c.calls === 1 ? "call marcada" : "calls marcadas"} · {c.sales} {c.sales === 1 ? "venda" : "vendas"}</span></span>
            <span className={`font-semibold tabular-nums ${i === 0 ? "text-lg" : "text-sm"}`}>{formatSaleAmount(c.cents)}</span>
          </li>)}
          {!r.sdrs.length && <li className="py-6 text-center text-sm text-muted-foreground">Ainda sem calls marcadas neste mês.</li>}
        </ol>}
      </div>
    </section>

    <section aria-label="Recordes a bater">
      <h2 className="text-[15px] font-semibold">Recordes a bater</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">O melhor número de sempre em cada métrica. Quem bater primeiro fica com o recorde.</p>
      {!r ? loadingText : GROUPS.map(([key, title]) => <div key={key} className="mt-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {r.records[key].map(x => <div key={x.title} className="rounded-2xl border border-border bg-card p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-primary"><Trophy className="h-3.5 w-3.5" />Recorde</p>
            <p className="mt-1.5 text-sm font-medium">{x.title}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{x.best ? (x.kind === "money" ? formatSaleAmount(x.best.value) : x.best.count) : "—"}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{x.best ? [x.best.name ?? (key === "company" ? null : "Sem vendedor"), period(x.best.period), x.detail, x.kind === "money" && x.best.count > 1 ? `${x.best.count} vendas` : null].filter(Boolean).join(" · ") : "Ainda por estabelecer"}</p>
          </div>)}
        </div>
      </div>)}
    </section>

    <section aria-label="Gerir metas" className="max-w-xl">
      <h2 className="text-[15px] font-semibold">Gerir metas</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">A meta de faturamento é a 1ª meta do mês; a 2ª e a 3ª são 20 % e 50 % acima (10 000 € → 12 000 € → 15 000 €). Só tu vês esta página.</p>
      {isLoading ? <PageSkeleton /> : <form onSubmit={submit} className="card-soft mt-3 space-y-5 bg-card p-6">
        <label className="block text-sm">Mês<input type="month" value={monthKey} onChange={e => e.target.value && setMonthKey(e.target.value)} className={field} /></label>
        <label className="block text-sm">1ª meta de faturamento do mês (€)<input inputMode="decimal" value={revenue} onChange={e => setRevenue(e.target.value)} className={field} /></label>
        <label className="block text-sm">SDR · calls marcadas por dia<input type="number" min={0} value={calls} onChange={e => setCalls(e.target.value)} className={field} /></label>
        <label className="block text-sm">Closer · fechos por dia<input type="number" min={0} value={closes} onChange={e => setCloses(e.target.value)} className={field} /></label>
        <Button type="submit" disabled={saving} className="h-11 w-full">{saving ? "A guardar…" : "Guardar metas"}</Button>
      </form>}
    </section>
  </div>;
}

/** "2026-12" → "dezembro de 2026"; "2026-12-10" → "10/12/2026". */
function period(key: string) {
  if (key.length === 7) return new Date(`${key}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}
