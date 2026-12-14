/**
 * Regras puras da ferramenta da Jade (agente de voz ElevenLabs) que envia o replay do workshop
 * Marca Milionária por email durante a chamada (pedido do victor, 14/12/2026).
 * Sem dependências do servidor, para testes. A autenticação e o email reutilizam voice-access-rules.
 */
export { bearerFrom, normalizeVoiceEmail, tokenMatches } from "./voice-access-rules";

export type ReplayStatus = "enviado" | "email_invalido" | "limite" | "erro";

/** Máximo de emails enviados para o mesmo endereço em 24 h. */
export const REPLAY_PER_EMAIL_PER_DAY = 3;
/** Máximo de pedidos à ferramenta (todos os emails) por hora. */
export const REPLAY_ALL_PER_HOUR = 60;
/** Um segundo pedido para o mesmo email dentro deste tempo não envia outra vez. */
export const REPLAY_IDEMPOTENCY_MS = 5 * 60 * 1000;

export const REPLAY_SUBJECT = "Aqui está a gravação do workshop Marca Milionária (disponível por pouco tempo)";

/** Assunto com o nome da pessoa, quando o temos. */
export function replaySubject(name: string): string {
  return name ? `${name}, aqui está a gravação do workshop Marca Milionária` : REPLAY_SUBJECT;
}

/** Resposta da ferramenta: { estado } e, só quando o replay não está configurado, { detalhe }. */
export function replayBody(estado: ReplayStatus, detalhe?: string): { estado: ReplayStatus; detalhe?: string } {
  return detalhe ? { estado, detalhe } : { estado };
}

/** "sabilasampaio@gmail.com" -> "s***o@gmail.com". Nunca devolve o email inteiro. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "-";
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  const user = email.slice(0, at);
  const domain = email.slice(at + 1);
  const shown = user.length <= 2 ? `${user[0]}***` : `${user[0]}***${user[user.length - 1]}`;
  return `${shown}@${domain}`;
}

/** Primeiro nome limpo (sem caracteres de controlo nem HTML), até 60 caracteres. Pode ficar vazio. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
}

/**
 * Lê o link do replay da variável. Tolerante a quem a cria à mão: tira espaços e aspas, e se
 * faltar "https://" acrescenta-o. Só aceita http(s) com um domínio a sério (com ponto).
 */
export function replayUrlFrom(raw: string | undefined): string | null {
  let value = raw?.trim().replace(/^["'<\s]+|["'>\s]+$/g, "");
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value.replace(/^\/+/, "")}`;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Porque é que o link não serve (para o registo; nunca inclui o valor). */
export function replayUrlProblem(raw: string | undefined): "em_falta" | "invalido" | null {
  if (!raw?.trim()) return "em_falta";
  return replayUrlFrom(raw) ? null : "invalido";
}

export type ReplayCounts = {
  /** Pedidos à ferramenta na última hora (todos os emails). */
  requestsLastHour: number;
  /** Emails do replay enviados para este endereço nas últimas 24 h. */
  sentToEmailLastDay: number;
  /** Data/hora (ms) do último envio para este endereço, ou null. */
  lastSentAt: number | null;
};

/**
 * Decide o que fazer antes de enviar:
 * - "limite": mais de 60 pedidos na última hora, ou já 3 envios para este email nas últimas 24 h;
 * - "ja_enviado": o mesmo email recebeu o replay há menos de 5 minutos (não envia outra vez,
 *   mas a Jade pode dizer que já enviou);
 * - "enviar": pode enviar.
 */
export function replayDecision(c: ReplayCounts, now = Date.now()): "enviar" | "ja_enviado" | "limite" {
  if (c.requestsLastHour >= REPLAY_ALL_PER_HOUR) return "limite";
  if (c.lastSentAt !== null && now - c.lastSentAt < REPLAY_IDEMPOTENCY_MS) return "ja_enviado";
  if (c.sentToEmailLastDay >= REPLAY_PER_EMAIL_PER_DAY) return "limite";
  return "enviar";
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Email do replay: assunto, HTML simples com botão e texto alternativo. */
export function buildReplayEmail(name: string, replayUrl: string): { subject: string; html: string; text: string } {
  const hello = name ? `Olá ${name},` : "Olá,";
  const subject = replaySubject(name);
  const text = [
    hello,
    "",
    "Tal como falámos ao telefone, aqui vai o link da gravação do workshop Marca Milionária:",
    replayUrl,
    "",
    "A gravação só fica disponível durante alguns dias, por isso aproveita e vê-a com calma assim que puderes.",
    "",
    "Se depois quiseres, a nossa equipa fala contigo para ver qual é o melhor caminho para ti.",
    "",
    "Um abraço,",
    "Equipa MM Club",
  ].join("\n");

  const url = esc(replayUrl);
  const html = `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f4f1ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a1a;">
<div style="display:none;overflow:hidden;height:0;max-height:0;opacity:0;">Tal como falámos ao telefone. A gravação só fica disponível durante alguns dias.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#072135;padding:22px 32px;">
<div style="font-size:11px;letter-spacing:0.28em;color:#b9915b;text-transform:uppercase;font-weight:700;">MM · Club</div>
<div style="margin-top:10px;font-size:22px;line-height:1.3;color:#ffffff;font-weight:700;">A gravação do workshop <em style="font-family:Georgia,'Times New Roman',serif;color:#b9915b;font-weight:400;">Marca Milionária</em></div>
</td></tr>
<tr><td style="padding:32px 32px 8px;font-size:16px;line-height:1.6;">
<p style="margin:0 0 16px;">${esc(hello)}</p>
<p style="margin:0 0 24px;">Tal como falámos ao telefone, aqui vai o link da gravação do workshop <strong>Marca Milionária</strong>.</p>
<p style="margin:0 0 12px;text-align:center;">
<a href="${url}" style="display:inline-block;background:#b9915b;color:#072135;padding:16px 36px;border-radius:999px;text-decoration:none;font-weight:700;font-size:17px;">Ver a gravação agora</a>
</p>
<p style="margin:0 0 24px;text-align:center;font-size:13px;color:#8a6d3b;font-weight:600;">Disponível só durante alguns dias</p>
<p style="margin:0 0 16px;">A gravação só fica disponível durante alguns dias, por isso aproveita e vê-a com calma assim que puderes.</p>
<p style="margin:0 0 16px;">Se depois quiseres, a nossa equipa fala contigo para ver qual é o melhor caminho para ti.</p>
<p style="margin:0 0 24px;">Um abraço,<br><strong>Equipa MM Club</strong></p>
<p style="margin:0 0 24px;font-size:12px;color:#888;">Se o botão não abrir, copia este link: <a href="${url}" style="color:#072135;word-break:break-all;">${url}</a></p>
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #eee;font-size:12px;color:#999;text-align:center;">
MM Club · <a href="https://mmclub.pt" style="color:#b9915b;text-decoration:none;">mmclub.pt</a>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  return { subject, html, text };
}
