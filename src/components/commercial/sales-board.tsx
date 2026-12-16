import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { ResendAccessButton } from "@/components/commercial/resend-access-button";
import { PhoneCell } from "@/components/commercial/phone-cell";
import { ChangeEmailButton } from "@/components/commercial/change-email-button";
import { listCommercialSales, setSalePeople } from "@/lib/commercial/commercial-sales.functions";
import { recurringCashflowReport } from "@/lib/commercial/crm.functions";
import { ORIGIN_LABEL } from "@/lib/commercial/commercial-scope-rules";
import {
  PAY_KIND_LABEL, SALES_PERIODS, SALE_STATE_LABEL, daysToRange, monthChoices, payKind, payLabel, periodDays, saleMonth, saleState, summarizeSales,
  type PayKind, type SalesPeriod, type SaleState,
} from "@/lib/commercial/sales-view-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { cn } from "@/lib/utils";
import { matchesSaleSearch } from "@/lib/commercial/sale-search";
import { registerManualSale, registerPaidSale, type RegisterResult } from "@/lib/commercial/register-sale.functions";
import { defaultPeople, parseEuros } from "@/lib/commercial/register-sale-rules";

type SalesData = Awaited<ReturnType<typeof listCommercialSales>>;
type Sale = SalesData["sales"][number];
export type SalesBoardTab = "geral" | "registo" | "sinais";

const SALES_KEYS = ["commercial-sales-list", "commercial-monthly-goal", "commercial-revenue-daily", "commercial-revenue-range", "commercial-sales-by-channel", "commercial-students", "commercial-finance", "commercial-goals-records"];
const chip = (on: boolean) => cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");
const FIELD = "h-10 rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";
const TH = "whitespace-nowrap px-3.5 py-3 text-left text-xs font-medium text-muted-foreground first:pl-5 last:pr-5";
const TD = "px-3.5 py-3 first:pl-5 last:pr-5";
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Europe/Lisbon" });
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", timeZone: "Europe/Lisbon" });
const dayYear = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Lisbon" });
const fullWhen = (iso: string) => new Date(iso).toLocaleString("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });

const STATE_CLS: Record<SaleState, string> = {
  pago: "bg-[oklch(0.95_0.05_160)] text-[oklch(0.4_0.11_160)]",
  parcial: "bg-[oklch(0.95_0.04_250)] text-[oklch(0.45_0.16_255)]",
  atraso: "bg-destructive/10 text-destructive",
};
const KIND_CLS: Record<PayKind, string> = {
  avista: "bg-[oklch(0.95_0.05_160)] text-[oklch(0.4_0.11_160)]",
  recorrente: "bg-[oklch(0.95_0.04_250)] text-[oklch(0.45_0.16_255)]",
  manual: "bg-muted text-muted-foreground",
};
const KIND_DOT: Record<PayKind, string> = { avista: "bg-[oklch(0.62_0.14_160)]", recorrente: "bg-[oklch(0.58_0.17_255)]", manual: "bg-muted-foreground/60" };

function Pill({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", className)}>{children}</span>;
}
const firstName = (name: string) => name.trim().split(/\s+/)[0];
function Person({ id, name, empty, full = false }: { id: string | null | undefined; name: string | null | undefined; empty: string; full?: boolean }) {
  if (!name) return <span className="text-[13px] text-muted-foreground/80">{empty}</span>;
  // Nas tabelas mostra só o primeiro nome, como no CRM de referência; o nome completo fica ao passar o rato.
  return <span className="flex min-w-0 items-center gap-2" title={name}><StaffAvatar id={id ?? undefined} name={name} size={24} /><span className="truncate">{full ? name : firstName(name)}</span></span>;
}
/** Closer com o SDR por baixo (uma coluna em vez de duas, para a tabela caber sem arrastar). */
function Team({ sale }: { sale: Sale }) {
  return <div className="min-w-0">
    <Person id={sale.sellerId} name={sale.seller} empty="Sem closer" />
    <p className={cn("truncate text-xs text-muted-foreground", sale.seller && "pl-8")} title={sale.sdr ?? undefined}>{sale.sdr ? `SDR ${firstName(sale.sdr)}` : "Sem SDR"}</p>
  </div>;
}
/** Nome do cliente com o telefone por baixo (uma coluna em vez de duas). */
function Buyer({ sale, extra }: { sale: Sale; extra?: string | null }) {
  return <div className="min-w-0">
    <p className="truncate font-semibold">{sale.buyer || sale.email || "Cliente"}</p>
    {extra && <p className="truncate text-xs text-muted-foreground">{extra}</p>}
    {sale.phone && <PhoneCell phone={sale.phone} className="-mb-1 text-xs text-muted-foreground" />}
  </div>;
}

/** Período como no CRM de referência: atalhos, escolher um mês e datas de/a. */
function usePeriod() {
  const [period, setPeriod] = useState<SalesPeriod>("month");
  const [days, setDays] = useState(() => periodDays("month"));
  const months = useMemo(() => monthChoices(), []);
  const pick = (p: SalesPeriod) => { setPeriod(p); if (p !== "custom") setDays(periodDays(p)); };
  const range = useMemo(() => daysToRange(days.from, days.to), [days]);
  const monthKey = months.find(m => m.from === days.from && m.to === days.to)?.key ?? "";
  const control = <div className="space-y-2.5">
    <div className="flex flex-wrap items-center gap-2">
    <div role="tablist" aria-label="Período" className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1">
      {SALES_PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => pick(k)} className={chip(period === k)}>{l}</button>)}
    </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
    <select aria-label="Escolher mês" value={monthKey} onChange={e => { const m = months.find(x => x.key === e.target.value); if (m) { setPeriod("custom"); setDays({ from: m.from, to: m.to }); } }} className={cn(FIELD, "min-w-[150px]")}>
      <option value="">Escolher mês…</option>
      {months.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
    </select>
    <label className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays className="h-4 w-4" />De
      <input type="date" value={days.from} max={days.to || undefined} onChange={e => { setPeriod("custom"); setDays(d => ({ ...d, from: e.target.value })); }} className={FIELD} /></label>
    <label className="flex items-center gap-2 text-sm text-muted-foreground">a
      <input type="date" value={days.to} min={days.from || undefined} onChange={e => { setPeriod("custom"); setDays(d => ({ ...d, to: e.target.value })); }} className={FIELD} /></label>
    </div>
  </div>;
  return { range, control };
}

function useFilters(rows: Sale[]) {
  const [q, setQ] = useState("");
  const [closer, setCloser] = useState("");
  const [sdr, setSdr] = useState("");
  const [product, setProduct] = useState("");
  const [state, setState] = useState<"" | SaleState>("");
  const people = (pick: (s: Sale) => [string | null | undefined, string | null | undefined]) => {
    const m = new Map<string, string>();
    for (const s of rows) { const [id, name] = pick(s); if (id && name) m.set(id, name); }
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "pt"));
  };
  const closers = people(s => [s.sellerId, s.seller]);
  const sdrs = people(s => [s.sdrId, s.sdr]);
  const products = [...new Set(rows.map(s => s.product).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt"));
  const filtered = rows.filter(s =>
    matchesSaleSearch(s, q)
    && (!closer || (closer === "none" ? !s.sellerId : s.sellerId === closer))
    && (!sdr || (sdr === "none" ? !s.sdrId : s.sdrId === sdr))
    && (!product || s.product === product)
    && (!state || saleState(s) === state));
  const bar = <div className="flex flex-wrap items-center gap-2">
    <label className="relative min-w-[170px] flex-1 sm:max-w-[280px]"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input value={q} onChange={e => setQ(e.target.value)} type="search" aria-label="Procurar venda" placeholder="Procurar por nome, email ou telefone" className={cn(FIELD, "w-full pl-9")} /></label>
    <select aria-label="Closer" value={closer} onChange={e => setCloser(e.target.value)} className={FIELD}><option value="">Todos os closers</option>{closers.map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="none">Sem closer</option></select>
    <select aria-label="SDR" value={sdr} onChange={e => setSdr(e.target.value)} className={FIELD}><option value="">Todos os SDRs</option>{sdrs.map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="none">Sem SDR</option></select>
    <select aria-label="Produto" value={product} onChange={e => setProduct(e.target.value)} className={cn(FIELD, "max-w-[180px]")}><option value="">Todos os produtos</option>{products.map(p => <option key={p} value={p}>{p}</option>)}</select>
    <select aria-label="Estado" value={state} onChange={e => setState(e.target.value as "" | SaleState)} className={FIELD}><option value="">Todos os estados</option>{(Object.keys(SALE_STATE_LABEL) as SaleState[]).map(k => <option key={k} value={k}>{SALE_STATE_LABEL[k]}</option>)}</select>
  </div>;
  return { filtered, bar };
}

/** Quadro de números do topo (um cartão com quatro células), partilhado por Vendas e Recorrentes. */
export type TileItem = [label: string, value: string, sub: string, hint?: string];
export function Tiles({ items }: { items: TileItem[] }) {
  const cols = items.length >= 5 ? "lg:grid-cols-5" : "lg:grid-cols-4";
  return <section aria-label="Resumo" className="overflow-hidden rounded-2xl border border-border bg-card">
    <div className={cn("-ml-px -mt-px grid grid-cols-2", cols)}>
      {items.map(([label, value, sub, hint]) => <div key={label} title={hint} className="min-w-0 border-l border-t border-border px-4 py-[18px] xl:px-5">
        <p className="truncate text-[13px] text-muted-foreground">{label}</p>
        <p className="mt-1.5 truncate text-[26px] font-bold leading-tight tabular-nums">{value}</p>
        <p className="mt-1 min-h-4 truncate text-xs text-muted-foreground" title={hint ?? sub}>{sub}</p>
      </div>)}
    </div>
  </section>;
}

function Empty({ loading, error, text }: { loading: boolean; error: boolean; text: string }) {
  return <p className="py-12 text-center text-sm text-muted-foreground">{error ? "Não foi possível carregar as vendas." : loading ? "A carregar…" : text}</p>;
}

/** Visão geral e Registo de vendas: o mesmo período e os mesmos filtros, duas formas de ler. */
export function SalesBoard({ tab, readOnly = false, canOpenLead = !readOnly }: { tab: "geral" | "registo"; readOnly?: boolean; canOpenLead?: boolean }) {
  const { range, control } = usePeriod();
  const listFn = useServerFn(listCommercialSales);
  const q = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listFn({ data: range! }), enabled: Boolean(range), refetchInterval: 60_000 });
  const commercial = useMemo(() => (q.data?.sales ?? []).filter(s => s.counts), [q.data]);
  const { filtered, bar } = useFilters(commercial);
  const [open, setOpen] = useState<Sale | null>(null);
  const t = summarizeSales(filtered);
  const outside = q.data?.totals;
  // Caixa do período: o que entrou de facto nestas datas, separando as vendas do período das prestações de meses anteriores.
  const flowFn = useServerFn(recurringCashflowReport);
  const flow = useQuery({ queryKey: ["commercial-recurring-cashflow", range?.fromIso, range?.toIso], queryFn: () => flowFn({ data: range! }), enabled: Boolean(range) && tab === "geral", refetchInterval: 60_000 });
  const f = flow.data;
  const toCome = f ? f.pendingOlderCents + f.overdueOlderCents + f.pendingSameCents : 0;
  const due = f ? f.items.filter(i => i.kind !== "recebida").length : 0;
  // Uma só linha, só deste período (pedido do Victor, 11/12): bruto, líquido, recorrentes antigos recebidos, recorrentes por receber e vendas.
  const paidItems = f ? f.items.filter(i => i.kind === "recebida").length : 0;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const tiles: TileItem[] = [
    ["Faturamento bruto", q.data ? formatSaleAmount(t.grossCents) : "…", "valor contratado"],
    ["Líquido (já recebido)", q.data ? formatSaleAmount(t.receivedCents) : "…", t.pendingCents > 0 ? `faltam ${formatSaleAmount(t.pendingCents)}` : "tudo recebido", "Entradas e prestações já pagas das vendas deste período"],
    ["Recorrentes pagos", f ? formatSaleAmount(f.receivedSameCents + f.receivedOlderCents) : flow.isError ? "Erro" : "…", f ? plural(paidItems, "prestação paga", "prestações pagas") : "", f ? `${formatSaleAmount(f.receivedSameCents)} de vendas deste período · ${formatSaleAmount(f.receivedOlderCents)} de meses anteriores` : undefined],
    ["Recorrentes a receber", f ? formatSaleAmount(toCome) : flow.isError ? "Erro" : "…", f ? (f.overdueOlderCents > 0 ? `${formatSaleAmount(f.overdueOlderCents)} em atraso` : due ? `${due} por cobrar` : "nada por cobrar") : "", "Prestações com data neste período"],
    ["Vendas", q.data ? String(t.count) : "…", q.data ? `${t.avista} à vista · ${plural(t.recorrente, "recorrente", "recorrentes")}` : "", t.manual ? `${t.manual} fechada(s) à mão no Kanban, sem pagamento MMpay` : undefined],
  ];
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; rows: Sale[] }>();
    for (const s of filtered) { const { key, label } = saleMonth(s.at); const g = m.get(key) ?? { label, rows: [] }; g.rows.push(s); m.set(key, g); }
    return [...m].sort((a, b) => b[0].localeCompare(a[0])).map(([, g]) => g);
  }, [filtered]);

  return <div className="space-y-4">
    {control}
    {tab === "geral" && <Tiles items={tiles} />}
    {tab === "geral" && range && <section aria-label="Prestações de recorrentes neste período">
      {f && f.items.length > 0 && <details className="group">
        <summary className="w-fit cursor-pointer list-none rounded-lg px-1 text-[13px] text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"><span className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>Ver as {f.items.length} prestações de recorrentes deste período</summary>
        <div className="mt-2.5 overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted/40"><tr>{["Data", "Cliente", "Produto", "Prestação", "Venda de", "Responsável", "Estado"].map(h => <th key={h} className={TH}>{h}</th>)}<th className={cn(TH, "text-right")}>Valor</th></tr></thead>
          <tbody>{f.items.map(i => <tr key={`${i.subscriptionId}-${i.kind}-${i.cycle}`} className="border-t border-border">
            <td className="px-4 py-3 tabular-nums text-muted-foreground">{i.at ? day(i.at) : "—"}</td>
            <td className="max-w-[220px] truncate px-4 py-3 font-medium">{i.buyer ?? "Cliente"}</td>
            <td className="max-w-[170px] truncate px-4 py-3 text-muted-foreground">{i.product ?? "—"}</td>
            <td className="px-4 py-3 tabular-nums">{i.cycle}{i.cycles ? `/${i.cycles}` : ""}</td>
            <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{i.older ? "mês anterior" : "este período"}</td>
            <td className="max-w-[180px] px-4 py-3"><Person full id={i.sellerId} name={i.seller} empty="Sem responsável" /></td>
            <td className="px-4 py-3"><Pill className={i.kind === "recebida" ? STATE_CLS.pago : i.kind === "atraso" ? STATE_CLS.atraso : STATE_CLS.parcial}>{i.kind === "recebida" ? "Recebida" : i.kind === "atraso" ? "Em atraso" : "Por cobrar"}</Pill></td>
            <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatSaleAmount(i.cents)}</td>
          </tr>)}</tbody>
        </table></div>
      </details>}
    </section>}
    {tab === "registo" && <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
      {(["avista", "recorrente", "manual"] as PayKind[]).map(k => <span key={k} className="flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", KIND_DOT[k])} />{PAY_KIND_LABEL[k]} <b className="font-semibold text-foreground">{t[k]}</b></span>)}
    </div>}
    {bar}
    {!range && <Empty loading={false} error={false} text="Escolhe as datas." />}
    {range && tab === "geral" && <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-muted/40"><tr>{["Lead", "Produto", "Closer / SDR", "Data", "Estado"].map(h => <th key={h} className={TH}>{h}</th>)}<th className={cn(TH, "text-right")}>Recebido</th><th className={cn(TH, "text-right")}>Valor</th></tr></thead>
        <tbody>
          {filtered.map(s => { const st = saleState(s); return <tr key={`${s.kind}:${s.id}`} onClick={() => setOpen(s)} className="cursor-pointer border-t border-border hover:bg-muted/40">
            <td className={cn(TD, "max-w-[190px]")}><Buyer sale={s} /></td>
            <td className={cn(TD, "max-w-[160px]")}><p className="truncate" title={s.product ?? undefined}>{s.product ?? "—"}</p><p className="truncate text-xs text-muted-foreground">{payLabel(s)}</p></td>
            <td className={cn(TD, "max-w-[140px]")}><Team sale={s} /></td>
            <td className={cn(TD, "tabular-nums text-muted-foreground")} title={fullWhen(s.at)}>{day(s.at)}</td>
            <td className={TD}><Pill className={STATE_CLS[st]}>{SALE_STATE_LABEL[st]}</Pill></td>
            <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>{formatSaleAmount(Math.min(s.cents, s.grossCents))}</td>
            <td className={cn(TD, "whitespace-nowrap text-right font-bold tabular-nums")}>{formatSaleAmount(s.grossCents)}</td>
          </tr>; })}
        </tbody>
      </table>
      {!filtered.length && <Empty loading={q.isLoading} error={q.isError} text={commercial.length ? "Nenhuma venda com estes filtros." : "Ainda sem vendas do Comercial neste período."} />}
    </div>}
    {range && tab === "registo" && <>
      {groups.map(g => { const gt = summarizeSales(g.rows); return <section key={g.label} className="overflow-x-auto rounded-2xl border border-border bg-card">
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          <h3 className="text-[13px] font-bold tracking-wide text-foreground">{g.label}</h3>
          <span>{gt.count} {gt.count === 1 ? "venda" : "vendas"}</span><span>valor <b className="text-foreground">{formatSaleAmount(gt.grossCents)}</b></span><span>pago <b className="text-foreground">{formatSaleAmount(gt.receivedCents)}</b></span>
          {gt.pendingCents > 0 && <span>por receber {formatSaleAmount(gt.pendingCents)}</span>}
        </header>
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr>{["Data", "Lead", "Produto", "Closer / SDR", "Pagamento"].map(h => <th key={h} className={TH}>{h}</th>)}<th className={cn(TH, "text-right")}>Pago</th><th className={cn(TH, "text-right")}>Valor</th></tr></thead>
          <tbody>
            {g.rows.map(s => { const kind = payKind(s); return <tr key={`${s.kind}:${s.id}`} onClick={() => setOpen(s)} className="cursor-pointer border-t border-border hover:bg-muted/40">
              <td className={cn(TD, "tabular-nums text-muted-foreground")} title={fullWhen(s.at)}>{day(s.at)}</td>
              <td className={cn(TD, "max-w-[200px]")}><Buyer sale={s} extra={s.buyer ? s.email : null} /></td>
              <td className={cn(TD, "max-w-[150px] truncate")} title={s.product ?? undefined}>{s.product ?? "—"}</td>
              <td className={cn(TD, "max-w-[140px]")}><Team sale={s} /></td>
              <td className={TD}><Pill className={KIND_CLS[kind]}>{payLabel(s)}</Pill></td>
              <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>{formatSaleAmount(Math.min(s.cents, s.grossCents))}</td>
              <td className={cn(TD, "whitespace-nowrap text-right font-bold tabular-nums")}>{formatSaleAmount(s.grossCents)}</td>
            </tr>; })}
          </tbody>
        </table>
      </section>; })}
      {!groups.length && <div className="rounded-2xl border border-border bg-card"><Empty loading={q.isLoading} error={q.isError} text={commercial.length ? "Nenhuma venda com estes filtros." : "Ainda sem vendas do Comercial neste período."} /></div>}
    </>}
    {tab === "geral" && outside && outside.outsideCount > 0 && <p className="text-xs text-muted-foreground">Fora do Comercial neste período: {outside.outsideCount} {outside.outsideCount === 1 ? "venda" : "vendas"}, {formatSaleAmount(outside.outsideCents)} (lives, links diretos, suporte e prestações soltas).{readOnly ? "" : ' Se alguma for do Comercial, usa "Registar venda".'}</p>}
    <SaleDetail readOnly={readOnly} canOpenLead={canOpenLead} sale={open} staff={q.data?.staff ?? []} onClose={() => setOpen(null)} />
  </div>;
}

/** Sinais: vendas com uma parte paga e o resto por receber, de qualquer mês do último ano. */
export function SalesSignals({ readOnly = false, canOpenLead = !readOnly }: { readOnly?: boolean; canOpenLead?: boolean } = {}) {
  const range = useMemo(() => { const months = monthChoices(new Date(), 12); return daysToRange(months[months.length - 1].from, months[0].to); }, []);
  const listFn = useServerFn(listCommercialSales);
  const q = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listFn({ data: range! }), enabled: Boolean(range), refetchInterval: 120_000 });
  const pending = useMemo(() => (q.data?.sales ?? []).filter(s => s.counts && s.cents < s.grossCents), [q.data]);
  const { filtered, bar } = useFilters(pending);
  const [open, setOpen] = useState<Sale | null>(null);
  const received = filtered.reduce((t, s) => t + s.cents, 0);
  const left = filtered.reduce((t, s) => t + (s.grossCents - s.cents), 0);
  const late = filtered.filter(s => saleState(s) === "atraso").length;
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Vendas com uma parte paga e o resto por receber, nos últimos 12 meses.{readOnly ? "" : " As prestações marcam-se como pagas em Recorrentes."}</p>
    <Tiles items={[
      ["Em aberto", q.data ? String(filtered.length) : "…", "vendas com valor por receber"],
      ["Já recebido", q.data ? formatSaleAmount(received) : "…", "destas vendas"],
      ["Falta receber", q.data ? formatSaleAmount(left) : "…", ""],
      ["Em atraso", q.data ? String(late) : "…", late ? "cobrança falhada: fazer follow-up" : "nenhuma cobrança falhada"],
    ]} />
    {bar}
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-muted/40"><tr>{["Cliente", "Produto", "Closer / SDR"].map(h => <th key={h} className={TH}>{h}</th>)}{["Recebido", "Falta"].map(h => <th key={h} className={cn(TH, "text-right")}>{h}</th>)}<th className={TH}>Próxima</th><th className={TH}>Estado</th></tr></thead>
        <tbody>
          {filtered.map(s => { const st = saleState(s); return <tr key={`${s.kind}:${s.id}`} onClick={() => setOpen(s)} className="cursor-pointer border-t border-border hover:bg-muted/40">
            <td className={cn(TD, "max-w-[190px]")}><Buyer sale={s} /></td>
            <td className={cn(TD, "max-w-[160px]")} title={fullWhen(s.at)}><p className="truncate">{s.product ?? "—"}</p><p className="truncate text-xs text-muted-foreground">{shortDay(s.at)} · total {formatSaleAmount(s.grossCents)}</p></td>
            <td className={cn(TD, "max-w-[140px]")}><Team sale={s} /></td>
            <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>{formatSaleAmount(s.cents)}</td>
            <td className={cn(TD, "whitespace-nowrap text-right font-bold tabular-nums")}>{formatSaleAmount(s.grossCents - s.cents)}</td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{s.plan?.nextAt ? shortDay(s.plan.nextAt) : "—"}{s.plan ? <p className="text-xs text-muted-foreground">{s.plan.paid}/{s.plan.cycles ?? "…"} pagas</p> : null}</td>
            <td className={TD}><Pill className={STATE_CLS[st]}>{SALE_STATE_LABEL[st]}</Pill></td>
          </tr>; })}
        </tbody>
      </table>
      {!filtered.length && <Empty loading={q.isLoading} error={q.isError} text={pending.length ? "Nenhuma venda com estes filtros." : "Não há vendas com valor por receber."} />}
    </div>
    <SaleDetail readOnly={readOnly} canOpenLead={canOpenLead} sale={open} staff={q.data?.staff ?? []} onClose={() => setOpen(null)} />
  </div>;
}


/** Ficha de uma venda: tudo o que se sabe dela e, no que foi marcado no pagamento, quem vendeu. */
function SaleDetail({ sale, staff, onClose, readOnly = false, canOpenLead = !readOnly }: { sale: Sale | null; staff: SalesData["staff"]; onClose: () => void; readOnly?: boolean; canOpenLead?: boolean }) {
  const qc = useQueryClient();
  const saveFn = useServerFn(setSalePeople);
  const [busy, setBusy] = useState(false);
  const [closerPick, setCloserPick] = useState<string | null>(null);
  const [sdrPick, setSdrPick] = useState<string | null>(null);
  // O closer muda-se em qualquer venda; o SDR precisa de um lead no Kanban onde ficar guardado.
  // Toda a equipa pode corrigir o closer e o SDR de qualquer venda (Victor, 14/12/2026). `readOnly` esconde o que é só do acesso total (reenviar acesso, mudar email).
  const editable = Boolean(sale && (sale.kind === "lead" || sale.kind === "mmpay"));
  const canSdr = editable;
  const closer = closerPick ?? sale?.sellerId ?? "";
  const sdr = sdrPick ?? sale?.sdrId ?? "";
  const changed = Boolean(sale) && (closer !== (sale!.sellerId ?? "") || sdr !== (sale!.sdrId ?? ""));
  const reset = () => { setCloserPick(null); setSdrPick(null); };
  async function save() {
    if (!sale) return;
    setBusy(true);
    try {
      await saveFn({ data: { kind: sale.kind as "lead" | "mmpay", id: sale.id, closerId: closer || null, sdrId: canSdr ? sdr || null : null } });
      await Promise.all([...SALES_KEYS, "commercial-recurring-people", "commercial-performance", "commercial-my-sales"].map(k => qc.invalidateQueries({ queryKey: [k] })));
      toast.success("Closer e SDR guardados."); reset(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível guardar."); }
    finally { setBusy(false); }
  }
  const lines: [string, ReactNode][] = sale ? [
    ["Cliente", <>{sale.buyer || "—"}{sale.email ? <span className="block text-xs text-muted-foreground">{sale.email}</span> : null}</>],
    ["Produto", sale.product ?? "—"],
    ["Data em que conta", fullWhen(sale.at)],
    ["Pagamento", payLabel(sale)],
    ["Estado", SALE_STATE_LABEL[saleState(sale)]],
    ["Valor contratado", formatSaleAmount(sale.grossCents)],
    ["Já recebido", formatSaleAmount(Math.min(sale.cents, sale.grossCents))],
    ...(sale.cents < sale.grossCents ? [["Por receber", <>{formatSaleAmount(sale.grossCents - sale.cents)}{sale.plan?.nextAt ? ` · próxima a ${dayYear(sale.plan.nextAt)}` : ""}</>] as [string, ReactNode]] : []),
    ...(editable ? [] : [["Closer", sale.seller ?? "Sem closer"] as [string, ReactNode], ["SDR", sale.sdr ?? "Sem SDR"] as [string, ReactNode]]),
    ["Como entrou", sale.byLead ? "Lead fechado no Kanban" : `${ORIGIN_LABEL[sale.origin]} · marcada no pagamento`],
  ] : [];
  const pickClass = cn(FIELD, "w-full");
  return <Dialog open={Boolean(sale)} onOpenChange={o => { if (!o && !busy) { reset(); onClose(); } }}>
    <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
      <DialogHeader><DialogTitle>{sale?.buyer || sale?.email || "Venda"}</DialogTitle><DialogDescription>{sale?.product ?? "Venda do Comercial"}</DialogDescription></DialogHeader>
      {sale && <div className="space-y-4 text-sm">
        <dl className="divide-y divide-border rounded-xl border border-border">
          {lines.map(([k, v]) => <div key={k} className="flex items-start justify-between gap-4 px-3.5 py-2.5"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 text-right font-medium">{v}</dd></div>)}
        </dl>
        {editable && <div className="space-y-3 rounded-xl bg-muted/60 p-3.5">
          <p className="text-sm font-semibold">Quem fez esta venda</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1"><span className="text-xs text-muted-foreground">Closer</span>
              <select aria-label="Closer" value={closer} onChange={e => setCloserPick(e.target.value)} className={pickClass}><option value="">Sem closer</option>{staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="space-y-1"><span className="text-xs text-muted-foreground">SDR</span>
              <select aria-label="SDR" value={sdr} disabled={!canSdr} onChange={e => setSdrPick(e.target.value)} className={cn(pickClass, !canSdr && "opacity-60")}><option value="">Sem SDR</option>{staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          </div>
          <p className="text-xs text-muted-foreground">Ao guardar, a venda, o ranking e as comissões passam para as pessoas escolhidas.</p>
          <Button disabled={busy || !changed} onClick={save}>{busy ? "A guardar…" : "Guardar closer e SDR"}</Button>
        </div>}
        {!readOnly && <div className="flex items-center gap-2"><ResendAccessButton sale={sale} variant="full" />{sale.email && <ChangeEmailButton target={sale} className="h-10 w-10" onChanged={onClose} />}</div>}
        {sale.leadId && canOpenLead && <Button asChild variant="outline" className="w-full"><Link to="/comercial/aplicacoes" search={{ lead: sale.leadId }}>Abrir lead</Link></Button>}
      </div>}
    </DialogContent>
  </Dialog>;
}

/**
 * "Registar venda": as duas formas de uma venda entrar no Comercial.
 * Pagamento MMpay que ficou de fora → Contar (com o closer). Venda fechada numa call → fechar o lead no Kanban.
 */
export type SaleRegistrant = { id: string | null; closer: boolean; sdr: boolean; support: boolean; full: boolean };

/**
 * "Registar venda" para toda a equipa (Victor, 16/12/2026). O cliente pagou pelo MMpay: procura-se o nome e
 * regista-se. Pagou por fora: nome e valor. Em ambos os casos o lead do Kanban passa sozinho para "Fechou".
 */
export function RegisterSaleButton({ me }: { me: SaleRegistrant }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const { range, control } = usePeriod();
  const listFn = useServerFn(listCommercialSales);
  const paidFn = useServerFn(registerPaidSale);
  const manualFn = useServerFn(registerManualSale);
  const q = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listFn({ data: range! }), enabled: open && Boolean(range) });
  const mine = useMemo(() => defaultPeople(me), [me.id, me.closer, me.sdr, me.support, me.full]);
  const [closer, setCloser] = useState<Record<string, string>>({});
  const [sdr, setSdr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [needle, setNeedle] = useState("");
  const [manual, setManual] = useState({ name: "", amount: "", phone: "", email: "", closerId: mine.closerId, sdrId: mine.sdrId });
  const staff = q.data?.staff ?? [];
  const rows = (q.data?.sales ?? []).filter(s => !s.counts && s.kind === "mmpay" && (s.origin === "direta" || s.origin === "suporte") && matchesSaleSearch(s, needle));
  const pick = (map: Record<string, string>, id: string, fallback: string) => (id in map ? map[id]! : fallback);
  const people = (label: string, empty: string, value: string, onChange: (v: string) => void) => <select aria-label={label} value={value} onChange={e => onChange(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs"><option value="">{empty}</option>{staff.map(p => <option key={p.id} value={p.id}>{label}: {p.name}</option>)}</select>;

  async function done(result: RegisterResult) {
    await Promise.all([...SALES_KEYS, "aplicacao-leads", "commercial-my-sales"].map(k => qc.invalidateQueries({ queryKey: [k] })));
    toast.success(result.leadMoved ? `Venda registada. O lead ${result.leadName ?? ""} passou para Fechou no Kanban.`.replace("  ", " ")
      : result.ambiguous > 1 ? `Venda registada. Há ${result.ambiguous} leads com este nome no Kanban, por isso não mexi em nenhum.` : "Venda registada.");
  }
  async function registerPaid(id: string) {
    setBusy(id);
    try { await done(await paidFn({ data: { paymentId: id, closerId: pick(closer, id, mine.closerId) || null, sdrId: pick(sdr, id, mine.sdrId) || null } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registar a venda."); }
    finally { setBusy(null); }
  }
  const amountCents = parseEuros(manual.amount);
  async function registerManual() {
    if (!amountCents) return;
    setBusy("manual");
    try {
      await done(await manualFn({ data: { name: manual.name.trim(), amountCents, email: manual.email.trim() || null, phone: manual.phone.trim() || null, closerId: manual.closerId || null, sdrId: manual.sdrId || null } }));
      setManual(v => ({ ...v, name: "", amount: "", phone: "", email: "" }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registar a venda."); }
    finally { setBusy(null); }
  }
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Registar venda</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-4">
        <DialogHeader><DialogTitle>Registar venda</DialogTitle><DialogDescription>Procura o cliente e regista. Se ele estiver no Kanban, o lead passa sozinho para Fechou.</DialogDescription></DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto pr-1">
          <p className="text-sm font-semibold">O cliente pagou pelo MMpay</p>
          {control}
          <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input aria-label="Procurar cliente" value={needle} onChange={e => setNeedle(e.target.value)} placeholder="Procurar pelo nome, email ou telefone" className={cn(FIELD, "w-full pl-9")} /></label>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {rows.map(s => <li key={s.id} className="space-y-2 px-3.5 py-3 text-sm">
              <div className="flex items-center gap-3">
                <span className="w-[42px] shrink-0 text-xs tabular-nums text-muted-foreground" title={fullWhen(s.at)}>{day(s.at)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.buyer || s.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{[s.product, payLabel(s), s.contacted ? `contactado por ${s.contacted}` : ""].filter(Boolean).join(" · ")}</span></span>
                <span className="shrink-0 text-right font-semibold tabular-nums">{formatSaleAmount(s.cents)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:pl-[54px]">
                {people("Closer", "Sem closer", pick(closer, s.id, mine.closerId), v => setCloser(m => ({ ...m, [s.id]: v })))}
                {people("SDR", "Sem SDR", pick(sdr, s.id, mine.sdrId), v => setSdr(m => ({ ...m, [s.id]: v })))}
                <Button size="sm" disabled={busy !== null} onClick={() => registerPaid(s.id)}>{busy === s.id ? "A registar…" : "Registar"}</Button>
              </div>
            </li>)}
            {!rows.length && <li><Empty loading={q.isLoading} error={q.isError} text={range ? (needle ? "Nenhum pagamento com esse nome neste período. Muda o período, ou regista à mão em baixo." : "Nenhum pagamento por registar neste período.") : "Escolhe as datas."} /></li>}
          </ul>
          <details className="group rounded-xl border border-border">
            <summary className="cursor-pointer list-none px-3.5 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden"><span className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>Pagou por fora (transferência, dinheiro, outro link)</summary>
            <div className="space-y-3 border-t border-border px-3.5 py-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <input aria-label="Nome do cliente" placeholder="Nome do cliente" value={manual.name} onChange={e => setManual(v => ({ ...v, name: e.target.value }))} className={FIELD} />
                <input aria-label="Valor em euros" inputMode="decimal" placeholder="Valor (€), ex.: 497" value={manual.amount} onChange={e => setManual(v => ({ ...v, amount: e.target.value }))} className={FIELD} />
                <input aria-label="Telefone" inputMode="tel" placeholder="Telefone (opcional)" value={manual.phone} onChange={e => setManual(v => ({ ...v, phone: e.target.value }))} className={FIELD} />
                <input aria-label="Email" type="email" placeholder="Email (opcional)" value={manual.email} onChange={e => setManual(v => ({ ...v, email: e.target.value }))} className={FIELD} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {people("Closer", "Sem closer", manual.closerId, v => setManual(m => ({ ...m, closerId: v })))}
                {people("SDR", "Sem SDR", manual.sdrId, v => setManual(m => ({ ...m, sdrId: v })))}
                <Button size="sm" disabled={busy !== null || manual.name.trim().length < 3 || !amountCents} onClick={registerManual}>{busy === "manual" ? "A registar…" : "Registar venda"}</Button>
              </div>
              <p className="text-xs text-muted-foreground">Com o telefone ou o email, o lead do Kanban é reconhecido mesmo que o nome esteja escrito de outra forma.</p>
            </div>
          </details>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
