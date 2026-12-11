import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Clock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { closeMyDay, dayCloseStatus } from "@/lib/commercial/day-close.functions";
import { canCloseDay, lisbonDayOf } from "@/lib/commercial/day-close-rules";
import { cn } from "@/lib/utils";

type Row = Awaited<ReturnType<typeof dayCloseStatus>>["rows"][number];
const hour = (iso: string) => new Date(iso).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });
const today = () => lisbonDayOf(new Date());
const yesterday = () => lisbonDayOf(new Date(Date.now() - 86_400_000));
const numbers = (r: Row) => r.role === "sdr"
  ? [`${r.contacts} ${r.contacts === 1 ? "contacto" : "contactos"} (${r.answered} atenderam)`, `${r.booked} ${r.booked === 1 ? "call marcada" : "calls marcadas"}`]
  : [`${r.calls.calls} ${r.calls.calls === 1 ? "call" : "calls"}`, `${r.calls.held} realizadas`, `${r.calls.pending} sem resultado`, `${r.sales} ${r.sales === 1 ? "venda" : "vendas"}`];

/** Fecho do dia da equipa (quem tem acesso total): quem já confirmou o dia e os números de cada um. */
export function DayCloseTeam() {
  const [which, setWhich] = useState<"hoje" | "ontem">("hoje");
  const day = which === "hoje" ? today() : yesterday();
  const fn = useServerFn(dayCloseStatus);
  const q = useQuery({ queryKey: ["commercial-day-close", day], queryFn: () => fn({ data: { day } }), refetchInterval: 60_000 });
  const rows = q.data?.rows ?? [];
  const done = rows.filter(r => r.confirmedAt).length;
  const missing = rows.filter(r => !r.confirmedAt).map(r => r.name.split(" ")[0]);
  const group = (role: "sdr" | "closer", title: string, hint: string) => {
    const list = rows.filter(r => r.role === role);
    return <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <header className="border-b border-border bg-muted/40 px-5 py-3"><h3 className="text-sm font-semibold">{title}</h3><p className="text-xs text-muted-foreground">{hint}</p></header>
      <ul className="divide-y divide-border">
        {list.map(r => <li key={`${r.id}-${r.role}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
          <span className="flex min-w-[180px] flex-1 items-center gap-2.5"><StaffAvatar id={r.id} name={r.name} size={30} /><span className="font-medium">{r.name}</span></span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{numbers(r).map(n => <span key={n} className={cn(/sem resultado/.test(n) && r.calls.pending > 0 && "font-semibold text-destructive")}>{n}</span>)}</span>
          <span className={cn("flex w-[170px] items-center justify-end gap-1.5 text-xs font-medium", r.confirmedAt ? "text-[oklch(0.45_0.12_160)]" : "text-muted-foreground")}>{r.confirmedAt ? <><CheckCircle2 className="h-4 w-4" />Confirmou às {hour(r.confirmedAt)}</> : <><Clock className="h-4 w-4" />Ainda não confirmou</>}</span>
        </li>)}
        {!list.length && <li className="px-5 py-8 text-center text-sm text-muted-foreground">{q.isLoading ? "A carregar…" : q.isError ? "Não foi possível carregar." : "Ninguém com este cargo."}</li>}
      </ul>
    </section>;
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm">{q.data ? <><b>{done} de {rows.length}</b> confirmaram o dia.{missing.length ? ` Falta: ${missing.join(", ")}.` : ""}</> : "…"}</p>
      <div role="tablist" aria-label="Dia" className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1">
        {(["hoje", "ontem"] as const).map(k => <button key={k} type="button" role="tab" aria-selected={which === k} onClick={() => setWhich(k)} className={cn("rounded-lg px-3 py-1.5 text-[13px] font-medium", which === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{k === "hoje" ? "Hoje" : "Ontem"}</button>)}
      </div>
    </div>
    {group("sdr", "SDR", "Contactos registados nos leads e calls marcadas no dia.")}
    {group("closer", "Closers", "Só fecham o dia com todas as calls do dia com resultado.")}
    <p className="text-xs text-muted-foreground">Os contactos contam a partir de 11/12/2026, quando o registo começou. Cada pessoa fecha o dia no seu Início.</p>
  </div>;
}

/** Cartão "Fechar o meu dia" no Início de cada SDR e closer. */
export function MyDayClose({ userId }: { userId: string }) {
  const day = today();
  const qc = useQueryClient();
  const fn = useServerFn(dayCloseStatus);
  const closeFn = useServerFn(closeMyDay);
  const q = useQuery({ queryKey: ["commercial-day-close", day, "me"], queryFn: () => fn({ data: { day } }), refetchInterval: 120_000 });
  const close = useMutation({
    mutationFn: () => closeFn(),
    onSuccess: () => { toast.success("Dia fechado. Bom descanso."); void qc.invalidateQueries({ queryKey: ["commercial-day-close"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Só as minhas linhas: quem tem acesso total recebe a equipa toda do servidor.
  const rows = (q.data?.rows ?? []).filter(r => r.id === userId);
  if (!rows.length) return null;
  const confirmed = rows.find(r => r.confirmedAt)?.confirmedAt ?? null;
  const blocked = rows.map(r => canCloseDay(r.role, r.calls)).find(c => !c.ok) ?? null;
  return <section aria-label="Fecho do dia" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4">
    <div className="min-w-0"><p className="text-sm font-semibold">O meu dia</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{rows.flatMap(numbers).join(" · ")}</p>
      {blocked && !confirmed && <p className="mt-1 text-xs font-medium text-destructive">{blocked.reason}</p>}</div>
    {confirmed ? <span className="flex items-center gap-1.5 text-sm font-medium text-[oklch(0.45_0.12_160)]"><CheckCircle2 className="h-4 w-4" />Dia fechado às {hour(confirmed)}</span>
      : <Button disabled={close.isPending || Boolean(blocked)} onClick={() => close.mutate()}>{close.isPending ? "A fechar…" : "Fechar o meu dia"}</Button>}
  </section>;
}
