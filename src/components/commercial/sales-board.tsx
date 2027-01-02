import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Plus, Save, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { SaleContract } from "@/components/commercial/sale-contract";
import { RemoveDepositAccessButton } from "@/components/commercial/remove-deposit-access-button";
import { ResendAccessButton } from "@/components/commercial/resend-access-button";
import { PhoneCell } from "@/components/commercial/phone-cell";
import { ChangeEmailButton } from "@/components/commercial/change-email-button";
import { listCommercialSales, setSaleCommercial, setSalePeople } from "@/lib/commercial/commercial-sales.functions";
import { recurringCashflowReport } from "@/lib/commercial/crm.functions";
import { ORIGIN_LABEL } from "@/lib/commercial/commercial-scope-rules";
import {
  PAY_KIND_LABEL, SALES_PERIODS, SALE_STATE_LABEL, daysToRange, monthChoices, payKind, payLabel, periodDays, saleMonth, saleState, summarizeSales,
  type PayKind, type SalesPeriod, type SaleState,
} from "@/lib/commercial/sales-view-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { cn } from "@/lib/utils";
import { matchesSaleSearch } from "@/lib/commercial/sale-search";
import { moveSaleDate, registerManualSale, registerPaidSale, removeSale, saleNote, saleProducts, saveSaleNote, updateManualSale, type RegisterResult } from "@/lib/commercial/register-sale.functions";
import { PAY_METHODS, defaultPeople, installmentPlan, isRecovery, parseEuros, type PayMethod } from "@/lib/commercial/register-sale-rules";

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
const personLabel = (p: SalesData["staff"][number]) => (p.kind === "suporte" ? `${p.name} · recuperação` : p.name);
function Team({ sale, staff }: { sale: Sale; staff: SalesData["staff"] }) {
  // Venda do suporte é recuperação de venda: não se divide em closer e SDR.
  const second = isRecovery(staff, sale.sellerId) ? "Recuperação" : sale.sdr ? `SDR ${firstName(sale.sdr)}` : "Sem SDR";
  return <div className="min-w-0">
    <Person id={sale.sellerId} name={sale.seller} empty="Sem closer" />
    <p className={cn("truncate text-xs text-muted-foreground", sale.seller && "pl-8")} title={sale.sdr ?? undefined}>{second}</p>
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
  const renewalCents = filtered.length === commercial.length ? q.data?.renewalsCents ?? 0 : 0;
  // Caixa do período: o que entrou de facto nestas datas, separando as vendas do período das prestações de meses anteriores.
  const flowFn = useServerFn(recurringCashflowReport);
  const flow = useQuery({ queryKey: ["commercial-recurring-cashflow", range?.fromIso, range?.toIso], queryFn: () => flowFn({ data: range! }), enabled: Boolean(range) && tab === "geral", refetchInterval: 60_000 });
  const f = flow.data;
  const toCome = f ? f.pendingOlderCents + f.overdueOlderCents + f.pendingSameCents : 0;
  const due = f ? f.items.filter(i => i.kind !== "recebida").length : 0;
  // Uma só linha, só deste período (pedido do Victor, 11/12): bruto, líquido, recorrentes antigos recebidos, recorrentes por receber e vendas.
  const entryCents = filtered.reduce((sum, s) => sum + (s.firstCents ?? s.cents), 0);
  const paidItems = f ? f.items.filter(i => i.kind === "recebida").length : 0;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const tiles: TileItem[] = [
    // Valor total das vendas, sem prestações de vendas anteriores (Victor, 01/01/2027); com um filtro ligado, só as vendas filtradas.
    ["Faturamento bruto", q.data ? formatSaleAmount(t.grossCents + renewalCents) : "…", renewalCents > 0 ? `inclui ${formatSaleAmount(renewalCents)} de assinaturas sem fim` : "valor total das vendas", "Valor total das vendas deste período. As prestações seguintes só contam no líquido"],
    // Igual ao "Faturamento líquido" do Início (Victor, 17/12/2026): o que entrou no período = entradas das vendas
    // do período + prestações pagas no período (também as de vendas de meses anteriores).
    ["Faturamento líquido", q.data && f ? formatSaleAmount(entryCents + f.receivedSameCents + f.receivedOlderCents) : flow.isError ? "Erro" : "…", t.pendingCents > 0 ? `faltam ${formatSaleAmount(t.pendingCents)} destas vendas` : "tudo recebido", "Entradas das vendas deste período e prestações pagas nele, como no Início"],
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
            <td className={cn(TD, "max-w-[140px]")}><Team sale={s} staff={q.data?.staff ?? []} /></td>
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
              <td className={cn(TD, "max-w-[140px]")}><Team sale={s} staff={q.data?.staff ?? []} /></td>
              <td className={TD}><Pill className={KIND_CLS[kind]}>{payLabel(s)}</Pill></td>
              <td className={cn(TD, "whitespace-nowrap text-right tabular-nums")}>{formatSaleAmount(Math.min(s.cents, s.grossCents))}</td>
              <td className={cn(TD, "whitespace-nowrap text-right font-bold tabular-nums")}>{formatSaleAmount(s.grossCents)}</td>
            </tr>; })}
          </tbody>
        </table>
      </section>; })}
      {!groups.length && <div className="rounded-2xl border border-border bg-card"><Empty loading={q.isLoading} error={q.isError} text={commercial.length ? "Nenhuma venda com estes filtros." : "Ainda sem vendas do Comercial neste período."} /></div>}
    </>}
    {tab === "geral" && outside && outside.outsideCount > 0 && <p className="text-xs text-muted-foreground">Fora do Comercial neste período: {outside.outsideCount} {outside.outsideCount === 1 ? "venda" : "vendas"}, {formatSaleAmount(outside.outsideCents)} (lives, links diretos e suporte).{readOnly ? "" : ' Se alguma for do Comercial, usa "Registar venda".'}</p>}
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
            <td className={cn(TD, "max-w-[140px]")}><Team sale={s} staff={q.data?.staff ?? []} /></td>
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
const lisbonDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const euros = (cents: number) => (cents / 100).toLocaleString("pt-PT", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: false });
const EDIT_LABEL = "block text-[13px] font-medium text-foreground/80";
const DETAIL_KEYS = [...SALES_KEYS, "commercial-recurring-people", "commercial-overview", "commercial-my-sales", "aplicacao-leads", "mmpay-subs", "commercial-recurring-cashflow"];

/**
 * Ficha da venda, no formato do CRM de referência (Victor, 16/12/2026): estado, quem vendeu e forma de pagamento
 * em cima; "Editar venda" por baixo. Uma venda registada à mão edita-se toda (cliente, data, valor, produto,
 * à vista ou recorrente). Numa venda paga pelo MMpay o valor, a data e o produto são os do pagamento, por isso
 * só muda quem vendeu, o SDR e as observações. Excluir é só para o acesso total, com confirmação.
 */
function SaleDetail({ sale, staff, onClose, readOnly = false, canOpenLead = !readOnly }: { sale: Sale | null; staff: SalesData["staff"]; onClose: () => void; readOnly?: boolean; canOpenLead?: boolean }) {
  const qc = useQueryClient();
  const peopleFn = useServerFn(setSalePeople);
  const updateFn = useServerFn(updateManualSale);
  const moveFn = useServerFn(moveSaleDate);
  const noteFn = useServerFn(saveSaleNote);
  const removeFn = useServerFn(removeSale);
  const directFn = useServerFn(setSaleCommercial);
  // Venda registada à mão: guardada num lead fechado, sem pagamento MMpay.
  const manual = Boolean(sale && sale.kind === "lead");
  const editable = Boolean(sale && (sale.kind === "lead" || sale.kind === "mmpay"));
  const saleKey = sale ? `${sale.kind}:${sale.id}` : "";
  const products = useQuery({ queryKey: ["commercial-sale-products"], queryFn: () => saleProducts(), enabled: manual, staleTime: 5 * 60_000 });
  const noteQ = useQuery({ queryKey: ["commercial-sale-note", saleKey], queryFn: () => saleNote({ data: { kind: sale!.kind as "lead" | "mmpay", id: sale!.id } }), enabled: editable });
  const initial = useMemo(() => sale ? {
    name: sale.buyer ?? "", email: sale.email ?? "", phone: sale.phone ?? "", date: lisbonDay(sale.at), amount: euros(sale.grossCents), product: sale.product ?? "",
    plan: (sale.plan ? "recorrente" : "avista") as "avista" | "recorrente", cycles: String(sale.plan?.cycles ?? 2),
    method: ((PAY_METHODS as readonly string[]).includes(sale.method ?? "") ? sale.method : "Transferência") as PayMethod,
    closerId: sale.sellerId ?? "", sdrId: sale.sdrId ?? "",
  } : null, [saleKey]);
  const [f, setF] = useState(initial);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [shown, setShown] = useState(saleKey);
  if (shown !== saleKey) { setShown(saleKey); setF(initial); setNote(null); setConfirming(false); }
  const savedNote = noteQ.data?.note ?? "";
  const noteText = note ?? savedNote;
  const set = <K extends keyof NonNullable<typeof f>>(key: K, value: NonNullable<typeof f>[K]) => setF(v => (v ? { ...v, [key]: value } : v));
  const recovery = isRecovery(staff, f?.closerId || null);
  const sdrToSave = recovery ? "" : f?.sdrId ?? "";
  const amountCents = f ? parseEuros(f.amount) : null;
  const cycles = f?.plan === "recorrente" ? Math.min(36, Math.max(2, Math.round(Number(f.cycles) || 0))) : 1;
  const plan = amountCents ? installmentPlan(amountCents, cycles) : null;
  // Venda paga pelo MMpay num mês e fechada num mês seguinte: conta na data do fecho, que o acesso total pode acertar.
  const paidAt = sale?.kind === "mmpay" ? sale.paidAt ?? null : null;
  const movable = !readOnly && Boolean(sale?.leadId && paidAt) && lisbonDay(sale!.at).slice(0, 7) > lisbonDay(paidAt!).slice(0, 7);
  const dateMoved = movable && Boolean(f && initial) && f!.date !== initial!.date && Boolean(f!.date);
  const peopleChanged = Boolean(sale && f) && (f!.closerId !== (sale!.sellerId ?? "") || sdrToSave !== (sale!.sdrId ?? ""));
  const saleChanged = manual && Boolean(f && initial) && (f!.name !== initial!.name || f!.email !== initial!.email || f!.phone !== initial!.phone || f!.date !== initial!.date || f!.amount !== initial!.amount || f!.product !== initial!.product || f!.plan !== initial!.plan || (f!.plan === "recorrente" && f!.cycles !== initial!.cycles) || f!.method !== initial!.method);
  const noteChanged = noteText.trim() !== savedNote.trim();
  // Só se exige o formulário completo quando a venda em si muda; trocar quem vendeu ou a nota não precisa dele.
  const missing = !manual || !f || !saleChanged ? null : f.name.trim().length < 3 ? "Escreve o nome do cliente." : f.product.trim().length < 2 ? "Escolhe o produto." : !amountCents ? "Escreve o valor total." : !f.date ? "Escolhe a data." : null;
  const close = () => { if (!busy) onClose(); };
  // Não se espera pelo recarregamento das listas (demora segundos): a ficha fecha logo e os números atualizam por trás.
  function refresh() { for (const k of DETAIL_KEYS) void qc.invalidateQueries({ queryKey: [k] }); void qc.invalidateQueries({ queryKey: ["commercial-sale-note", saleKey] }); }
  async function save() {
    if (!sale || !f || missing) return;
    setBusy(true);
    try {
      if (manual && saleChanged) await updateFn({ data: { leadId: sale.id, name: f.name.trim(), email: f.email.trim() !== initial!.email ? f.email.trim() || null : null, phone: f.phone.trim() !== initial!.phone ? f.phone.trim() || null : null, product: f.product.trim(), amountCents: amountCents!, saleDate: f.date, cycles, method: f.method, closerId: f.closerId || null, sdrId: sdrToSave || null } });
      else if (peopleChanged) await peopleFn({ data: { kind: sale.kind as "lead" | "mmpay", id: sale.id, closerId: f.closerId || null, sdrId: sdrToSave || null } });
      if (dateMoved) await moveFn({ data: { paymentId: sale.id, saleDate: f.date } });
      if (noteChanged) await noteFn({ data: { kind: sale.kind as "lead" | "mmpay", id: sale.id, note: noteText.trim() } });
      refresh();
      toast.success("Alterações guardadas."); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível guardar."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!sale) return;
    setBusy(true);
    try {
      await removeFn({ data: { leadId: sale.id } });
      refresh();
      toast.success("Venda excluída."); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível excluir a venda."); }
    finally { setBusy(false); }
  }
  /** Só acesso total (Victor, 17/12/2026): um pagamento MMpay que não foi do Comercial volta a venda direta. */
  async function makeDirect() {
    if (!sale) return;
    setBusy(true);
    try {
      await directFn({ data: { paymentId: sale.id, commercial: false } });
      refresh();
      toast.success("A venda passou para direta e saiu do Comercial."); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível passar para direta."); }
    finally { setBusy(false); }
  }
  const field = cn(FIELD, "mt-1.5 w-full disabled:cursor-not-allowed disabled:opacity-60");
  const typeBtn = (on: boolean, tone: string) => cn("flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors", on ? tone : "border-border bg-card text-muted-foreground", manual ? "hover:text-foreground" : "cursor-default");
  const productOptions = [...new Set([...(products.data ?? []), ...(f?.product ? [f.product] : [])])];
  const who = sale?.seller ? (isRecovery(staff, sale.sellerId) ? `Recuperação: ${firstName(sale.seller)}` : `Closer: ${firstName(sale.seller)}`) : "Sem closer";
  const partial = Boolean(sale) && sale!.cents < sale!.grossCents;
  return <Dialog open={Boolean(sale)} onOpenChange={o => { if (!o) close(); }}>
    <DialogContent onOpenAutoFocus={e => e.preventDefault()} className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 p-0">
      <DialogHeader className="border-b border-border px-6 py-5">
        <DialogTitle>{sale?.buyer || sale?.email || "Venda"}</DialogTitle>
        <DialogDescription>{sale ? [sale.product ?? "Venda do Comercial", formatSaleAmount(sale.grossCents), day(sale.at)].join(", ") : ""}</DialogDescription>
      </DialogHeader>
      {sale && f && <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Pill className={STATE_CLS[saleState(sale)]}>{SALE_STATE_LABEL[saleState(sale)]}</Pill>
          <span className="text-muted-foreground">{who}</span>
          {!isRecovery(staff, sale.sellerId) && <span className="text-muted-foreground">{sale.sdr ? `SDR: ${firstName(sale.sdr)}` : "Sem SDR"}</span>}
          <span className="text-muted-foreground">{payLabel(sale)}</span>
        </div>
        {partial && <p className="rounded-xl bg-muted/60 px-4 py-3 text-[13px]">Recebido <b>{formatSaleAmount(sale.cents)}</b> de {formatSaleAmount(sale.grossCents)}. Faltam <b>{formatSaleAmount(sale.grossCents - sale.cents)}</b>{sale.plan?.nextAt ? `, próxima prestação a ${dayYear(sale.plan.nextAt)}` : ""}. As prestações marcam-se em Recorrentes.</p>}
        {savedNote && <p className="whitespace-pre-wrap rounded-xl bg-muted/60 px-4 py-3 text-[13px] text-muted-foreground">{savedNote}</p>}
        {!readOnly && manual && <div className="flex flex-wrap items-center justify-end gap-3">
          {confirming
            ? <><span className="mr-auto text-[13px] text-muted-foreground">A venda é apagada e sai dos números. Não dá para desfazer.</span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
              <Button variant="destructive" size="sm" disabled={busy} onClick={remove}>{busy ? "A excluir…" : "Sim, excluir venda"}</Button></>
            : <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" />Excluir venda</button>}
        </div>}
        {!readOnly && sale.kind === "mmpay" && sale.origin === "closer" && <div className="flex flex-wrap items-center justify-end gap-3">
          {confirming
            ? <><span className="mr-auto text-[13px] text-muted-foreground">A venda sai do Comercial e fica direta, sem vendedor.{sale.leadId ? " O lead volta a Em contacto." : ""}</span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
              <Button size="sm" disabled={busy} onClick={makeDirect}>{busy ? "A guardar…" : "Sim, é venda direta"}</Button></>
            : <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">Não foi do Comercial: passar para venda direta</button>}
        </div>}
        {(sale.kind === "mmpay" || sale.kind === "lead") && <SaleContract key={saleKey} sale={{ ...sale, kind: sale.kind }} />}
        {editable && <section className="space-y-4 rounded-2xl border border-border p-4 sm:p-5">
          <h3 className="text-[15px] font-semibold">Editar venda</h3>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={!manual} aria-pressed={f.plan === "avista"} onClick={() => set("plan", "avista")} className={typeBtn(f.plan === "avista", "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />À vista</button>
            <button type="button" disabled={!manual} aria-pressed={f.plan === "recorrente"} onClick={() => set("plan", "recorrente")} className={typeBtn(f.plan === "recorrente", "border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-400")}><span className="h-2.5 w-2.5 rounded-full bg-sky-500" />Recorrente</button>
          </div>
          {manual && <div className="grid gap-4 sm:grid-cols-3">
            <label className={EDIT_LABEL}>Cliente<input aria-label="Cliente" value={f.name} onChange={e => set("name", e.target.value)} className={field} /></label>
            <label className={EDIT_LABEL}>WhatsApp<input aria-label="WhatsApp" inputMode="tel" value={f.phone} onChange={e => set("phone", e.target.value)} className={field} /></label>
            <label className={EDIT_LABEL}>E-mail<input aria-label="E-mail" type="email" value={f.email} onChange={e => set("email", e.target.value)} className={field} /></label>
          </div>}
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={EDIT_LABEL}>Data da venda<input aria-label="Data da venda" type="date" disabled={!manual && !movable} max={todayLisbon()} value={f.date} onChange={e => set("date", e.target.value)} className={field} /></label>
            <label className={EDIT_LABEL}>Valor total (€)<input aria-label="Valor total" inputMode="decimal" disabled={!manual} value={f.amount} onChange={e => set("amount", e.target.value)} className={field} /></label>
            <label className={EDIT_LABEL}>Produto
              {manual
                ? <select aria-label="Produto" value={f.product} onChange={e => set("product", e.target.value)} className={field}><option value="">Escolher produto</option>{productOptions.map(t => <option key={t} value={t}>{t}</option>)}</select>
                : <input aria-label="Produto" disabled value={f.product || "—"} className={field} />}</label>
          </div>
          {manual && f.plan === "recorrente" && <div className="grid items-end gap-4 rounded-xl bg-muted/60 p-3.5 sm:grid-cols-2">
            <label className={EDIT_LABEL}>Número de prestações<input aria-label="Número de prestações" type="number" min={2} max={36} value={f.cycles} onChange={e => set("cycles", e.target.value)} className={field} /></label>
            <p className="pb-2 text-[13px] text-muted-foreground">{plan ? <><b className="text-foreground">{cycles} × {formatSaleAmount(plan.perCents)}</b>. A 1.ª já está paga; as outras marcam-se em Recorrentes.</> : "Escreve o valor total."}</p>
          </div>}
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={EDIT_LABEL}>Forma de pagamento
              {manual
                ? <select aria-label="Forma de pagamento" value={f.method} onChange={e => set("method", e.target.value as PayMethod)} className={field}>{PAY_METHODS.map(m => <option key={m} value={m}>{m}</option>)}</select>
                : <input aria-label="Forma de pagamento" disabled value={payLabel(sale)} className={field} />}</label>
            <label className={EDIT_LABEL}>Quem vendeu
              <select aria-label="Closer" value={f.closerId} onChange={e => set("closerId", e.target.value)} className={field}><option value="">Sem closer</option>{staff.map(p => <option key={p.id} value={p.id}>{personLabel(p)}</option>)}</select></label>
            {recovery
              ? <p className="self-end rounded-xl border border-border bg-card px-3 py-2 text-[13px]"><b>Recuperação</b><span className="block text-xs text-muted-foreground">Sem closer e SDR.</span></p>
              : <label className={EDIT_LABEL}>SDR
                <select aria-label="SDR" value={f.sdrId} onChange={e => set("sdrId", e.target.value)} className={field}><option value="">Sem SDR</option>{staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          </div>
          <label className={EDIT_LABEL}>Observações<textarea aria-label="Observações" rows={3} maxLength={1000} value={noteText} onChange={e => setNote(e.target.value)} className={cn(FIELD, "mt-1.5 h-auto w-full py-2.5")} /></label>
          {!manual && <p className="text-xs text-muted-foreground">{movable
            ? `Paga a ${dayYear(paidAt!)} e fechada num mês seguinte: conta no dia do fecho, que podes acertar em "Data da venda" (só para um mês depois do pagamento). O valor e o produto são os do pagamento.`
            : "Esta venda veio de um pagamento MMpay: a data, o valor e o produto são os do pagamento e não se alteram aqui."}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {missing ? <p className="mr-auto text-xs text-muted-foreground">{missing}</p> : null}
            <Button disabled={busy || Boolean(missing) || !(saleChanged || peopleChanged || noteChanged || dateMoved)} onClick={save}><Save className="mr-1.5 h-4 w-4" />{busy ? "A guardar…" : "Guardar alterações"}</Button>
          </div>
        </section>}
        {(!readOnly || (sale.leadId && canOpenLead)) && <div className="flex flex-wrap items-center gap-2">
          {!readOnly && sale.kind === "mmpay" && <><ResendAccessButton sale={{ ...sale, kind: sale.kind }} variant="full" /><RemoveDepositAccessButton sale={{ ...sale, kind: sale.kind }} className="h-10" />{sale.email && <ChangeEmailButton target={{ ...sale, kind: sale.kind }} className="h-10 w-10" onChanged={onClose} />}</>}
          {sale.leadId && canOpenLead && <Button asChild variant="outline" className="ml-auto"><Link to="/comercial/aplicacoes" search={{ lead: sale.leadId }}>Abrir lead no Kanban</Link></Button>}
        </div>}
      </div>}
    </DialogContent>
  </Dialog>;
}

export type SaleRegistrant = { id: string | null; closer: boolean; sdr: boolean; support: boolean; full: boolean };

const todayLisbon = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const LABEL = "block text-[13px] font-medium text-foreground/80";

/**
 * "Registar venda" para toda a equipa (Victor, 16/12/2026): um formulário de venda nova como o do CRM de
 * referência (nome, produto, valor, data, à vista ou parcelado, quem vendeu). Por baixo ficam os pagamentos
 * MMpay ainda por registar, para quem pagou pelo link. O lead do Kanban passa sozinho para "Fechou".
 */
export function RegisterSaleButton({ me }: { me: SaleRegistrant }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const { range, control } = usePeriod();
  const listFn = useServerFn(listCommercialSales);
  const paidFn = useServerFn(registerPaidSale);
  const manualFn = useServerFn(registerManualSale);
  const q = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listFn({ data: range! }), enabled: open && Boolean(range) });
  const products = useQuery({ queryKey: ["commercial-sale-products"], queryFn: () => saleProducts(), enabled: open, staleTime: 5 * 60_000 });
  const mine = useMemo(() => defaultPeople(me), [me.id, me.closer, me.sdr, me.support, me.full]);
  const [closer, setCloser] = useState<Record<string, string>>({});
  const [sdr, setSdr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [needle, setNeedle] = useState("");
  const [f, setF] = useState({ name: "", phone: "", email: "", product: "", other: "", amount: "", date: todayLisbon(), plan: "avista" as "avista" | "parcelado", cycles: "2", method: "Transferência" as PayMethod, closerId: mine.closerId, sdrId: mine.sdrId });
  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) => setF(v => ({ ...v, [key]: value }));
  const staff = q.data?.staff ?? [];
  const rows = (q.data?.sales ?? []).filter(s => !s.counts && s.kind === "mmpay" && (s.origin === "direta" || s.origin === "suporte") && matchesSaleSearch(s, needle));
  const pick = (map: Record<string, string>, id: string, fallback: string) => (id in map ? map[id]! : fallback);
  const seller = (value: string, onChange: (v: string) => void, cls: string) => <select aria-label="Quem vendeu" value={value} onChange={e => onChange(e.target.value)} className={cls}><option value="">Sem closer</option>{staff.map(p => <option key={p.id} value={p.id}>{personLabel(p)}</option>)}</select>;
  const sdrPick = (value: string, onChange: (v: string) => void, cls: string) => <select aria-label="SDR" value={value} onChange={e => onChange(e.target.value)} className={cls}><option value="">Sem SDR</option>{staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>;
  const SMALL = "h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs";

  async function done(result: RegisterResult, extra = "") {
    // As listas atualizam por trás; não se fica à espera delas para dizer que a venda ficou registada.
    for (const k of [...SALES_KEYS, "aplicacao-leads", "commercial-my-sales", "mmpay-subs", "commercial-recurring-people", "commercial-recurring-cashflow"]) void qc.invalidateQueries({ queryKey: [k] });
    toast.success((result.leadMoved ? `Venda registada. O lead ${result.leadName ?? ""} passou para Fechou no Kanban.`.replace("  ", " ")
      : result.ambiguous > 1 ? `Venda registada. Há ${result.ambiguous} leads com este nome no Kanban, por isso não mexi em nenhum.` : "Venda registada.") + extra);
  }
  async function registerPaid(id: string) {
    setBusy(id);
    const who = pick(closer, id, mine.closerId);
    try { await done(await paidFn({ data: { paymentId: id, closerId: who || null, sdrId: isRecovery(staff, who) ? null : pick(sdr, id, mine.sdrId) || null } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registar a venda."); }
    finally { setBusy(null); }
  }
  const amountCents = parseEuros(f.amount);
  const cycles = f.plan === "parcelado" ? Math.min(36, Math.max(2, Math.round(Number(f.cycles) || 0))) : 1;
  const plan = amountCents ? installmentPlan(amountCents, cycles) : null;
  const product = f.product === "__other" ? f.other.trim() : f.product;
  const recovery = isRecovery(staff, f.closerId);
  const missing = f.name.trim().length < 3 ? "Escreve o nome do cliente." : product.length < 2 ? "Escolhe o produto." : !amountCents ? "Escreve o valor da venda." : !f.date ? "Escolhe a data da venda." : null;
  async function registerManual() {
    if (missing || !amountCents) return;
    setBusy("manual");
    try {
      await done(await manualFn({ data: { name: f.name.trim(), email: f.email.trim() || null, phone: f.phone.trim() || null, product, amountCents, saleDate: f.date, cycles, method: f.method, closerId: f.closerId || null, sdrId: recovery ? null : f.sdrId || null } }),
        cycles > 1 ? " As prestações seguintes ficam em Recorrentes." : "");
      setF(v => ({ ...v, name: "", phone: "", email: "", amount: "" }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registar a venda."); }
    finally { setBusy(null); }
  }
  const input = cn(FIELD, "mt-1.5 w-full");
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Registar venda</Button>
    <Dialog open={open} onOpenChange={o => { if (busy === null) setOpen(o); }}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-6 py-5"><DialogTitle>Nova venda</DialogTitle><DialogDescription>Cria a venda de uma vez. Se o cliente estiver no Kanban, o lead passa sozinho para Fechou.</DialogDescription></DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <label className={LABEL}>Nome<input autoFocus aria-label="Nome do cliente" value={f.name} onChange={e => set("name", e.target.value)} className={input} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>WhatsApp<input aria-label="WhatsApp" inputMode="tel" placeholder="+351 9…" value={f.phone} onChange={e => set("phone", e.target.value)} className={input} /></label>
            <label className={LABEL}>E-mail<input aria-label="E-mail" type="email" value={f.email} onChange={e => set("email", e.target.value)} className={input} /></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>Produto
              <select aria-label="Produto" value={f.product} onChange={e => set("product", e.target.value)} className={input}>
                <option value="">{products.isLoading ? "A carregar…" : "Escolher produto"}</option>
                {(products.data ?? []).map(t => <option key={t} value={t}>{t}</option>)}
                <option value="__other">Outro…</option>
              </select></label>
            {f.product === "__other" && <label className={LABEL}>Nome do produto<input aria-label="Nome do produto" value={f.other} onChange={e => set("other", e.target.value)} className={input} /></label>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>Valor da venda (€)<input aria-label="Valor da venda" inputMode="decimal" placeholder="Ex.: 500" value={f.amount} onChange={e => set("amount", e.target.value)} className={input} /></label>
            <label className={LABEL}>Data da venda<input aria-label="Data da venda" type="date" max={todayLisbon()} value={f.date} onChange={e => set("date", e.target.value)} className={input} /></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>Forma de pagamento
              <select aria-label="Forma de pagamento" value={f.plan} onChange={e => set("plan", e.target.value as "avista" | "parcelado")} className={input}><option value="avista">À vista</option><option value="parcelado">Parcelado (recorrente)</option></select></label>
            <label className={LABEL}>Pago por
              <select aria-label="Pago por" value={f.method} onChange={e => set("method", e.target.value as PayMethod)} className={input}>{PAY_METHODS.map(m => <option key={m} value={m}>{m}</option>)}</select></label>
          </div>
          {f.plan === "parcelado" && <div className="grid items-end gap-4 rounded-xl bg-muted/60 p-3.5 sm:grid-cols-2">
            <label className={LABEL}>Número de prestações<input aria-label="Número de prestações" type="number" min={2} max={36} value={f.cycles} onChange={e => set("cycles", e.target.value)} className={input} /></label>
            <p className="pb-2 text-[13px] text-muted-foreground">{plan ? <><b className="text-foreground">{cycles} × {formatSaleAmount(plan.perCents)}</b>. A 1.ª entra agora; as outras marcam-se em Recorrentes.</> : "Escreve o valor total da venda."}</p>
          </div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>Quem vendeu{seller(f.closerId, v => set("closerId", v), input)}</label>
            {recovery
              ? <p className="self-end rounded-xl border border-border bg-card px-3 py-2 text-[13px]"><b>Recuperação de venda</b><span className="block text-xs text-muted-foreground">Sem divisão entre closer e SDR.</span></p>
              : <label className={LABEL}>SDR{sdrPick(f.sdrId, v => set("sdrId", v), input)}</label>}
          </div>
          <details className="group rounded-xl border border-border">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden"><span className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>Pagamentos MMpay por registar{q.data ? ` · ${rows.length}` : ""}<span className="block pl-4 text-xs font-normal text-muted-foreground">O cliente pagou pelo link? Regista daqui, sem preencher nada.</span></summary>
            <div className="space-y-3 border-t border-border px-4 py-3">
              {control}
              <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input aria-label="Procurar cliente" value={needle} onChange={e => setNeedle(e.target.value)} placeholder="Procurar pelo nome, email ou telefone" className={cn(FIELD, "w-full pl-9")} /></label>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {rows.map(s => { const who = pick(closer, s.id, mine.closerId); return <li key={s.id} className="space-y-2 px-3.5 py-3 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="w-[42px] shrink-0 text-xs tabular-nums text-muted-foreground" title={fullWhen(s.at)}>{day(s.at)}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.buyer || s.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{[s.product, payLabel(s), s.contacted ? `contactado por ${s.contacted}` : ""].filter(Boolean).join(" · ")}</span></span>
                    <span className="shrink-0 text-right font-semibold tabular-nums">{formatSaleAmount(s.cents)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:pl-[54px]">
                    {seller(who, v => setCloser(m => ({ ...m, [s.id]: v })), SMALL)}
                    {isRecovery(staff, who) ? <span className="flex-1 text-xs text-muted-foreground">Recuperação de venda</span> : sdrPick(pick(sdr, s.id, mine.sdrId), v => setSdr(m => ({ ...m, [s.id]: v })), SMALL)}
                    <Button size="sm" disabled={busy !== null} onClick={() => registerPaid(s.id)}>{busy === s.id ? "A registar…" : "Registar"}</Button>
                  </div>
                </li>; })}
                {!rows.length && <li><Empty loading={q.isLoading} error={q.isError} text={range ? (needle ? "Nenhum pagamento com esse nome neste período." : "Nenhum pagamento por registar neste período.") : "Escolhe as datas."} /></li>}
              </ul>
            </div>
          </details>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-6 py-4">
          {missing && f.name ? <p className="mr-auto text-xs text-muted-foreground">{missing}</p> : null}
          <Button variant="ghost" disabled={busy !== null} onClick={() => setOpen(false)}>Cancelar</Button>
          <Button disabled={busy !== null || Boolean(missing)} onClick={registerManual}>{busy === "manual" ? "A registar…" : "Registar venda"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
