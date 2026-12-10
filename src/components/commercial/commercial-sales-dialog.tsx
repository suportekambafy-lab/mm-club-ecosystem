import { useState } from "react";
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
const when = (iso: string) => new Date(iso).toLocaleString("pt-PT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });

/**
 * Vendas do período, uma a uma: as que contam para o Comercial e as que ficam de fora.
 * O super admin corrige aqui um pagamento MMpay que esteja no lado errado.
 */
export function CommercialSalesDialog({ range, label, open, onOpenChange }: { range: Range | null; label: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listCommercialSales);
  const setFn = useServerFn(setSaleCommercial);
  const q = useQuery({ queryKey: ["commercial-sales-list", range?.fromIso, range?.toIso], queryFn: () => listFn({ data: range! }), enabled: open && Boolean(range) });
  const [tab, setTab] = useState<"in" | "out">("in");
  const [seller, setSeller] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const t = q.data?.totals;
  const rows = (q.data?.sales ?? []).filter(s => s.counts === (tab === "in"));

  async function change(paymentId: string, commercial: boolean) {
    const sellerId = commercial ? seller[paymentId] : null;
    if (commercial && !sellerId) { toast.error("Escolhe quem fez a venda."); return; }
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
  const inside = t ? [["Closer", t.closer], ["Fecho à mão", t.manual], ["Recuperação", t.recuperacao]] as const : [];

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[88vh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 p-0">
      <div className="border-b border-border p-5">
        <DialogTitle className="text-base">Vendas · {label}</DialogTitle>
        <DialogDescription className="mt-1 text-xs">Contam para o Comercial as vendas de closer, os fechos à mão e os checkouts recuperados. Vendas diretas (links e lives), do suporte e prestações ficam de fora.</DialogDescription>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {([["in", "Contam no Comercial", t?.commercialCents, t?.commercialCount, inside], ["out", "Ficam de fora", t?.outsideCents, t?.outsideCount, outside]] as const).map(([key, title, cents, count, parts]) => <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={cn("rounded-xl border p-3 text-left transition-colors", tab === key ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40")}>
            <span className="block text-xs text-muted-foreground">{title}</span>
            <span className="mt-1 block text-lg font-semibold tabular-nums">{t ? formatSaleAmount(cents ?? 0) : "…"}<span className="ml-1.5 text-xs font-normal text-muted-foreground">{t ? `${count} ${count === 1 ? "venda" : "vendas"}` : ""}</span></span>
            <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{parts.map(([name, v]) => `${name} ${formatSaleAmount(v.cents)}`).join(" · ")}</span>
          </button>)}
        </div>
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
        {rows.map(s => <li key={`${s.kind}:${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
          <span className="w-[86px] shrink-0 text-xs tabular-nums text-muted-foreground">{when(s.at)}</span>
          <span className="min-w-0 flex-1 basis-40">
            <span className="block truncate font-medium">{s.buyer || s.email || "Cliente"}</span>
            <span className="block truncate text-xs text-muted-foreground">{[s.product, `${ORIGIN_LABEL[s.origin]}${s.seller ? ` · ${s.seller}` : ""}`].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="w-24 shrink-0 text-right font-semibold tabular-nums">{formatSaleAmount(s.cents)}</span>
          <span className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-[250px]">
            {s.kind === "mmpay" && s.origin === "closer" && <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy === s.id} onClick={() => change(s.id, false)}>Tirar do Comercial</Button>}
            {s.kind === "mmpay" && (s.origin === "direta" || s.origin === "suporte") && <>
              <select aria-label="Quem vendeu" value={seller[s.id] ?? ""} onChange={e => setSeller(v => ({ ...v, [s.id]: e.target.value }))} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs">
                <option value="">Quem vendeu?</option>
                {(q.data?.staff ?? []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <Button size="sm" className="h-8 text-xs" disabled={busy === s.id} onClick={() => change(s.id, true)}>Contar</Button>
            </>}
            {s.kind === "lead" && s.leadId && <Button asChild size="sm" variant="outline" className="h-8 text-xs"><Link to="/comercial/aplicacoes" search={{ lead: s.leadId }}>Abrir lead</Link></Button>}
            {s.origin === "recuperacao" && <span className="text-xs text-muted-foreground">Contactado antes de pagar</span>}
          </span>
        </li>)}
        {q.data && !rows.length && <li className="py-10 text-center text-sm text-muted-foreground">{tab === "in" ? "Ainda sem vendas do Comercial neste período." : "Nada ficou de fora neste período."}</li>}
        {!q.data && <li className="py-10 text-center text-sm text-muted-foreground">{q.isError ? "Não foi possível carregar as vendas." : "A carregar…"}</li>}
      </ul>
    </DialogContent>
  </Dialog>;
}
