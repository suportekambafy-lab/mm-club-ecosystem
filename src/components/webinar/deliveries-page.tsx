import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Check, GraduationCap, Plus, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listDeliveries, saveDelivery } from "@/lib/commercial/delivery.functions";
import {
  COLUMNS, DELIVERY_SERVICES, SERVICE_LABEL, agenda, columnOf, isLate, nextStep, paidOf, patchStep, progressOf,
  type Delivery, type DeliverySale, type DeliveryService, type DeliveryView,
} from "@/lib/commercial/delivery-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { shortDay } from "@/lib/commercial/period-range";
import { cn } from "@/lib/utils";
import { AddDeliveryDialog } from "./delivery-add-dialog";
import { DeliverySheet } from "./delivery-sheet";

type Data = Awaited<ReturnType<typeof listDeliveries>>;
export type ChangeDelivery = (id: string, change: (d: DeliveryView) => DeliveryView) => void;
const KEY = ["webinar-deliveries"];
const DONE_SHOWN = 6;

/** Entregas de Loja pronta e Mentoria individual, só para o fundador (pedido do victor, 27/12/2026). */
export function DeliveriesPage() {
  const qc = useQueryClient();
  // Gravações em fila: cada uma parte da versão que a anterior deixou.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const q = useQuery({ queryKey: KEY, queryFn: () => listDeliveries(), staleTime: 60_000, refetchOnWindowFocus: () => pending.current === 0, refetchInterval: () => (pending.current ? false : 5 * 60_000) });

  const update = (id: string, change: (d: DeliveryView) => DeliveryView) =>
    qc.setQueryData<Data>(KEY, (old) => old && { ...old, deliveries: old.deliveries.map((d) => (d.id === id ? change(d) : d)) });
  const persist = (id: string) => {
    pending.current += 1;
    queue.current = queue.current.then(async () => {
      const view = qc.getQueryData<Data>(KEY)?.deliveries.find((d) => d.id === id);
      if (!view) return;
      const { rev, sales: _sales, ...delivery } = view;
      const saved = await saveDelivery({ data: { rev, delivery } });
      update(id, (d) => ({ ...d, rev: saved.rev }));
    }).catch((e: Error) => {
      toast.error(e.message || "Não foi possível guardar.");
      void qc.invalidateQueries({ queryKey: KEY });
    }).finally(() => { pending.current -= 1; });
  };
  const onChange: ChangeDelivery = (id, change) => { void qc.cancelQueries({ queryKey: KEY }); update(id, change); persist(id); };
  const onAdd = (d: DeliveryView) => {
    void qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData<Data>(KEY, (old) => old && { ...old, deliveries: [...old.deliveries, d] });
    persist(d.id);
  };

  if (!q.data) return <div className="py-16 text-center text-sm text-muted-foreground">
    {q.isError ? <><p>Não foi possível carregar as entregas.</p><Button variant="outline" className="mt-4" onClick={() => void q.refetch()}>Tentar outra vez</Button></> : "A carregar as entregas…"}
  </div>;
  return <DeliveriesBoard deliveries={q.data.deliveries} sales={q.data.sales} onChange={onChange} onAdd={onAdd} />;
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysSince = (iso: string, now: Date) => Math.max(0, Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000));
const ago = (n: number) => (n === 0 ? "hoje" : n === 1 ? "ontem" : `há ${n} dias`);
export const whenLabel = (iso: string) => new Date(iso).toLocaleString("pt-PT", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function DeliveriesBoard({ deliveries, sales, onChange, onAdd }: { deliveries: DeliveryView[]; sales: DeliverySale[]; onChange: ChangeDelivery; onAdd: (d: DeliveryView) => void }) {
  const [service, setService] = useState<DeliveryService>("loja");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [allDone, setAllDone] = useState(false);
  const now = new Date();
  const list = useMemo(() => deliveries.filter((d) => !d.dismissedAt), [deliveries]);
  const next = agenda(list, now);
  const open = list.find((d) => d.id === openId) ?? null;
  const active = (s: DeliveryService) => list.filter((d) => d.service === s && !d.deliveredAt);
  const mine = list.filter((d) => d.service === service);
  const show = (d: { id: string; service: DeliveryService }) => { setService(d.service); setOpenId(d.id); };

  return <div className="commercial-enter space-y-5">
    <section className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Entregas</h1>
      <Button onClick={() => setAdding(true)}><Plus /> Nova entrega</Button>
    </section>

    <section className="crm-card p-4 sm:p-5" aria-label="Próximos 7 dias">
      <h2 className="flex items-center gap-2 font-semibold"><CalendarClock className="h-4 w-4 text-primary" /> Próximos 7 dias</h2>
      {next.length ? <ul className="mt-2 divide-y divide-border/60">
        {next.map((a) => <li key={a.key}><button type="button" onClick={() => show({ id: a.deliveryId, service: a.service })} className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-left text-sm hover:text-primary">
          <span className={cn("w-44 shrink-0 tabular-nums", a.late ? "font-medium text-destructive" : "text-muted-foreground")}>{a.allDay ? shortDay(a.at.slice(0, 10)) : whenLabel(a.at)}{a.late && " · atrasado"}</span>
          <span className="font-medium">{a.name}</span><span className="text-muted-foreground">{a.what}</span>
        </button></li>)}
      </ul> : <p className="mt-1.5 text-sm text-muted-foreground">Sem sessões nem prazos marcados.</p>}
    </section>

    <div role="tablist" aria-label="Serviço" className="flex w-full items-center gap-0.5 rounded-xl border border-border bg-card p-1 sm:w-fit">
      {DELIVERY_SERVICES.map((s) => { const Icon = s === "loja" ? Store : GraduationCap; return <button key={s} type="button" role="tab" aria-selected={service === s} onClick={() => { setService(s); setAllDone(false); }}
        className={cn("flex min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none sm:px-4", service === s ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>
        <Icon className="hidden h-4 w-4 sm:block" />{SERVICE_LABEL[s]}<span className="tabular-nums opacity-70">{active(s).length}</span></button>; })}
    </div>

    {mine.length ? <div className={cn("grid items-start gap-5 lg:gap-3", service === "loja" ? "lg:grid-cols-3 xl:grid-cols-5" : "lg:grid-cols-3")}>
      {COLUMNS[service].map((c) => {
        const cards = mine.filter((d) => columnOf(d) === c.key).sort((a, b) => (c.key === "concluida" ? b.deliveredAt!.localeCompare(a.deliveredAt!) : a.boughtAt.localeCompare(b.boughtAt)));
        const shown = c.key === "concluida" && !allDone ? cards.slice(0, DONE_SHOWN) : cards;
        return <section key={c.key} aria-label={c.label} className={cn("min-w-0 lg:rounded-2xl lg:bg-muted/60 lg:p-2.5", !cards.length && "hidden lg:block")}>
          <h2 className="mb-2.5 flex items-center justify-between px-1 text-sm font-semibold">{c.label}<span className="font-normal tabular-nums text-muted-foreground">{cards.length}</span></h2>
          <div className="space-y-2.5">
            {shown.map((d) => <DeliveryCard key={d.id} d={d} now={now} onOpen={() => setOpenId(d.id)} onChange={onChange} />)}
            {!cards.length && <p className="px-1 pb-2 text-xs text-muted-foreground">Ninguém aqui.</p>}
            {cards.length > shown.length && <Button variant="ghost" size="sm" className="w-full" onClick={() => setAllDone(true)}>Ver todas ({cards.length})</Button>}
          </div>
        </section>;
      })}
    </div> : <div className="crm-card px-5 py-12 text-center">
      <p className="font-medium">Ainda não há entregas de {SERVICE_LABEL[service].toLowerCase()}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Quando alguém comprar um produto com "{service === "loja" ? "loja" : "mentoria"}" no nome, aparece aqui sozinho. Se a venda tiver outro nome, junta-a em Nova entrega.</p>
    </div>}

    {open && <DeliverySheet d={open} onClose={() => setOpenId(null)} onChange={onChange} />}
    {adding && <AddDeliveryDialog service={service} sales={sales} deliveries={list} onClose={() => setAdding(false)} onAdd={(d) => { onAdd(d); setAdding(false); show(d); }} />}
  </div>;
}

export function ProgressBar({ d }: { d: Delivery }) {
  const p = progressOf(d);
  return <div className="flex items-center gap-2.5">
    <div role="progressbar" aria-label={`Progresso de ${d.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent} className="h-2 flex-1 overflow-hidden rounded-full bg-border">
      <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${p.percent}%` }} />
    </div>
    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{p.done}/{p.total}</span>
  </div>;
}

export function PaidLabel({ sales }: { sales: DeliverySale[] }) {
  if (!sales.length) return null;
  const { cents, openCents, plan } = paidOf(sales);
  return <>{formatSaleAmount(cents)} pagos{plan ? ` · prestação ${plan.paid} de ${plan.cycles}` : openCents > 0 ? ` · faltam ${formatSaleAmount(openCents)}` : ""}</>;
}

function DeliveryCard({ d, now, onOpen, onChange }: { d: DeliveryView; now: Date; onOpen: () => void; onChange: ChangeDelivery }) {
  const step = d.deliveredAt ? null : nextStep(d);
  const late = isLate(d, now);
  const stamp = () => new Date().toISOString();
  const session = d.service === "mentoria";
  return <article className="crm-card relative p-3.5 transition-shadow hover:shadow-md">
    <button type="button" onClick={onOpen} className="block w-full truncate text-left font-semibold after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">{d.name}</button>
    <p className="mt-0.5 text-xs text-muted-foreground">{d.deliveredAt ? `Concluída ${ago(daysSince(d.deliveredAt, now))}` : `Comprou ${ago(daysSince(d.boughtAt, now))}`}</p>
    <div className="mt-3"><ProgressBar d={d} /></div>
    {d.dueOn && !d.deliveredAt && <p className={cn("mt-2 flex items-center gap-1.5 text-xs", late ? "font-medium text-destructive" : "text-muted-foreground")}>{late && <AlertTriangle className="h-3.5 w-3.5" />}Prazo {shortDay(d.dueOn)}{late && " · atrasada"}</p>}
    {!d.deliveredAt && !d.startedAt && <Button size="sm" variant="outline" className="relative z-10 mt-3 w-full" onClick={() => { onChange(d.id, (x) => ({ ...x, startedAt: stamp() })); onOpen(); }}>Começar</Button>}
    {step && d.startedAt && <div className="mt-3 border-t border-border/70 pt-3">
      <p className="text-xs text-muted-foreground">{session ? (step.at ? whenLabel(step.at) : "Próxima sessão por marcar") : "A seguir"}</p>
      <p className="mt-0.5 text-sm leading-snug">{step.title}</p>
      <div className="relative z-10 mt-2.5">{session && !step.at
        ? <Button size="sm" variant="outline" className="w-full" onClick={onOpen}>Marcar sessão</Button>
        : <Button size="sm" variant="outline" className="w-full" onClick={() => onChange(d.id, (x) => patchStep(x, step.id, { doneAt: stamp() }, stamp()))}><Check /> {session ? "Sessão feita" : "Feito"}</Button>}</div>
    </div>}
  </article>;
}
