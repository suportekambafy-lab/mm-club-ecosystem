/** Emails de prestação em atraso (pedido do victor, 02/01/2027): aviso antes do bloqueio, acesso bloqueado e lembretes. Módulo puro. */
import { formatMoney } from "@/lib/billing/types";
import { OVERDUE_BLOCK_DAYS, type OverdueEmailKind } from "./overdue";

const NAVY = "#072135", GOLD = "#b9915b";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (d: Date) => d.toLocaleDateString("pt-PT", { day: "numeric", month: "long", timeZone: "Europe/Lisbon" });

export type OverdueEmailInput = {
  kind: OverdueEmailKind; name: string | null; product: string; cycle: number; totalCycles: number | null;
  amountCents: number; currency: string; dueSince: string; url: string;
};

export function overdueEmail(i: OverdueEmailInput): { subject: string; html: string; text: string } {
  const first = i.name?.trim().split(/\s+/)[0];
  const hello = `Olá${first ? `, ${first}` : ""}.`;
  const due = day(new Date(i.dueSince));
  const blockDay = day(new Date(Date.parse(i.dueSince) + OVERDUE_BLOCK_DAYS * 86_400_000));
  const refused = `Não conseguimos cobrar a tua prestação de ${due}: o cartão foi recusado.`;
  const copy = {
    warning: {
      subject: "O teu cartão foi recusado na prestação do MM Club",
      body: [refused, `Atualiza o cartão e paga antes de ${blockDay} para não perderes o acesso ao MM Club.`],
    },
    blocked: {
      subject: "O teu acesso ao MM Club foi bloqueado",
      body: [`O teu acesso foi bloqueado porque a prestação de ${due} continua por pagar. O cartão que temos guardado foi recusado.`, "Para voltares a entrar, paga com um cartão que funcione. O acesso volta logo a seguir e o teu progresso está guardado."],
    },
    reminder: {
      subject: "O teu acesso ao MM Club continua bloqueado",
      body: [`A prestação de ${due} ainda está por pagar e, por isso, o teu acesso continua bloqueado.`, "Paga com um cartão que funcione e voltas a entrar logo a seguir. O teu progresso está guardado."],
    },
  }[i.kind];
  const amount = formatMoney(i.amountCents, i.currency);
  const line = `${i.product}, prestação ${i.cycle}${i.totalCycles ? ` de ${i.totalCycles}` : ""}`;
  const button = "Atualizar cartão e pagar";
  const closing = "O botão é só teu e vale 7 dias. Depois disso, entra em mmclub.pt com a tua conta para pagar. Se já pagaste ou precisas de ajuda, responde a este email.";
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;">${esc(t)}</p>`;
  const html = `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(copy.subject)}</title></head>
<body style="margin:0;background:#f1f3f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${NAVY};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f5;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;">
<tr><td style="background:${NAVY};border-bottom:3px solid ${GOLD};padding:22px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="https://mmclub.pt/email/mm-icon.png" width="44" height="44" alt="" style="display:block;border:0;"></td>
<td style="padding-left:14px;font-size:18px;color:#ffffff;font-weight:600;">MM Club</td>
</tr></table></td></tr>
<tr><td style="padding:32px;">
${p(hello)}${copy.body.map(p).join("")}
<p style="margin:24px 0 0;font-size:14px;color:#5d6873;">${esc(line)}</p>
<p style="margin:2px 0 24px;font-size:34px;line-height:1.2;font-weight:700;">${amount}</p>
<p style="margin:0 0 28px;"><a href="${esc(i.url)}" style="display:inline-block;background:${NAVY};color:#ffffff;padding:15px 28px;text-decoration:none;font-size:16px;font-weight:600;">${button}</a></p>
<p style="margin:0;font-size:14px;line-height:1.6;color:#5d6873;">${closing}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [hello, ...copy.body, `${line}: ${amount}`, `${button}: ${i.url}`, closing, "MM Club"].join("\n\n");
  return { subject: copy.subject, html, text };
}
