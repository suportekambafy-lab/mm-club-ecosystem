import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { listCommercialSales, setSaleCommercial } from "@/lib/commercial/commercial-sales.functions";
import { ORIGIN_LABEL } from "@/lib/commercial/commercial-scope-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { cn } from "@/lib/utils";

type Range = { fromIso: string; toIso: string };
/** Como foi paga: Klarna, cartão à vista, ou plano parcelado com as prestações já pagas. */
function payLabel(s: { method: string | null; plan: { paid: number; cycles: number | null } | null; kind: string }) {
  if (s.kind === "lead") return "Registada à mão";
  const method = s.method ? (/card/i.test(s.method) ? "Cartão" : s.method.charAt(0).toUpperCase() + s.method.slice(1)) : "";
  if (s.plan) return `${method || "Cartão"} · recorrente ${s.plan.paid}/${s.plan.cycles ?? "…"}`;
  return method ? `${method} · à vista` : "";
}

const when = (iso: string) => new Date(iso).toLocaleString("pt-PT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });

/**
 * Vendas do período, uma a uma: as que contam para o Comercial e as que ficam de fora.
 * O super admin corrige aqui um pagamento MMpay que esteja no lado errado.
 */
export function CommercialSalesList({ range, enabled = true, intro, className }: { range: Range | null; enabled?: boolean; intro?: ReactNode; className?: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listCommercialSales);
  const setFn = useServerFn(setSaleCommercial);
  const q = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listFn({ data: range! }), enabled: enabled && Boolean(range), refetchInterval: 60_000 });
  const [tab, setTab] = useState<"in" | "out">("in");
  const [seller, setSeller] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const t = q.data?.totals;
  const rows = (q.data?.sales ?? []).filter(s => s.counts === (tab === "in"));

  async function change(paymentId: string, commercial: boolean) {
    const sellerId = commercial ? seller[paymentId] || null : null;
    setBusy(paymentId);
    try {
      await setFn({ data: { paymentId, commercial, sellerId } });
      await Promise.all(["commercial-sales-list", "commercial-monthly-goal", "commercial-revenue-daily", "commercial-revenue-range", "commercial-sales-by-channel"].map(k => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(commercial ? "Venda passou a contar no Comercial." : "Venda saiu do Comercial.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível guardar.");
    } finally { setBusy(null); }
  }

  const outside = t ? [["Diretas (links e lives)", t.direta], ["Suporte", t.suporte], ["Prestações", t.prestacao]] as const : [];
  const inside = t ? [["Já recebido", { cents: t.cashCents }], ["A receber", { cents: t.commercialCents - t.cashCents }], ["Fechos à mão", t.manual]] as const : [];

  return <div className={cn("flex min-h-0 flex-col", className)}>
    <div className="border-b border-border pb-5">
      {intro}
      <div className="grid grid-cols-2 gap-2">
        {([["in", "Contam no Comercial", t?.commercialCents, t?.commercialCount, inside], ["out", "Ficam de fora", t?.outsideCents, t?.outsideCount, outside]] as const).map(([key, title, cents, count, parts]) => <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={cn("rounded-xl border p-3 text-left transition-colors", tab === key ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40")}>
          <span className="block text-xs text-muted-foreground">{title}</span>
          <span className="mt-1 block text-lg font-semibold tabular-nums">{t ? formatSaleAmount(cents ?? 0) : "…"}<span className="ml-1.5 text-xs font-normal text-muted-foreground">{t ? `${count} ${count === 1 ? "venda" : "vendas"}` : ""}</span></span>
          <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{parts.map(([name, v]) => `${name} ${formatSaleAmount(v.cents)}`).join(" · ")}</span>
        </button>)}
      </div>
    </div>
    <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
      {rows.map(s => <li key={`${s.kind}:${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
        <span className="w-[86px] shrink-0 text-xs tabular-nums text-muted-foreground">{when(s.at)}</span>
        <span className="min-w-0 flex-1 basis-40">
          <span className="block truncate font-medium">{s.buyer || s.email || "Cliente"}</span>
          <span className="block truncate text-xs text-muted-foreground">{[s.product, payLabel(s), `${ORIGIN_LABEL[s.origin]}${s.seller ? ` · ${s.seller}` : ""}`, s.contacted ? `contactado por ${s.contacted} antes de pagar` : ""].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="w-28 shrink-0 text-right font-semibold tabular-nums">{formatSaleAmount(s.counts ? s.grossCents : s.cents)}{s.counts && s.cents < s.grossCents && <span className="block text-[11px] font-normal text-muted-foreground">entrou {formatSaleAmount(s.cents)}</span>}</span>
        <span className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-[250px]">
          {s.kind === "mmpay" && s.origin === "closer" && !s.byLead && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy === s.id} onClick={() => change(s.id, false)}>Tirar do Comercial</Button>}
          {s.kind === "mmpay" && (s.origin === "direta" || s.origin === "suporte") && <>
            <select aria-label="Quem vendeu" value={seller[s.id] ?? ""} onChange={e => setSeller(v => ({ ...v, [s.id]: e.target.value }))} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs">
              <option value="">Sem vendedor</option>
              {(q.data?.staff ?? []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <Button size="sm" className="h-8 text-xs" disabled={busy === s.id} onClick={() => change(s.id, true)}>Contar</Button>
          </>}
          {s.byLead && s.leadId && <Button asChild size="sm" variant="outline" className="h-8 text-xs"><Link to="/comercial/aplicacoes" search={{ lead: s.leadId }}>Abrir lead</Link></Button>}
        </span>
      </li>)}
      {q.data && !rows.length && <li className="py-10 text-center text-sm text-muted-foreground">{tab === "in" ? "Ainda sem vendas do Comercial neste período." : "Nada ficou de fora neste período."}</li>}
      {!q.data && <li className="py-10 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar as vendas." : range ? "A carregar…" : "Escolhe as datas."}</li>}
    </ul>
  </div>;
}

const RULE = "Contam os leads fechados no CRM (na data do fecho) e os pagamentos que marcares aqui com \"Contar\". O valor é o contratado; quando é parcelado, vês ao lado o que já entrou. Vendas diretas (links e lives), do suporte e prestações soltas ficam de fora.";

export function CommercialSalesDialog({ range, label, open, onOpenChange }: { range: Range | null; label: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[88vh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 p-5">
      <CommercialSalesList range={range} enabled={open} className="min-h-0 flex-1" intro={<>
        <DialogTitle className="text-base">Vendas · {label}</DialogTitle>
        <DialogDescription className="mb-4 mt-1 text-xs">{RULE}</DialogDescription>
      </>} />
    </DialogContent>
  </Dialog>;
}

export const COMMERCIAL_SALES_RULE = RULE;
