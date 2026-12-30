/**
 * Porque é que um pagamento Klarna não aconteceu, em português simples (pedido do victor, 15/12/2026).
 *
 * A Klarna responde de três formas:
 *  - no navegador, ao abrir (load) e ao autorizar (authorize): show_form / approved / error.invalid_fields;
 *  - na API do servidor (criar sessão, criar ordem): error_code (BAD_VALUE, REJECTED, NOT_FOUND, …).
 * A Klarna nunca diz porque é que recusou uma pessoa (análise de crédito é privada).
 */

/** O que o navegador conta ao servidor (lista fechada). */
export const KLARNA_CLIENT_OUTCOMES = ["not_available", "declined", "closed", "invalid_fields", "sdk_error"] as const;
export type KlarnaClientOutcome = (typeof KLARNA_CLIENT_OUTCOMES)[number];

export type KlarnaFailure = { code: string; reason: string; status: "failed" | "canceled" };

const FIELD_LABELS: Record<string, string> = {
  email: "email",
  phone: "telefone",
  given_name: "nome",
  family_name: "apelido",
  street_address: "morada",
  postal_code: "código postal",
  city: "cidade",
  country: "país",
  date_of_birth: "data de nascimento",
  national_identification_number: "número de identificação",
};

/** "billing_address.postal_code" → "código postal". */
export function klarnaFieldLabel(field: string): string {
  const last = field.split(".").pop() ?? field;
  return FIELD_LABELS[last] ?? last.replace(/_/g, " ");
}

export function klarnaClientFailure(outcome: KlarnaClientOutcome, fields: string[] = []): KlarnaFailure {
  switch (outcome) {
    case "not_available":
      return { code: "klarna_not_available", status: "failed", reason: "A Klarna não ofereceu o pagamento a esta pessoa (a avaliação prévia da Klarna não deixou avançar)." };
    case "declined":
      return { code: "klarna_declined", status: "failed", reason: "A Klarna recusou o pagamento. A Klarna não diz o motivo exato (costuma ser a análise de crédito, a idade, a morada ou o histórico da pessoa)." };
    case "closed":
      return { code: "klarna_closed", status: "canceled", reason: "A pessoa fechou a janela da Klarna antes de terminar." };
    case "invalid_fields": {
      const list = [...new Set(fields.map(klarnaFieldLabel))].slice(0, 6).join(", ");
      return { code: "klarna_invalid_fields", status: "failed", reason: `A Klarna pediu para corrigir dados${list ? `: ${list}` : ""}, e a pessoa não terminou.` };
    }
    case "sdk_error":
      return { code: "klarna_sdk_error", status: "failed", reason: "A janela da Klarna não abriu no navegador da pessoa (bloqueador ou internet fraca)." };
  }
}

/** Erro da API da Klarna (criar sessão ou ordem). `stage` diz em que passo falhou. */
export function klarnaApiFailure(stage: "session" | "order", errorCode: string | null, messages: string[] = []): KlarnaFailure {
  const detail = messages.filter(Boolean).join("; ").slice(0, 200);
  const withDetail = (s: string) => (detail ? `${s} (Klarna: ${detail})` : s);
  const code = `klarna_${stage}_${(errorCode ?? "error").toLowerCase()}`;
  switch (errorCode) {
    case "REJECTED":
      return { code, status: "failed", reason: "A Klarna recusou o pagamento no fim. A Klarna não diz o motivo exato." };
    case "NOT_FOUND":
      return stage === "order"
        ? { code, status: "failed", reason: "A autorização da Klarna expirou (passou mais de 1 hora) antes de concluir." }
        : { code, status: "failed", reason: withDetail("A sessão da Klarna já não existe.") };
    case "BAD_VALUE":
      return { code, status: "failed", reason: withDetail("A Klarna recusou os dados enviados") };
    case "BAD_REQUEST":
      return { code, status: "failed", reason: withDetail("A Klarna recusou o pedido") };
    case "UNAUTHORIZED":
      return { code, status: "failed", reason: "As chaves da Klarna do site estão erradas ou foram trocadas. Ninguém consegue pagar com Klarna até serem corrigidas." };
    case "NOT_CONFIGURED":
      return { code, status: "failed", reason: "A Klarna não está configurada no site (faltam as chaves). Ninguém consegue pagar com Klarna até serem postas." };
    case "MERCHANT_INACTIVE":
      return { code, status: "failed", reason: "A conta Klarna do MM Club não está ativa. Falar com o suporte da Klarna." };
    case "INVALID_OPERATION":
      return { code, status: "failed", reason: withDetail("A conta Klarna não permite esta operação") };
    case "SESSION_COMPLETED":
      return { code, status: "failed", reason: "Esta sessão da Klarna já tinha uma compra concluída." };
    case "INTERNAL_SERVER_ERROR":
      return { code, status: "failed", reason: "A Klarna teve um erro do lado dela. A pessoa pode tentar outra vez." };
    default:
      return { code, status: "failed", reason: withDetail(stage === "session" ? "A Klarna não abriu o pagamento" : "A Klarna não concluiu o pagamento") };
  }
}

/** Mostrado quando uma tentativa Klarna ficou pendente sem resposta (a pessoa saiu da página). */
export const KLARNA_NO_ANSWER = "Sem resposta da Klarna: a pessoa saiu da página antes de terminar.";

/** Desde quando o site guarda a resposta da Klarna (tentativas mais antigas ficam sem motivo). */
export const KLARNA_REASONS_SINCE = Date.parse("2026-12-15T16:00:00Z");

/** Nota extra: a Klarna do MM Club só funciona para Portugal (purchase_country PT). */
export function klarnaCountryNote(phoneCountryCode: string | null | undefined, phoneCountryName?: string | null): string | null {
  if (!phoneCountryCode || phoneCountryCode === "PT") return null;
  return `A Klarna do MM Club só está ativa para Portugal e o telefone desta pessoa é de outro país${phoneCountryName ? ` (${phoneCountryName})` : ""}. É provável que seja esse o motivo.`;
}
