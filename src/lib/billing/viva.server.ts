/**
 * Cliente mínimo da Viva.com (API clássica de ordens) — fetch puro, compatível com Workers.
 * Autenticação Basic VIVA_MERCHANT_ID:VIVA_API_KEY; VIVA_SOURCE_CODE é a fonte de pagamento
 * cujo URL de retorno aponta para /pagar/retorno. Recorrência: a ordem inicial é criada com
 * AllowRecurring e as cobranças seguintes usam o TransactionId do primeiro pagamento.
 */
// VIVA_ENV=demo points at Viva's demo environment (test credentials); anything else is live.
const WWW = process.env.VIVA_ENV === "demo" ? "https://demo.vivapayments.com" : "https://www.vivapayments.com";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error("A Viva.com não está configurada.");
  return v;
}

function merchantAuth(): string {
  return `Basic ${btoa(`${env("VIVA_MERCHANT_ID")}:${env("VIVA_API_KEY")}`)}`;
}

/**
 * Viva order codes are 16-digit integers and can exceed Number.MAX_SAFE_INTEGER, where
 * JSON.parse silently rounds them (an odd code becomes a different, non-existent order).
 * Quote long integers before parsing so they survive as strings.
 */
export function parseVivaJson(text: string): any {
  if (!text) return null;
  try {
    return JSON.parse(text.replace(/("[A-Za-z_]+"\s*:\s*)(\d{16,})(?=\s*[,}\]])/g, '$1"$2"'));
  } catch {
    return null;
  }
}

async function viva(method: "GET" | "POST", path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${WWW}${path}`, {
    method,
    headers: { Authorization: merchantAuth(), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json: any = parseVivaJson(await res.text().catch(() => ""));
  if (!res.ok || (json && json.ErrorCode && json.ErrorCode !== 0)) {
    console.error("[viva]", method, path.split("?")[0], res.status, json?.ErrorText);
    throw new Error(json?.ErrorText || `Viva.com ${res.status}`);
  }
  return json;
}

/** Cria uma ordem e devolve o URL do checkout Viva. */
export async function createVivaOrder(input: {
  amountCents: number;
  title: string;
  email: string;
  name?: string | null;
  phone?: string | null;
  reference: string;
  allowRecurring?: boolean;
}): Promise<{ orderCode: string; checkoutUrl: string }> {
  const json = await viva("POST", "/api/orders", {
    Amount: input.amountCents,
    CustomerTrns: input.title.slice(0, 2048),
    MerchantTrns: input.reference,
    SourceCode: env("VIVA_SOURCE_CODE"),
    PaymentTimeout: 1800,
    Email: input.email,
    FullName: input.name ?? undefined,
    Phone: input.phone ?? undefined,
    RequestLang: "pt-PT",
    AllowRecurring: input.allowRecurring ?? false,
  });
  const orderCode = String(json.OrderCode);
  return { orderCode, checkoutUrl: `${WWW}/web/checkout?ref=${orderCode}` };
}

/** A verificação de cartão (0 €) só existe na API nova da Viva, que usa credenciais próprias. */
export function vivaCardVerificationReady(): boolean {
  return Boolean(process.env.VIVA_CLIENT_ID && process.env.VIVA_CLIENT_SECRET);
}

/**
 * Ordem de 0 € que só verifica o cartão e autoriza cobranças futuras (Smart Checkout, isCardVerification).
 * https://developer.viva.com/tutorials/payments/card-verification/
 */
export async function createVivaCardVerification(input: {
  title: string;
  email: string;
  name?: string | null;
  phone?: string | null;
  reference: string;
}): Promise<{ orderCode: string; checkoutUrl: string }> {
  const demo = process.env.VIVA_ENV === "demo" ? "demo-" : "";
  const auth = await fetch(`https://${demo}accounts.vivapayments.com/connect/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${env("VIVA_CLIENT_ID")}:${env("VIVA_CLIENT_SECRET")}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const grant = (await auth.json().catch(() => null)) as { access_token?: string; scope?: string } | null;
  const token = grant?.access_token;
  if (!auth.ok || !token) {
    console.error("[viva] token", auth.status);
    throw new Error("A Viva não aceitou o pedido. Tenta novamente mais tarde.");
  }
  const res = await fetch(`https://${demo}api.vivapayments.com/checkout/v2/orders`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: 0,
      isCardVerification: true,
      allowRecurring: true,
      customerTrns: input.title.slice(0, 2048),
      merchantTrns: input.reference,
      sourceCode: env("VIVA_SOURCE_CODE"),
      paymentTimeout: 1800,
      customer: { email: input.email, fullName: input.name ?? undefined, phone: input.phone ?? undefined, requestLang: "pt-PT" },
    }),
  });
  const text = await res.text().catch(() => "");
  const json = parseVivaJson(text);
  if (!res.ok || !json?.orderCode) {
    // Corpo e permissões (nunca o token), para se perceber o que a Viva recusou.
    console.error("[viva] card verification", res.status, text.slice(0, 400) || "(sem corpo)", res.headers.get("www-authenticate") ?? "", "scope:", grant?.scope ?? "?");
    if (res.status === 401 || res.status === 403) throw new Error("A Viva ainda não autoriza a troca sem pagamento. Fala com a equipa MM Club.");
    throw new Error("A Viva não conseguiu abrir a troca de cartão. Tenta novamente mais tarde.");
  }
  const orderCode = String(json.orderCode);
  return { orderCode, checkoutUrl: `${WWW}/web/checkout?ref=${orderCode}` };
}

/** Consulta a ordem diretamente na Viva: nunca confiamos no que chega pelo navegador. */
export async function getVivaOrderStatus(orderCode: string): Promise<{
  paid: boolean;
  amountCents: number | null;
  method: string | null;
  transactionId: string | null;
  /** Referência que nós pusemos na ordem (MerchantTrns). */
  reference: string | null;
}> {
  const json = await viva("GET", `/api/transactions?ordercode=${encodeURIComponent(orderCode)}`);
  const txs: any[] = json?.Transactions ?? [];
  const ok = txs.find((t) => t?.StatusId === "F");
  if (!ok) return { paid: false, amountCents: null, method: null, transactionId: null, reference: null };
  const method = /mbway|mb way/i.test(JSON.stringify(ok.PaymentMethod ?? ok.CardType ?? "")) ? "mb_way" : "card";
  return {
    paid: true,
    amountCents: Math.round(Number(ok.Amount) * 100),
    method,
    transactionId: ok.TransactionId ? String(ok.TransactionId) : null,
    reference: ok.MerchantTrns ? String(ok.MerchantTrns) : null,
  };
}

/** Cobrança recorrente sobre a transação inicial autorizada (cliente ausente). */
export async function chargeVivaRecurring(input: {
  initialTransactionId: string;
  amountCents: number;
  description: string;
}): Promise<{ ok: true; transactionId: string | null } | { ok: false; error: string }> {
  try {
    const json = await viva("POST", `/api/transactions/${encodeURIComponent(input.initialTransactionId)}`, {
      Amount: input.amountCents,
      CustomerTrns: input.description.slice(0, 2048),
      MerchantTrns: input.description.slice(0, 2048),
      // Sem SourceCode a Viva cobra na fonte "Default", não na fonte MMpay do pagamento inicial.
      SourceCode: env("VIVA_SOURCE_CODE"),
      CurrencyCode: "978",
    });
    if (json?.StatusId && json.StatusId !== "F") return { ok: false, error: `Estado ${json.StatusId}` };
    return { ok: true, transactionId: json?.TransactionId ? String(json.TransactionId) : null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : "erro" };
  }
}

/** Chave de verificação pedida pela Viva ao registar o webhook. */
export async function getVivaWebhookKey(): Promise<string> {
  const json = await viva("GET", "/api/messages/config/token");
  if (!json?.Key) throw new Error("Viva.com sem chave");
  return json.Key;
}
