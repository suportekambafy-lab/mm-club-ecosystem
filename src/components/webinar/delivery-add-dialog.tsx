import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DELIVERY_SERVICES, SERVICE_LABEL, templateSteps, type DeliverySale, type DeliveryService, type DeliveryView } from "@/lib/commercial/delivery-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";
import { matchesSaleSearch } from "@/lib/commercial/sale-search";
import { cn } from "@/lib/utils";

/** Juntar uma entrega: a partir de uma venda que não foi reconhecida pelo nome, ou de um cliente sem venda aqui. */
export function AddDeliveryDialog({ service: initial, sales, deliveries, onClose, onAdd }: { service: DeliveryService; sales: DeliverySale[]; deliveries: DeliveryView[]; onClose: () => void; onAdd: (d: DeliveryView) => void }) {
  const [service, setService] = useState(initial);
  const [needle, setNeedle] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const taken = new Set(deliveries.filter((d) => d.service === service).flatMap((d) => d.saleKeys));
  const found = sales.filter((s) => !taken.has(s.key) && matchesSaleSearch(s, needle)).slice(0, needle.trim() ? 20 : 5);
  const add = (from: { name: string; email: string | null; phone: string | null; boughtAt: string; sale?: DeliverySale }) => onAdd({
    id: `${service}-${crypto.randomUUID()}`, service, saleKeys: from.sale ? [from.sale.key] : [], sales: from.sale ? [from.sale] : [], rev: null,
    name: from.name, email: from.email, phone: from.phone, boughtAt: from.boughtAt, startedAt: null, dueOn: null, deliveredAt: null, dismissedAt: null, link: "", notes: "", steps: templateSteps(service),
  });

  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent aria-describedby={undefined} className="admin-shell commercial-shell max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl bg-background text-foreground">
      <DialogTitle>Nova entrega</DialogTitle>
      <div role="radiogroup" aria-label="Serviço" className="flex gap-0.5 rounded-xl border border-border p-1">
        {DELIVERY_SERVICES.map((s) => <button key={s} type="button" role="radio" aria-checked={service === s} onClick={() => setService(s)} className={cn("min-h-10 flex-1 rounded-lg px-3 text-sm font-medium", service === s ? "bg-primary/10 text-primary" : "text-muted-foreground")}>{SERVICE_LABEL[s]}</button>)}
      </div>
      <section>
        <h3 className="text-sm font-semibold">Escolher uma venda</h3>
        <label className="relative mt-2 block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Procurar venda" className="pl-9" placeholder="Nome, email ou telefone" value={needle} onChange={(e) => setNeedle(e.target.value)} /></label>
        <ul className="mt-1.5 max-h-56 divide-y divide-border/60 overflow-y-auto">
          {found.map((s) => <li key={s.key}><button type="button" onClick={() => add({ name: s.buyer || s.email || "Cliente", email: s.email, phone: s.phone, boughtAt: s.at, sale: s })} className="flex w-full items-center justify-between gap-3 rounded-md px-1 py-2 text-left text-sm hover:bg-accent">
            <span className="min-w-0"><span className="block truncate font-medium">{s.buyer || s.email || "Cliente"}</span><span className="block truncate text-xs text-muted-foreground">{new Date(s.at).toLocaleDateString("pt-PT")} · {s.product ?? "Fecho à mão"}</span></span>
            <span className="shrink-0 tabular-nums">{formatSaleAmount(s.cents)}</span></button></li>)}
          {!found.length && <li className="py-3 text-sm text-muted-foreground">Nenhuma venda encontrada desde outubro.</li>}
        </ul>
      </section>
      <form className="space-y-3 border-t border-border pt-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add({ name: name.trim(), email: email.trim() || null, phone: phone.trim() || null, boughtAt: new Date().toISOString() }); }}>
        <h3 className="text-sm font-semibold">Ou escrever à mão</h3>
        <Input aria-label="Nome do cliente" placeholder="Nome do cliente" required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input aria-label="Email" type="email" placeholder="Email (opcional)" maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input aria-label="Telefone" type="tel" placeholder="+351… (opcional)" maxLength={60} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={!name.trim()}>Juntar cliente</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
