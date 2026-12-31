/** Email com o contrato assinado em anexo. */
import { ACCESS_LABEL, lisbonMoment, priceLabel, type ContractTerms } from "./contract-rules";

const NAVY = "#072135",
  GOLD = "#b9915b";
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function contractEmail(c: {
  name: string;
  code: string;
  terms: ContractTerms;
  signedAt: string;
}): { subject: string; html: string; text: string } {
  const subject = `O teu contrato assinado com o MM Club (${c.code})`;
  const hello = `Olá, ${c.name.trim().split(/\s+/)[0]}.`;
  const lead =
    "O teu contrato com o MM Club está assinado. A cópia, com as duas assinaturas, segue em anexo a este email. Guarda-a.";
  const rows: [string, string][] = [
    ["Oferta", c.terms.product],
    ["Valor total", priceLabel(c.terms)],
    ["Acesso", ACCESS_LABEL[c.terms.access]],
    ["Assinado a", lisbonMoment(c.signedAt)],
    ["Código", c.code],
  ];
  const closing = "Se tiveres alguma dúvida sobre o contrato, responde a este email.";
  const cell = "padding:11px 0;border-bottom:1px solid #e6e9ed;font-size:15px;vertical-align:top;";
  const html = `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f1f3f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${NAVY};">
<div style="display:none;overflow:hidden;height:0;max-height:0;opacity:0;">A tua cópia do contrato segue em anexo.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f5;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;">
<tr><td style="background:${NAVY};border-bottom:3px solid ${GOLD};padding:22px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="https://mmclub.pt/email/mm-icon.png" width="44" height="44" alt="MM Club" style="display:block;border:0;"></td>
<td style="padding-left:14px;font-size:18px;color:#ffffff;font-weight:600;">MM Club</td>
</tr></table></td></tr>
<tr><td style="padding:32px;">
<p style="margin:0 0 14px;font-size:16px;line-height:1.6;">${esc(hello)}</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6;">${lead}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e9ed;margin:0 0 26px;">
${rows.map(([k, v]) => `<tr><td style="${cell}color:#5d6873;padding-right:16px;white-space:nowrap;">${k}</td><td align="right" style="${cell}font-weight:600;">${esc(v)}</td></tr>`).join("\n")}
</table>
<p style="margin:0;font-size:15px;line-height:1.6;color:#5d6873;">${closing}</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    hello,
    lead,
    rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
    `${closing}\n\nMM Club`,
  ].join("\n\n");
  return { subject, html, text };
}
