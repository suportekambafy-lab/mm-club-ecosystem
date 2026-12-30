import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listCommercialSales, setSaleCommercial, setSalePeople } from "@/lib/commercial/commercial-sales.functions";
import { registerPaidSale } from "@/lib/commercial/register-sale.functions";
import { isRecovery } from "@/lib/commercial/register-sale-rules";
import type { webinarSales } from "@/lib/commercial/webinar.functions";
import { saleMoment, scopeChange } from "@/lib/commercial/sale-scope-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { cn } from "@/lib/utils";

type WebinarData = Awaited<ReturnType<typeof webinarSales>>;
type Sale = WebinarData["list"][number];

/** O servidor guarda as vendas do /webinar 20 s; só depois disso é que uma nova leitura traz a alteração. */
const SERVER_CACHE_MS = 21_000;
const FIELD = "mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";

/**
 * Webinar › Vendas (Victor, 28/12/2026): em cada pagamento MMpay diz-se se a venda também é do Comercial, com
 * quem vendeu e o SDR. No /webinar conta sempre; "do Comercial" soma-a também no bruto e no líquido do Comercial.
 */
export function SaleScopeButton({ sale }: { sale: Sale }) {
  const [open, setOpen] = useState(false);
  if (sale.kind !== "mmpay") return null;
  return <>
    <Button type="button" size="sm" variant="outline" className="h-8 whitespace-nowrap px-2.5 text-xs" aria-label={`Ajustar se a venda de ${sale.buyer || sale.email || "cliente"} é do Comercial`} onClick={() => setOpen(true)}>
      {sale.commercial ? "Comercial" : "É do Comercial?"}
    </Button>
    {open && <ScopeDialog sale={sale} onClose={() => setOpen(false)} />}
  </>;
}

function ScopeDialog({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listCommercialSales);
  const registerFn = useServerFn(registerPaidSale);
  const peopleFn = useServerFn(setSalePeople);
  const scopeFn = useServerFn(setSaleCommercial);
  // A mesma leitura do Comercial, só no instante desta venda: traz a equipa, quem vendeu e o SDR.
  const q = useQuery({ queryKey: ["webinar-sale-scope", sale.id, sale.at], queryFn: () => listFn({ data: saleMoment(sale.at) }), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const current = q.data?.sales.find(s => s.kind === "mmpay" && s.id === sale.id) ?? null;
  const staff = q.data?.staff ?? [];
  const [commercial, setCommercial] = useState(sale.commercial);
  const [picked, setPicked] = useState<{ closerId?: string; sdrId?: string }>({});
  const [busy, setBusy] = useState(false);
  const closerId = picked.closerId ?? current?.sellerId ?? "";
  const recovery = isRecovery(staff, closerId || null);
  const sdrId = recovery ? "" : picked.sdrId ?? current?.sdrId ?? "";
  const change = current ? scopeChange({ commercial: current.counts, closerId: current.sellerId ?? "", sdrId: current.sdrId ?? "" }, { commercial, closerId, sdrId }) : null;

  async function save() {
    if (!change) return;
    setBusy(true);
    try {
      const people = { closerId: closerId || null, sdrId: sdrId || null };
      if (change === "register") await registerFn({ data: { paymentId: sale.id, ...people } });
      else if (change === "people") await peopleFn({ data: { kind: "mmpay", id: sale.id, ...people } });
      else await scopeFn({ data: { paymentId: sale.id, commercial: false } });
      toast.success(change === "direct" ? "A venda saiu do Comercial e fica só no Webinar." : change === "people" ? "Alterações guardadas." : "A venda já conta no Comercial.");
      // Mostra logo o lado certo; os totais vêm na leitura seguinte.
      qc.setQueriesData<WebinarData>({ queryKey: ["webinar-sales", "v2"] }, d => d && Array.isArray(d.list)
        ? { ...d, list: d.list.map(x => (x.kind === "mmpay" && x.id === sale.id ? { ...x, commercial, origin: commercial ? "closer" as const : "direta" as const } : x)) } : d);
      void qc.invalidateQueries({ predicate: k => typeof k.queryKey[0] === "string" && (k.queryKey[0].startsWith("commercial-") || k.queryKey[0] === "aplicacao-leads" || k.queryKey[0] === "mmpay-subs") });
      setTimeout(() => void qc.invalidateQueries({ predicate: k => typeof k.queryKey[0] === "string" && k.queryKey[0].startsWith("webinar-") }), SERVER_CACHE_MS);
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível guardar."); setBusy(false); }
  }

  const option = (on: boolean) => cn("rounded-xl border p-3 text-left transition-colors", on ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40");
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>{sale.buyer || sale.email || "Venda"}</DialogTitle>
        <DialogDescription>{[sale.product, formatSaleAmount(sale.cents)].filter(Boolean).join(", ")}. Conta sempre no total do Webinar.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Esta venda é do Comercial?">
          <button type="button" aria-pressed={commercial} onClick={() => setCommercial(true)} className={option(commercial)}><span className="block font-semibold">É do Comercial</span><span className="mt-1 block text-xs text-muted-foreground">Soma no bruto e no líquido do Comercial</span></button>
          <button type="button" aria-pressed={!commercial} onClick={() => setCommercial(false)} className={option(!commercial)}><span className="block font-semibold">Só do Webinar</span><span className="mt-1 block text-xs text-muted-foreground">Venda direta, sem comissão</span></button>
        </div>
        {q.isLoading && <p className="text-xs text-muted-foreground">A carregar a equipa…</p>}
        {(q.isError || (q.data && !current)) && <p className="text-xs text-destructive">Não foi possível carregar esta venda. Fecha e tenta outra vez.</p>}
        {commercial && current && <div className="grid grid-cols-2 gap-3">
          <label className="block text-[13px] font-medium">Quem vendeu
            <select value={closerId} onChange={e => setPicked(p => ({ ...p, closerId: e.target.value }))} className={FIELD}><option value="">Sem closer</option>{staff.map(p => <option key={p.id} value={p.id}>{p.kind === "suporte" ? `${p.name} · recuperação` : p.name}</option>)}</select></label>
          {recovery
            ? <p className="self-end pb-1 text-xs text-muted-foreground">Recuperação de venda: sem SDR.</p>
            : <label className="block text-[13px] font-medium">SDR
              <select value={sdrId} onChange={e => setPicked(p => ({ ...p, sdrId: e.target.value }))} className={FIELD}><option value="">Sem SDR</option>{staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        </div>}
        {!commercial && current?.counts && <p className="text-xs text-muted-foreground">Sai do bruto e do líquido do Comercial e fica sem closer e SDR.{current.leadId ? " O lead volta a Em contacto." : ""}</p>}
      </div>
      <DialogFooter className="gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="button" disabled={busy || !change} onClick={save}>{busy ? "A guardar…" : "Guardar"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
