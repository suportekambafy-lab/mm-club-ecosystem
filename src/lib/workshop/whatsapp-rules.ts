/**
 * Disparos de WhatsApp do Workshop Marca Milionária (pedido do victor, 20/12/2026).
 * Regras puras (sem servidor nem browser): que mensagens agendar, quando, que texto
 * vai em modo livre (janela de 24 h aberta) e que template oficial vai quando a janela está fechada.
 * O envio e a base de dados estão em whatsapp.server.ts.
 */
import { lisbonDateTimeToUtc } from "./session";

export const WA_KINDS = ["welcome", "grupo_lembrete", "prep_3h", "live", "recovery_d0", "recovery_d1"] as const;
export type WaKind = (typeof WA_KINDS)[number];
export type WaStatus = "pending" | "sending" | "sent" | "failed" | "cancelled" | "skipped";
export const RECOVERY_KINDS: ReadonlySet<WaKind> = new Set(["recovery_d0", "recovery_d1"]);

/** Sala da live e checkout. A sala é a mesma dos emails (voltou a …-7d3as a 21/12). */
export const WORKSHOP_ROOM_URL = "https://www.globalstream.live/w/novo-webinar-7d3as";
export const WORKSHOP_REPLAY_URL = `${WORKSHOP_ROOM_URL}?teste=1&replay=1`;
export const WORKSHOP_CHECKOUT_URL = "https://mmclub.pt/pagar/4q9e2a65";

export const WA_KIND_LABEL: Record<WaKind, string> = {
  welcome: "Boas-vindas",
  grupo_lembrete: "Lembrete do grupo",
  prep_3h: "Faltam 3 horas",
  live: "Ao vivo",
  recovery_d0: "Recuperação (2 h depois)",
  recovery_d1: "Recuperação (dia seguinte)",
};

export const WA_KIND_WHEN: Record<WaKind, string> = {
  welcome: "5 min depois da inscrição (só se a sessão não tiver Grupo VIP)",
  grupo_lembrete: "30 min depois da inscrição (só se a sessão não tiver Grupo VIP)",
  prep_3h: "3 h antes da live (se a inscrição foi feita com 3h15 de antecedência)",
  live: "2 min antes da live",
  recovery_d0: "2 h depois do início da live",
  recovery_d1: "Dia seguinte às 13:30 (Lisboa)",
};

/** Nome do template aprovado na Meta para cada tipo. Pode ser trocado na Vercel: WHATSAPP_TEMPLATE_<TIPO>. */
export const WA_DEFAULT_TEMPLATES: Record<WaKind, string> = {
  welcome: "workshop_welcome",
  grupo_lembrete: "workshop_grupo_lembrete",
  prep_3h: "workshop_prep_3h",
  live: "workshop_live",
  recovery_d0: "recovery_d0",
  recovery_d1: "recovery_d1_v3",
};

const MIN = 60_000;
const H = 60 * MIN;

export type ScheduleInput = { createdAt: string; sessionAt: string; sessionDate: string };
export type ScheduledMessage = { kind: WaKind; scheduledFor: string };

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/**
 * Mensagens a agendar logo após a inscrição. Com Grupo VIP ativo, a página de confirmação já leva a
 * pessoa ao grupo, por isso não vão boas-vindas nem lembrete do grupo (poupa templates e protege o número).
 */
export function planWorkshopMessages(r: ScheduleInput, hasGroup: boolean): ScheduledMessage[] {
  const created = new Date(r.createdAt).getTime();
  const start = new Date(r.sessionAt).getTime();
  const at = (t: number) => new Date(t).toISOString();
  const out: ScheduledMessage[] = [];
  if (!hasGroup) {
    out.push({ kind: "welcome", scheduledFor: at(created + 5 * MIN) });
    out.push({ kind: "grupo_lembrete", scheduledFor: at(created + 30 * MIN) });
  }
  if (start - created >= 3 * H + 15 * MIN) out.push({ kind: "prep_3h", scheduledFor: at(start - 3 * H) });
  out.push({ kind: "live", scheduledFor: at(start - 2 * MIN) });
  out.push({ kind: "recovery_d0", scheduledFor: at(start + 2 * H) });
  out.push({ kind: "recovery_d1", scheduledFor: lisbonDateTimeToUtc(addDays(r.sessionDate, 1), "13:30") });
  // Nunca agendar o lembrete do grupo para depois do início da live.
  return out.filter((m) => !(m.kind === "grupo_lembrete" && new Date(m.scheduledFor).getTime() >= start));
}

/**
 * Até quando ainda faz sentido enviar. Depois disto a mensagem fica "skipped" (expirou): por exemplo se os
 * disparos estiveram desligados, nunca sai um "estamos ao vivo" de ontem.
 */
export function sendDeadline(kind: WaKind, scheduledFor: string, sessionAt: string): number {
  const s = new Date(sessionAt).getTime();
  const sched = new Date(scheduledFor).getTime();
  switch (kind) {
    case "welcome": return Math.min(sched + 6 * H, s);
    case "grupo_lembrete": return s - 15 * MIN;
    case "prep_3h": return s - 30 * MIN;
    case "live": return s + 30 * MIN;
    case "recovery_d0": return sched + 10 * H;
    case "recovery_d1": return sched + 8 * H;
  }
}

export function firstName(full: string | null | undefined): string {
  const f = (full ?? "").trim().split(/\s+/)[0] ?? "";
  if (!f) return "";
  return f.charAt(0).toUpperCase() + f.slice(1).toLowerCase();
}

/** "sábado, 20 de dezembro" (Lisboa). */
export function sessionDateLabel(sessionAt: string): string {
  return new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Lisbon" }).format(new Date(sessionAt));
}

function hourIn(sessionAt: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(sessionAt));
}

export type MessageContext = {
  fullName: string;
  sessionAt: string;
  /** Link do Grupo VIP da sessão, se houver. */
  groupUrl: string | null;
  /** Sala e gravação do grupo de investimento da pessoa; sem isto, as normais. */
  roomUrl?: string;
  replayUrl?: string;
  /** Link de pagamento do grupo de investimento; sem isto, o normal. */
  checkoutUrl?: string | null;
  /** Só quando o grupo de WhatsApp é próprio do grupo de investimento (escolhe o link curto dos SMS). */
  groupSegment?: "a" | "b" | "c" | null;
};

/** Texto livre (janela de 24 h aberta: sem custo de template). */
export function freeformText(kind: WaKind, c: MessageContext): string {
  const nome = firstName(c.fullName);
  const ola = nome ? `Olá ${nome}` : "Olá";
  const lisboa = hourIn(c.sessionAt, "Europe/Lisbon");
  const brasilia = hourIn(c.sessionAt, "America/Sao_Paulo");
  const data = sessionDateLabel(c.sessionAt);
  switch (kind) {
    case "welcome":
      return `${ola} 👋 O teu lugar no Workshop Marca Milionária está confirmado para ${data} às ${lisboa} (Lisboa) / ${brasilia} (Brasília). Entra no grupo VIP para receberes o link de acesso.${c.groupUrl ? `\n\n${c.groupUrl}` : ""}`;
    case "grupo_lembrete":
      return `${nome ? `${nome}, j` : "J"}á entraste no Grupo VIP do workshop? É lá que partilho o link da sala e os avisos antes de começarmos 👇${c.groupUrl ? `\n\n${c.groupUrl}` : ""}`;
    case "prep_3h":
      return `${nome ? `${nome}, f` : "F"}altam 3 horas! ⏰\n\nHoje às ${lisboa} (Lisboa) / ${brasilia} (Brasília) começa o Workshop Marca Milionária.\n\nReserva 90 minutos, prepara um caderno e fones. Mesmo antes de começar mando-te aqui o link da sala.`;
    case "live":
      return `🔴 ${nome ? `${nome}, c` : "C"}omeçámos!\n\nO Workshop Marca Milionária está ao vivo agora.\n\nEntra aqui:\n${c.roomUrl ?? WORKSHOP_ROOM_URL}\n\nRecomendo entrares desde o início para não perderes a base do método. Vejo-te lá 🚀`;
    case "recovery_d0":
      return `${ola}! Obrigado por te teres inscrito no Workshop Marca Milionária.\n\nSe não conseguiste ver tudo, a gravação está aqui:\n${c.replayUrl ?? WORKSHOP_REPLAY_URL}\n\nAs vagas para o programa estão abertas, com os bónus de início:\n${c.checkoutUrl ?? WORKSHOP_CHECKOUT_URL}`;
    case "recovery_d1":
      return `${ola}! Ontem mostrei no workshop como criar a tua loja do zero.\n\nSe tens alguma dúvida antes de entrares no programa, responde aqui que eu ou a minha equipa respondemos.\n\nPara garantires a tua vaga:\n${c.checkoutUrl ?? WORKSHOP_CHECKOUT_URL}`;
  }
}

type TemplateParam = { type: "text"; text: string } | { type: "image"; image: { link: string } };
export type TemplateComponent =
  | { type: "header"; parameters: TemplateParam[] }
  | { type: "body"; parameters: TemplateParam[] }
  | { type: "button"; sub_type: "url"; index: string; parameters: { type: "text"; text: string }[] };

export type TemplatePayload = { name: string; language: { code: string }; components: TemplateComponent[] };

/** Código do convite (o que vem depois de chat.whatsapp.com/), para o botão de URL dinâmico. */
export function inviteCode(groupUrl: string | null): string | null {
  const m = groupUrl?.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})/);
  return m ? m[1]! : null;
}

export type TemplateOptions = { name: string; lang: string; recoveryD1ImageUrl: string | null };

/**
 * Template oficial (janela fechada). As variáveis têm de bater certo com o template aprovado na Meta;
 * se não baterem, a Meta devolve erro 132000/132012 e a mensagem aparece como falhada nos Disparos.
 * Devolve { error } quando falta algo para poder enviar (ex.: sessão sem Grupo VIP).
 */
export function buildTemplate(kind: WaKind, c: MessageContext, o: TemplateOptions): TemplatePayload | { error: string } {
  const nome = firstName(c.fullName) || "olá";
  const text = (t: string): TemplateParam => ({ type: "text", text: t });
  const base = { name: o.name, language: { code: o.lang } };
  switch (kind) {
    case "welcome":
      return { ...base, components: [{ type: "body", parameters: [text(nome), text(sessionDateLabel(c.sessionAt)), text(hourIn(c.sessionAt, "Europe/Lisbon"))] }] };
    case "grupo_lembrete": {
      const code = inviteCode(c.groupUrl);
      if (!code) return { error: "Sem link do Grupo VIP para esta sessão" };
      return { ...base, components: [{ type: "body", parameters: [text(nome)] }, { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] }] };
    }
    case "prep_3h":
      return { ...base, components: [{ type: "body", parameters: [text(nome)] }] };
    case "live":
      // O link da sala está escrito no template aprovado na Meta: não dá para o trocar por pessoa.
      if (c.roomUrl && c.roomUrl !== WORKSHOP_ROOM_URL) return { error: "Este grupo tem uma sala própria e o template da Meta tem o link normal" };
      return { ...base, components: [{ type: "header", parameters: [text(nome)] }] };
    case "recovery_d0":
      return { ...base, components: [{ type: "body", parameters: [text(nome), text(c.replayUrl ?? WORKSHOP_REPLAY_URL)] }] };
    case "recovery_d1":
      if (!o.recoveryD1ImageUrl) return { error: "Falta a imagem do cabeçalho (WHATSAPP_RECOVERY_D1_IMAGE_URL na Vercel)" };
      return { ...base, components: [{ type: "header", parameters: [{ type: "image", image: { link: o.recoveryD1ImageUrl } }] }, { type: "body", parameters: [text(nome)] }] };
  }
}

/** O que fazer com um erro da Meta (código em error.code). */
export type ErrorAction = "fallback_template" | "invalid_number" | "retry" | "fail";
export const WA_MAX_RETRIES = 5;

export function classifyError(httpStatus: number, code: number | null, message = ""): ErrorAction {
  if (code === 131047 || /24.?h|re-?engagement|window/i.test(message)) return "fallback_template";
  if (code === 131026) return "invalid_number";
  // Limites temporários, erros da Meta e da rede: tentar de novo daqui a 2 min.
  const retryCodes = new Set([1, 2, 4, 17, 341, 613, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);
  if (code !== null && retryCodes.has(code)) return "retry";
  if (httpStatus === 0 || httpStatus === 429 || httpStatus >= 500) return "retry";
  return "fail";
}

export function windowOpen(expiresAt: string | null | undefined, now: number): boolean {
  if (!expiresAt) return false;
  // Margem de 1 min para a mensagem não chegar à Meta já com a janela fechada.
  return new Date(expiresAt).getTime() > now + MIN;
}

/** Números que podem ser o mesmo contacto: no Brasil o WhatsApp às vezes tira o 9 do telemóvel. */
export function phoneCandidates(waId: string): string[] {
  const d = waId.replace(/\D/g, "");
  const out = new Set([`+${d}`]);
  if (d.startsWith("55") && d.length === 12) out.add(`+${d.slice(0, 4)}9${d.slice(4)}`);
  if (d.startsWith("55") && d.length === 13 && d[4] === "9") out.add(`+${d.slice(0, 4)}${d.slice(5)}`);
  return [...out];
}

/** "SAIR", "STOP"... numa resposta = não enviar mais nada a esta pessoa. */
export function isOptOut(text: string | null | undefined): boolean {
  return /^\s*(sair|stop|parar|cancelar|remover|unsubscribe)\s*[.!]*\s*$/i.test(text ?? "");
}

export type WaSender = { id: string; label: string };

/** WHATSAPP_PHONE_NUMBER_ID="id1:+351…,id2:+351…" → números que enviam (o rótulo é opcional). */
export function parseSenders(raw: string | undefined): WaSender[] {
  return (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
    const [id, ...rest] = s.split(":");
    return { id: id!.trim(), label: rest.join(":").trim() || id!.trim() };
  }).filter((s) => /^\d{5,30}$/.test(s.id));
}

/**
 * Número que fala com esta inscrição: metade das inscrições para cada número (pedido do victor, 20/12),
 * sempre o mesmo para a mesma pessoa, porque a janela de 24 h é por número.
 */
export function senderFor(reservationId: string, senders: WaSender[]): WaSender | null {
  if (!senders.length) return null;
  let h = 0;
  for (const ch of reservationId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return senders[h % senders.length]!;
}
