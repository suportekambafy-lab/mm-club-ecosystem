import { z } from "zod";

export const leadUpdateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["novo", "incompleto", "em_contato", "call_marcada", "fechou", "perdido"]).optional(),
  contactOutcome: z.enum(["contactei", "atendeu", "nao_atendeu"]).optional(),
  assumir: z.boolean().optional(),
  saleAmountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  callScheduledAt: z.string().datetime().optional(),
  closerId: z.string().uuid().optional(),
  lostReason: z.string().trim().min(2).max(300).optional(),
}).superRefine((value, ctx) => {
  if (value.contactOutcome !== undefined && (value.status !== undefined || value.assumir !== undefined || value.saleAmountCents !== undefined || value.callScheduledAt !== undefined || value.closerId !== undefined))
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["contactOutcome"], message: "O resultado do contacto é registado sozinho." });
  if (value.status === "call_marcada" && !value.callScheduledAt)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["callScheduledAt"], message: "Indica a data e hora da call." });
  if (value.status === "call_marcada" && !value.closerId)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["closerId"], message: "Escolhe o closer da call." });
  if (value.status !== "call_marcada" && value.closerId !== undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["closerId"], message: "O closer só é escolhido ao marcar a call." });
  if (value.status !== "call_marcada" && value.callScheduledAt !== undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["callScheduledAt"], message: "A data só pode ser registada ao marcar a call." });
  if (value.status === "fechou" && value.saleAmountCents === undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["saleAmountCents"], message: "Indica o valor da venda." });
  if (value.status !== "perdido" && value.lostReason !== undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lostReason"], message: "O motivo só é registado ao perder o lead." });
  if (value.status !== "fechou" && value.saleAmountCents !== undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["saleAmountCents"], message: "O valor só pode ser registado ao fechar a venda." });
});

// Aceita o valor como as pessoas o escrevem: "1500", "1 500", "1.500", "1.500,00", "149,90", "1500 €", "€1,500.50".
export function parseSaleAmount(value: string): number | null {
  let v = value.replace(/€|eur(os?)?/gi, "").replace(/[\s\u00a0\u202f']/g, "");
  const lastComma = v.lastIndexOf(","), lastDot = v.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    // O último separador é o das casas decimais; o outro é de milhares.
    v = lastComma > lastDot ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "");
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? "," : ".";
    const parts = v.split(sep);
    // "1.500" ou "1.500.000" = milhares; "149,9" ou "149.90" = decimais ("1,234" fica ambíguo e é recusado).
    v = sep === "." && (parts.length > 2 || parts[1].length === 3) ? parts.join("") : parts.join(".");
  }
  const normalized = v;
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export const formatSaleAmount = (cents: number) => new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(cents / 100);

export type ContactOutcome = "contactei" | "atendeu" | "nao_atendeu";

/** Registar um contacto promove um lead ainda "novo" para "em_contato". */
export function contactOutcomeStatusPatch(currentStatus: string | null | undefined, outcome: ContactOutcome | undefined): "em_contato" | undefined {
  if (!outcome) return undefined;
  return (currentStatus ?? "novo") === "novo" ? "em_contato" : undefined;
}

export type CallOutcome = "realizada" | "faltou" | "remarcada";
export const CALL_OUTCOME_LABEL: Record<CallOutcome, string> = { realizada: "Call realizada", faltou: "Cliente faltou", remarcada: "Remarcada" };
export const LOST_REASONS = ["Sem dinheiro agora", "Vai pensar / deixou de responder", "Não é o momento", "Escolheu outra solução", "Não era o perfil", "Faltou à call e não remarcou"] as const;
