/** Como cada pessoa da equipa quer receber, e o comprovativo de cada pagamento (Victor, 22/12/2026) — regras puras. */
export const PAYOUT_METHODS = ["iban", "mbway", "pix", "paypal", "wise", "outro"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
export type Payout = {
  method: PayoutMethod;
  holder: string;
  account: string;
  bank: string | null;
  note: string | null;
  updatedAt: string;
};
export type Receipt = { name: string; uploadedAt: string; url: string | null };

/** Nome do método, do campo que o identifica e um exemplo. */
export const PAYOUT_INFO: Record<PayoutMethod, { label: string; field: string; example: string }> =
  {
    iban: {
      label: "Transferência (IBAN)",
      field: "IBAN",
      example: "PT50 0000 0000 0000 0000 0000 0",
    },
    mbway: { label: "MB WAY", field: "Telemóvel", example: "+351 912 345 678" },
    pix: { label: "Pix", field: "Chave Pix", example: "CPF, email, telefone ou chave aleatória" },
    paypal: { label: "PayPal", field: "Email do PayPal", example: "nome@email.com" },
    wise: { label: "Wise", field: "Email ou Wisetag", example: "nome@email.com" },
    outro: { label: "Outro", field: "Dados para pagar", example: "Como te devemos pagar" },
  };

/** Soma de controlo dos IBAN (módulo 97): apanha números trocados ou em falta. */
export function isValidIban(value: string): boolean {
  const iban = value.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("PT") && iban.length !== 25) return false;
  let rest = 0;
  for (const c of iban.slice(4) + iban.slice(0, 4))
    for (const digit of parseInt(c, 36).toString()) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}

/** Arruma o que foi escrito; devolve o erro a mostrar quando não serve. */
export function cleanAccount(
  method: PayoutMethod,
  value: string,
): { account: string } | { error: string } {
  const v = value.trim();
  if (!v) return { error: `Falta preencher: ${PAYOUT_INFO[method].field}.` };
  if (method === "iban") {
    if (!isValidIban(v)) return { error: "Este IBAN não está certo. Confirma os números." };
    return {
      account: v
        .replace(/\s/g, "")
        .toUpperCase()
        .replace(/(.{4})(?=.)/g, "$1 "),
    };
  }
  if (method === "mbway") {
    const digits = v.replace(/[^\d+]/g, "");
    const phone = /^9\d{8}$/.test(digits) ? `+351${digits}` : digits.replace(/^00/, "+");
    if (!/^\+\d{9,15}$/.test(phone)) return { error: "Este número de telemóvel não está certo." };
    return { account: phone };
  }
  if (method === "paypal" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
    return { error: "Este email não está certo." };
  return { account: v };
}

export const RECEIPT_BUCKET = "commercial-receipts";
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const RECEIPT_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
/** Cada ficheiro fica na pasta da pessoa, com o mês no nome. */
export const receiptPath = (userId: string, monthKey: string, id: string, type: string) =>
  `${userId}/${monthKey}-${id}.${RECEIPT_TYPES[type]}`;
export const isReceiptPath = (path: string, userId: string, monthKey: string) =>
  path.startsWith(`${userId}/${monthKey}-`) &&
  /^[0-9a-f-]+\/[0-9a-f-]+\.(pdf|jpg|png|webp)$/.test(path);
