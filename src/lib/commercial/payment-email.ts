/** Email que cada pessoa da equipa recebe quando o pagamento do mês fica marcado como pago (Victor, 31/12/2026) — regras puras. */
import { cash, monthLabel } from "./finance-format";

const NAVY = "#072135",
  GOLD = "#b9915b";
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Identifica o envio no email_log: mês | momento do pagamento | comprovativo | envio.
 * O último pedaço é único, porque o registo não aceita a mesma referência duas vezes, nem depois de uma falha.
 */
export const paymentEmailRef = (
  p: { monthKey: string; paidAt: string; receiptAt: string | null },
  nonce: string,
) => `${paymentEmailPrefix(p)}${p.receiptAt ? Date.parse(p.receiptAt) : "sem"}|${nonce}`;
/** Tudo o que foi enviado deste pagamento. Anular e voltar a marcar é outro pagamento. */
export const paymentEmailPrefix = (p: { monthKey: string; paidAt: string }) =>
  `${p.monthKey}|${Date.parse(p.paidAt)}|`;
/** O email deste pagamento levou este comprovativo? */
export const sentWithReceipt = (ref: string, receiptAt: string | null) =>
  ref.split("|")[2] === (receiptAt ? String(Date.parse(receiptAt)) : "sem");

export type PaymentEmailRow = {
  name: string;
  fixedEurCents: number;
  commissionsEurCents: number;
  commissionCount: number;
  scaleCents: number;
  bonusCents: number;
  totalCents: number;
  paidAt: string;
};

export function paymentEmail(
  row: PaymentEmailRow,
  monthKey: string,
  withReceipt: boolean,
  /** Empresa parceira: não tem conta para ver o Financeiro. */
  company = false,
): { subject: string; html: string; text: string } {
  const month = monthLabel(monthKey).toLocaleLowerCase("pt").replace(" ", " de ");
  const hello = `Olá, ${row.name.trim().split(/\s+/)[0]}.`;
  const paidOn = new Date(row.paidAt).toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Lisbon",
  });
  const lines: [string, number][] = [
    ["Fixo", row.fixedEurCents],
    [
      `Comissões (${row.commissionCount} ${row.commissionCount === 1 ? "pagamento" : "pagamentos"} de clientes)`,
      row.commissionsEurCents,
    ],
    ["Escala", row.scaleCents],
    ["Bónus e ajustes", row.bonusCents],
  ];
  const shown = lines.filter(([, cents]) => cents !== 0);
  const attached = [
    ...(withReceipt ? ["O comprovativo do pagamento."] : []),
    row.commissionCount
      ? "O PDF com a explicação do valor: a tua percentagem e cada venda que contou."
      : "O PDF com a explicação do valor.",
  ];
  const total = cash(row.totalCents);
  const subject = `Pagamento de ${month}: ${total}`;
  const thanks = company ? "Obrigado pela parceria." : "Obrigado pelo teu trabalho.";
  const closing = `Se alguma coisa não bater certo, responde a este email.${company ? "" : " Também podes ver tudo no Comercial, em Financeiro."}`;
  const cell = "padding:11px 0;border-bottom:1px solid #e6e9ed;font-size:15px;";
  const html = `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f1f3f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${NAVY};">
<div style="display:none;overflow:hidden;height:0;max-height:0;opacity:0;">O teu pagamento de ${month} foi feito. Em anexo tens as contas todas.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f5;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;">
<tr><td style="background:${NAVY};border-bottom:3px solid ${GOLD};padding:22px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="https://mmclub.pt/email/mm-icon.png" width="44" height="44" alt="MM Club" style="display:block;border:0;"></td>
<td style="padding-left:14px;font-size:18px;color:#ffffff;font-weight:600;">MM Club</td>
</tr></table></td></tr>
<tr><td style="padding:32px;">
<p style="margin:0 0 14px;font-size:16px;line-height:1.6;">${escapeHtml(hello)}</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6;">O teu pagamento de <strong>${month}</strong> foi feito a ${paidOn}. ${thanks}</p>
<p style="margin:0;font-size:14px;color:#5d6873;">Total pago</p>
<p style="margin:2px 0 20px;font-size:34px;line-height:1.2;font-weight:700;">${total}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e9ed;margin:0 0 26px;">
${shown.map(([name, cents]) => `<tr><td style="${cell}color:#5d6873;">${name}</td><td align="right" style="${cell}font-weight:600;white-space:nowrap;">${cash(cents)}</td></tr>`).join("\n")}
</table>
<p style="margin:0 0 6px;font-size:15px;font-weight:600;">Em anexo</p>
<ul style="margin:0 0 24px;padding-left:20px;font-size:15px;line-height:1.7;">${attached.map((a) => `<li>${a}</li>`).join("")}</ul>
<p style="margin:0;font-size:15px;line-height:1.6;color:#5d6873;">${closing}</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    hello,
    `O teu pagamento de ${month} foi feito a ${paidOn}. ${thanks}`,
    [`Total pago: ${total}`, ...shown.map(([name, cents]) => `${name}: ${cash(cents)}`)].join("\n"),
    `Em anexo:\n${attached.map((a) => `- ${a}`).join("\n")}`,
    `${closing}\n\nMM Club`,
  ].join("\n\n");
  return { subject, html, text };
}
