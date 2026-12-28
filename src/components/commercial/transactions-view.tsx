import { Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listCommercialTransactions, type CommercialTransaction } from "@/lib/commercial/transactions.functions";
import { countryFlag, countryFromPhone, findCountry } from "@/lib/mmpay/countries";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertCircle, Copy, Download, Loader2, Mail, MessageCircle, Phone } from "lucide-react";
import { klarnaCountryNote } from "@/lib/mmpay/klarna-failure";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TX_LEAD_STATUS as LEAD_STATUS, TX_STATUS as STATUS, filterTransactions, transactionsCsv, type AreaFilter, type PayFilter } from "@/lib/commercial/transactions-export";
import { lisbonDay } from "@/lib/commercial/period-range";

export const txOptions = queryOptions({ queryKey: ["commercial-transactions"], queryFn: () => listCommercialTransactions(), refetchInterval: 30_000 });
const AREA_FILTERS: [AreaFilter, string][] = [["all", "Todas as vendas"], ["comercial", "Comercial"], ["webinar", "Webinar"]];
const PAY_FILTERS: [PayFilter, string][] = [["all", "Todas"], ["paid", "Pagas"], ["unpaid", "Não pagas"]];

/**
 * Transações MMpay e assinaturas: quem pagou e quem tentou pagar. Página própria em /comercial/transacoes
 * (botão no menu, abaixo de Vendas). `embedded` tira o cabeçalho, para caber dentro de outra página (Webinar).
 */
export function TransactionsView({ embedded }: { embedded?: boolean }) {
  const { data } = useSuspenseQuery(txOptions);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [pay, setPay] = useState<PayFilter>("all");
  const [area, setArea] = useState<AreaFilter>("all");
  const [onlyLeads, setOnlyLeads] = useState(false);
  const [open, setOpen] = useState<CommercialTransaction | null>(null);
  const [exporting, setExporting] = useState(false);
  const filters = useMemo(() => ({ q, status, pay, area, onlyLeads }), [q, status, pay, area, onlyLeads]);
  const rows = useMemo(() => filterTransactions(data, filters), [data, filters]);
  const paid = rows.filter(r => r.status === "paid").reduce((s, r) => s + r.amountCents, 0);
  /** Vai buscar todas as transações (o ecrã só tem as mais recentes) e exporta as que passam nos filtros. */
  async function exportExcel() {
    setExporting(true);
    try {
      const list = filterTransactions(await listCommercialTransactions({ data: { all: true } }), filters);
      if (!list.length) { toast.error("Não há transações para exportar com estes filtros"); return; }
      const url = URL.createObjectURL(new Blob([transactionsCsv(list)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = `transacoes-mm-club-${lisbonDay(new Date())}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success(list.length === 1 ? "1 transação exportada" : `${list.length} transações exportadas`);
    } catch { toast.error("Não foi possível exportar. Tenta outra vez."); }
    finally { setExporting(false); }
  }
  const fmt = (c: number, cur = "EUR") => new Intl.NumberFormat("pt-PT", { style: "currency", currency: cur }).format(c / 100);
  return <div className={embedded ? "" : "commercial-enter"}>
    {!embedded && <>
      <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Transações</h1>
      <p className="mt-1 text-sm text-muted-foreground">Todos os pagamentos e tentativas de pagamento, para confirmares se uma venda aconteceu.</p>
    </>}
    <div className="mt-2 flex items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{rows.length} transações · {fmt(paid)} pagos</p>
      <Button type="button" variant="outline" size="sm" disabled={exporting || !rows.length} onClick={() => void exportExcel()}>{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{exporting ? "A exportar…" : "Exportar Excel"}</Button>
    </div>
    <div className="my-6 flex flex-wrap items-center gap-3">
      <div role="tablist" aria-label="De onde é a venda" className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1">
        {AREA_FILTERS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={area === k} onClick={() => setArea(k)} className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", area === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
      </div>
      <div role="tablist" aria-label="Pagamento" className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1">
        {PAY_FILTERS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={pay === k} onClick={() => { setPay(k); setStatus("all"); }} className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", pay === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
      </div>
      <Input placeholder="Procurar nome, email, telefone ou produto" value={q} onChange={e => setQ(e.target.value)} className="max-w-xs" />
      <select value={status} onChange={e => setStatus(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm"><option value="all">Todos os estados</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={onlyLeads} onChange={e => setOnlyLeads(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />Só leads do pipeline</label>
    </div>
    <div className="overflow-x-auto rounded-lg border border-border bg-card"><table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-border">{["Data", "Cliente", "Produto", "Origem", "Método", "Valor", "Estado"].map(h => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 500).map(r => <tr key={r.id} tabIndex={0} role="button" aria-label={`Ver detalhes da transação de ${r.buyer || r.email || "cliente"}`} onClick={() => setOpen(r)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(r); } }} className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
        <td className="whitespace-nowrap px-4 py-3">{new Date(r.date).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" })}</td>
        <td className="px-4 py-3"><p className="font-medium">{r.buyer || "—"}{r.leadId && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Lead · {LEAD_STATUS[r.leadStatus ?? ""] ?? r.leadStatus ?? "pipeline"}</span>}</p><p className="text-xs text-muted-foreground">{r.email}</p></td>
        <td className="px-4 py-3">{r.product || "—"}</td>
        <td className="px-4 py-3">{r.source}</td>
        <td className="px-4 py-3 capitalize">{r.method || "—"}</td>
        <td className="whitespace-nowrap px-4 py-3 font-medium">{fmt(r.amountCents, r.currency)}</td>
        <td className="px-4 py-3"><Badge variant={r.status === "paid" ? "default" : "secondary"}>{STATUS[r.status] ?? r.status}</Badge>{r.failureReason && <p className="mt-1 max-w-[220px] truncate text-xs text-muted-foreground" title={r.failureReason}>{shortReason(r.failureCode)}</p>}</td>
      </tr>)}</tbody></table>
      {!rows.length && <p className="p-8 text-center text-sm text-muted-foreground">Sem transações.</p>}
    </div>
    <Sheet open={!!open} onOpenChange={v => { if (!v) setOpen(null); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        {open && <TransactionDetails r={open} fmt={fmt} />}
      </SheetContent>
    </Sheet>
  </div>;
}

const CHANNEL: Record<string, string> = { direta: "Venda direta", closer: "Closer", sdr: "SDR", suporte: "Atendimento" };
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" }) : "—");

function copy(text: string, label: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success(`${label} copiado`), () => toast.error("Não foi possível copiar"));
}

function TransactionDetails({ r, fmt }: { r: CommercialTransaction; fmt: (c: number, cur?: string) => string }) {
  const country = findCountry(r.country) ?? countryFromPhone(r.phone);
  const place = [r.city, country ? `${countryFlag(country.code)} ${country.name}` : r.country].filter(Boolean).join(", ");
  const digits = (r.phone ?? "").replace(/\D/g, "");
  const first = (r.buyer ?? "").trim().split(/\s+/)[0] || "";
  const wa = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(`Olá${first ? ` ${first}` : ""}, aqui é da equipa do MM Club.`)}` : null;
  return <>
    <SheetHeader className="pr-8 text-left">
      <SheetTitle>{r.buyer || r.email || "Cliente"}</SheetTitle>
      <SheetDescription>{r.product || r.source} · {fmtDate(r.date)}</SheetDescription>
    </SheetHeader>
    <div className="mt-5 flex items-baseline justify-between gap-3 rounded-lg border border-border bg-muted/40 p-4">
      <span className="text-2xl font-semibold tabular-nums">{fmt(r.amountCents, r.currency)}</span>
      <Badge variant={r.status === "paid" ? "default" : "secondary"}>{STATUS[r.status] ?? r.status}</Badge>
    </div>

    {r.failureReason && <FailureBox r={r} />}

    <h3 className="mt-6 text-xs font-medium uppercase tracking-wide text-muted-foreground">Contacto</h3>
    <dl className="mt-2 divide-y divide-border rounded-lg border border-border">
      <Row label="Nome" value={r.buyer} />
      <Row label="Email" value={r.email} copyLabel="Email" />
      <Row label="Telefone" value={r.phone} copyLabel="Telefone" />
      <Row label="País" value={place || null} />
    </dl>
    {r.leadId && <Button asChild variant="outline" size="sm" className="mt-3 w-full"><Link to="/comercial/aplicacoes" search={{ lead: r.leadId }}>Abrir lead no pipeline · {LEAD_STATUS[r.leadStatus ?? ""] ?? r.leadStatus ?? ""}</Link></Button>}
    {(r.email || wa) && <div className="mt-3 grid grid-cols-3 gap-2">
      {wa ? <a href={wa} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-1 rounded-lg border border-border p-3 text-xs font-medium hover:bg-muted"><MessageCircle className="h-4 w-4" />WhatsApp</a> : <span />}
      {digits ? <a href={`tel:+${digits}`} className="flex flex-col items-center gap-1 rounded-lg border border-border p-3 text-xs font-medium hover:bg-muted"><Phone className="h-4 w-4" />Ligar</a> : <span />}
      {r.email ? <a href={`mailto:${r.email}`} className="flex flex-col items-center gap-1 rounded-lg border border-border p-3 text-xs font-medium hover:bg-muted"><Mail className="h-4 w-4" />Email</a> : <span />}
    </div>}

    <h3 className="mt-6 text-xs font-medium uppercase tracking-wide text-muted-foreground">Pagamento</h3>
    <dl className="mt-2 divide-y divide-border rounded-lg border border-border">
      <Row label="Produto" value={r.product} />
      <Row label="Origem" value={r.source} />
      <Row label="Método" value={r.method ? r.method.charAt(0).toUpperCase() + r.method.slice(1) : null} />
      {r.installment && <Row label="Prestação" value={r.installment} />}
      <Row label="Criada" value={fmtDate(r.createdAt)} />
      <Row label="Paga" value={r.paidAt ? fmtDate(r.paidAt) : null} />
      <Row label="Venda de" value={r.commercial ? "Comercial" : "Webinar ou venda direta"} />
      {r.channel && <Row label="Canal" value={CHANNEL[r.channel] ?? r.channel} />}
      {r.seller && <Row label="Vendedor" value={r.seller} />}
      {r.linkCode && <Row label="Link MMpay" value={`/pagar/${r.linkCode}`} copyLabel="Link" copyValue={`https://mmclub.pt/pagar/${r.linkCode}`} />}
      {r.reference && <Row label="Referência" value={r.reference} copyLabel="Referência" mono />}
    </dl>
  </>;
}

/** Etiqueta curta do motivo na tabela; o texto completo aparece ao abrir a transação. */
function shortReason(code: string | null): string {
  if (!code) return "Ver motivo";
  if (code === "klarna_closed") return "Fechou a Klarna";
  if (code === "klarna_declined" || code.endsWith("_rejected")) return "Recusado pela Klarna";
  if (code === "klarna_not_available") return "Klarna não disponível";
  if (code === "klarna_invalid_fields") return "Dados a corrigir";
  if (code === "klarna_no_answer") return "Saiu da página";
  if (code === "klarna_sdk_error") return "Klarna não abriu";
  if (code.endsWith("_not_found")) return "Autorização expirou";
  if (code.endsWith("_unauthorized") || code.endsWith("_not_configured") || code.endsWith("_merchant_inactive")) return "Problema na conta Klarna";
  return "Erro da Klarna";
}

function FailureBox({ r }: { r: CommercialTransaction }) {
  const phoneCountry = countryFromPhone(r.phone);
  const note = r.failureCode === "klarna_closed" ? null : klarnaCountryNote(phoneCountry?.code, phoneCountry?.name);
  return <div className="mt-4 flex gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
    <div>
      <p className="font-medium">Porque não foi pago</p>
      <p className="mt-1 text-muted-foreground">{r.failureReason}</p>
      {note && <p className="mt-2 text-muted-foreground">{note}</p>}
    </div>
  </div>;
}

function Row({ label, value, copyLabel, copyValue, mono }: { label: string; value: string | null; copyLabel?: string; copyValue?: string; mono?: boolean }) {
  return <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
    <dt className="shrink-0 text-muted-foreground">{label}</dt>
    <dd className={`flex min-w-0 items-center gap-2 text-right font-medium ${mono ? "font-mono text-xs" : ""}`}>
      <span className="truncate" title={value ?? undefined}>{value || "—"}</span>
      {value && copyLabel && <button type="button" onClick={() => copy(copyValue ?? value, copyLabel)} className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Copiar ${copyLabel.toLowerCase()}`}><Copy className="h-3.5 w-3.5" /></button>}
    </dd>
  </div>;
}
