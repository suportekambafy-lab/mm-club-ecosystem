import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { webinarMonthTotals } from "@/lib/commercial/webinar.functions";
import { saveWebinarGoal } from "@/lib/commercial/webinar-goal.functions";
import { monthlyWindow } from "@/lib/commercial/goal-rules";
import { webinarGoalOptions } from "@/lib/commercial/queries";
import { formatSaleAmount, parseSaleAmount } from "@/lib/aplicacao/sale-rules";
import { MetaHero } from "@/components/commercial/meta-hero";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Faturamento do mês de TODAS as vendas (Comercial + Webinar) e a meta do mês do Webinar, para o banner e a
 * pílula do /webinar. A meta é própria do Webinar (victor, 18/12/2026), diferente da meta do Comercial.
 */
export function useWebinarMonth() {
  const w = monthlyWindow(new Date());
  const month = useQuery({ queryKey: ["webinar-month-totals", w.startIso, w.endIso], queryFn: () => webinarMonthTotals({ data: { fromIso: w.startIso, toIso: w.endIso } }), refetchInterval: 60_000, retry: 1 });
  const goal = useQuery({ ...webinarGoalOptions, retry: 1 });
  return { revenueCents: month.data?.totalCents ?? null, sales: month.data?.sales ?? null, goalCents: goal.data?.goalCents ?? 0, goalLoaded: goal.isSuccess, monthKey: goal.data?.monthKey ?? w.monthKey };
}

/** Banner do topo do Início do /webinar, com o faturamento de todas as vendas e a meta do Webinar (editável). */
export function WebinarMetaHero() {
  const m = useWebinarMonth();
  const [open, setOpen] = useState(false);
  if (m.revenueCents == null) return <section aria-label="Meta do mês" className="h-[236px] animate-pulse rounded-3xl bg-[linear-gradient(135deg,#0b1626_0%,#101f33_60%,#152a44_100%)]" />;
  return <div className="relative">
    <MetaHero revenueCents={m.revenueCents} goalCents={m.goalCents} sales={m.sales} />
    {m.goalLoaded && <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)} className="absolute right-4 top-4 h-8 gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-xs text-white/80 hover:bg-white/15 hover:text-white sm:right-6 sm:top-5">
      <Pencil className="h-3.5 w-3.5" />{m.goalCents > 0 ? "Alterar meta" : "Definir meta"}
    </Button>}
    <WebinarGoalDialog open={open} onOpenChange={setOpen} monthKey={m.monthKey} currentCents={m.goalCents} />
  </div>;
}

function WebinarGoalDialog({ open, onOpenChange, monthKey, currentCents }: { open: boolean; onOpenChange: (v: boolean) => void; monthKey: string; currentCents: number }) {
  const save = useServerFn(saveWebinarGoal);
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const monthLabel = new Date(`${monthKey}-15T12:00:00Z`).toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseSaleAmount(value);
    if (cents == null || cents < 0) { toast.error("Escreve um valor em euros, ex.: 50 000"); return; }
    setSaving(true);
    try {
      await save({ data: { monthKey, goalCents: cents } });
      toast.success("Meta do Webinar guardada");
      await qc.invalidateQueries({ queryKey: ["webinar-goal"] });
      onOpenChange(false);
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erro ao guardar."); } finally { setSaving(false); }
  }
  return <Dialog open={open} onOpenChange={(v) => { if (v) setValue(currentCents > 0 ? String(currentCents / 100) : ""); onOpenChange(v); }}>
    <DialogContent className="sm:max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader>
          <DialogTitle>Meta do Webinar</DialogTitle>
          <DialogDescription className="first-letter:uppercase">{monthLabel}. Conta todas as vendas do mês. A meta do Comercial não muda.</DialogDescription>
        </DialogHeader>
        <label className="block text-sm">Meta de faturamento (€)
          <Input autoFocus inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="50 000" className="mt-1.5" />
        </label>
        <DialogFooter><Button type="submit" disabled={saving}>{saving ? "A guardar…" : "Guardar meta"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

/** Pílula do cabeçalho do /webinar, como a do Comercial, com o faturamento de todas as vendas e a meta do Webinar. */
export function WebinarPill() {
  const m = useWebinarMonth();
  if (m.revenueCents == null || m.goalCents <= 0) return null;
  const percent = Math.floor((m.revenueCents / m.goalCents) * 100);
  const month = new Intl.DateTimeFormat("pt-PT", { month: "long", timeZone: "Europe/Lisbon" }).format(new Date());
  return <Link to="/webinar" aria-label={`Meta de ${month}: ${percent}%`} className="hidden items-center gap-3 rounded-full border border-border bg-card px-4 py-1.5 text-xs transition-colors hover:bg-muted/50 lg:flex">
    <span className="text-muted-foreground">Meta de {month}</span>
    <span className="font-semibold tabular-nums">{formatSaleAmount(m.revenueCents)} <span className="font-normal text-muted-foreground">/ {formatSaleAmount(m.goalCents)}</span></span>
    <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(percent, 100)}%` }} /></span>
    <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold tabular-nums text-primary">{percent}%</span>
  </Link>;
}
