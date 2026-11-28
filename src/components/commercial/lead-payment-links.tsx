import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Link2, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { listMmpayLinks } from "@/lib/mmpay.functions";
import {
  createLeadPaymentLink,
  listLeadPaymentLinks,
} from "@/lib/commercial/lead-payment.functions";
import { leadPaymentUrl } from "@/lib/commercial/sales-channel-rules";
import { formatSaleAmount } from "@/lib/aplicacao/sale-rules";

/**
 * Link MMpay só deste lead. Quando o cliente paga, a venda fica do closer
 * e o lead passa a "Fechou" sozinho, com o valor realmente pago.
 */
export function LeadPaymentLinks({
  lead,
  disabled,
}: {
  lead: {
    id: string;
    nome?: string | null;
    whatsapp?: string | null;
    sale_payment_id?: string | null;
  };
  disabled?: boolean;
}) {
  const qc = useQueryClient();
  const create = useServerFn(createLeadPaymentLink);
  const [linkId, setLinkId] = useState("");
  const [busy, setBusy] = useState(false);
  const products = useQuery({
    queryKey: ["mmpay-links"],
    queryFn: () => listMmpayLinks(),
    staleTime: 60_000,
  });
  const refs = useQuery({
    queryKey: ["lead-payment-links", lead.id],
    queryFn: () => listLeadPaymentLinks({ data: { leadId: lead.id } }),
    enabled: !disabled,
  });
  const active = (products.data ?? []).filter((p) => p.active);
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  if (lead.sale_payment_id)
    return (
      <p className="mt-4 rounded-lg p-3 text-sm text-primary ring-1 ring-primary/50">
        Pago pelo link MMpay deste lead. A venda já está contada.
      </p>
    );
  if (disabled) return null;

  async function generate() {
    if (!linkId) return toast.error("Escolhe o produto.");
    setBusy(true);
    try {
      const r = await create({ data: { leadId: lead.id, linkId } });
      await navigator.clipboard
        ?.writeText(leadPaymentUrl(origin, r.code, r.token))
        .catch(() => undefined);
      toast.success("Link criado e copiado.");
      void qc.invalidateQueries({ queryKey: ["lead-payment-links", lead.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro.");
    } finally {
      setBusy(false);
    }
  }

  const first = String(lead.nome ?? "").split(" ")[0];
  const phone = String(lead.whatsapp ?? "").replace(/\D/g, "");
  return (
    <div className="mt-4 rounded-xl p-4 ring-1 ring-border">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Link2 className="h-4 w-4 text-primary" />
        Link de pagamento
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Quando o cliente paga por este link, o lead fecha sozinho e a venda fica tua.
      </p>
      <div className="mt-3 flex gap-2">
        <select
          aria-label="Produto MMpay"
          value={linkId}
          disabled={busy}
          onChange={(e) => setLinkId(e.target.value)}
          className="h-10 min-w-0 flex-1 rounded-md border border-border bg-muted px-2 text-sm text-foreground"
        >
          <option value="">{products.isLoading ? "A carregar…" : "Escolher produto…"}</option>
          {active.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} · {formatSaleAmount(p.totalCents || p.amountCents)}
            </option>
          ))}
        </select>
        <Button size="sm" className="h-10" disabled={busy || !linkId} onClick={generate}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}Gerar link
        </Button>
      </div>
      {(refs.data ?? []).length > 0 && (
        <ul className="mt-3 space-y-2">
          {(refs.data ?? []).map((r) => {
            const url = leadPaymentUrl(origin, r.code, r.token);
            const wa = phone
              ? `https://wa.me/${phone}?text=${encodeURIComponent(`Olá ${first}, aqui está o link para concluíres a tua inscrição: ${url}`)}`
              : null;
            return (
              <li key={r.token} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate" title={url}>
                  {r.title}
                  {r.amountCents ? ` · ${formatSaleAmount(r.amountCents)}` : ""}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(url)
                      .then(() => toast.success("Link copiado."));
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </Button>
                {wa && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={wa} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-3.5 w-3.5" />
                      Enviar
                    </a>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
