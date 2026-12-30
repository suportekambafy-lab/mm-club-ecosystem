/** Filtros das Transações e ficheiro para o Excel (pedido do Victor, 28/12/2026): exporta o mesmo que está filtrado no ecrã. */
import { countryFromPhone, findCountry } from "@/lib/mmpay/countries";
import { toExcelCsv } from "./performance-rules";
import { toInternationalPhone } from "./phone-display";
import { STAGE_LABEL } from "./pipeline-rules";
import type { CommercialTransaction } from "./transactions.functions";

export const TX_STATUS: Record<string, string> = { paid: "Pago", pending: "Pendente", failed: "Falhou", expired: "Expirado", canceled: "Cancelado", cancelled: "Cancelado", refunded: "Reembolsado", partially_refunded: "Reemb. parcial", chargeback: "Chargeback", authorized: "Autorizado", processing: "Em processamento" };
export const TX_LEAD_STATUS: Record<string, string> = { ...STAGE_LABEL, incompleto: "Incompleto" };

export type AreaFilter = "all" | "comercial" | "webinar";
export type PayFilter = "all" | "paid" | "unpaid";
export type TransactionFilters = { q: string; status: string; pay: PayFilter; area: AreaFilter; onlyLeads: boolean };

export function filterTransactions(data: CommercialTransaction[], { q, status, pay, area, onlyLeads }: TransactionFilters): CommercialTransaction[] {
  const needle = q.toLowerCase();
  return data.filter(r => (area === "all" || r.commercial === (area === "comercial")) && (status === "all" || r.status === status) && (pay === "all" || (r.status === "paid") === (pay === "paid")) && (!onlyLeads || r.leadId) && `${r.buyer ?? ""} ${r.email ?? ""} ${r.phone ?? ""} ${r.product ?? ""}`.toLowerCase().includes(needle));
}

/** "(+351) 912 345 678": com parênteses o Excel não o lê como número nem como fórmula. */
const phoneCell = (label: string) => label.replace(/^(\+\d+)/, "($1)");

export function transactionsCsv(rows: CommercialTransaction[]): string {
  const tz = "Europe/Lisbon";
  return toExcelCsv([
    ["Data", "Hora", "Cliente", "Email", "Telefone", "País", "Produto", "Prestação", "Origem", "Método", "Valor", "Moeda", "Estado", "Motivo", "Venda de", "Vendedor", "Lead", "Referência"],
    ...rows.map(r => {
      const at = new Date(r.date);
      const phone = toInternationalPhone(r.phone);
      return [
        at.toLocaleDateString("pt-PT", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" }),
        at.toLocaleTimeString("pt-PT", { timeZone: tz, hour: "2-digit", minute: "2-digit" }),
        r.buyer ?? "", r.email ?? "", phoneCell(phone?.label ?? ""),
        (findCountry(r.country) ?? countryFromPhone(phone?.e164 ?? null))?.name ?? r.country ?? "",
        r.product ?? "", r.installment ?? "", r.source,
        r.method ? r.method.charAt(0).toUpperCase() + r.method.slice(1) : "",
        (r.amountCents / 100).toFixed(2).replace(".", ","), r.currency.toUpperCase(),
        TX_STATUS[r.status] ?? r.status, r.failureReason ?? "",
        r.commercial ? "Comercial" : "Webinar ou venda direta", r.seller ?? "",
        r.leadId ? TX_LEAD_STATUS[r.leadStatus ?? ""] ?? r.leadStatus ?? "" : "",
        // Só algarismos (código da Viva): o Excel arredondava os últimos dígitos.
        /^\d+$/.test(r.reference ?? "") ? `vvo_${r.reference}` : r.reference ?? "",
      ];
    }),
  ]);
}
