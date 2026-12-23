/**
 * Disparos de WhatsApp do Workshop Marca Milionária pela API oficial da Meta (WhatsApp Cloud API).
 * Pedido do victor, 20/12/2026. Regras puras em whatsapp-rules.ts.
 *
 * Variáveis na Vercel:
 *   WHATSAPP_ACCESS_TOKEN        token permanente (utilizador de sistema) com whatsapp_business_messaging
 *   WHATSAPP_PHONE_NUMBER_ID     id(s) do(s) número(s) na Meta, separados por vírgula, com rótulo opcional:
 *                                "1220982041103642:+351924172102,1288728164318453:+351910739639".
 *                                Com dois números, metade das inscrições sai por cada um (sempre o mesmo por pessoa).
 *   WHATSAPP_VERIFY_TOKEN        texto escolhido por nós, para a Meta confirmar o webhook
 *   WHATSAPP_APP_SECRET          segredo da app Meta (confirma que os avisos vêm mesmo da Meta)
 *   WHATSAPP_DISPATCH_ENABLED=1  liga o envio. Sem isto as mensagens ficam na fila e nada sai.
 *   WHATSAPP_TEMPLATE_LANG       idioma dos templates (por defeito pt_PT)
 *   WHATSAPP_TEMPLATE_<TIPO>     nome do template, se for diferente do padrão (ex.: WHATSAPP_TEMPLATE_RECOVERY_D1)
 *   WHATSAPP_RECOVERY_D1_IMAGE_URL  imagem do cabeçalho do recovery_d1_v3
 *   WHATSAPP_GRAPH_VERSION       versão da Graph API (por defeito v23.0)
 */
import { attendedLive } from "./attendance";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  RECOVERY_KINDS, WA_DEFAULT_TEMPLATES, WA_KINDS, WA_KIND_LABEL, WA_MAX_RETRIES,
  buildTemplate, classifyError, freeformText, isOptOut, parseSenders, phoneCandidates, planWorkshopMessages,
  sendDeadline, senderFor, windowOpen, type MessageContext, type TemplatePayload, type WaKind,
} from "./whatsapp-rules";
import { samePhone } from "./attendance";
import { resolveLinks, segmentOf, type SegmentLinkRow } from "./segments";
import { loadInvestments, loadSegmentLinks } from "./segments.server";
import { sessionDayMonth } from "./session";

const db = supabaseAdmin as any;
const MIN = 60_000;

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function whatsappConfig() {
  const templates = Object.fromEntries(
    WA_KINDS.map((k) => [k, env(`WHATSAPP_TEMPLATE_${k.toUpperCase()}`) ?? WA_DEFAULT_TEMPLATES[k]]),
  ) as Record<WaKind, string>;
  return {
    enabled: env("WHATSAPP_DISPATCH_ENABLED") === "1",
    token: env("WHATSAPP_ACCESS_TOKEN"),
    senders: parseSenders(env("WHATSAPP_PHONE_NUMBER_ID")),
    verifyToken: env("WHATSAPP_VERIFY_TOKEN"),
    appSecret: env("WHATSAPP_APP_SECRET"),
    lang: env("WHATSAPP_TEMPLATE_LANG") ?? "pt_PT",
    graphVersion: env("WHATSAPP_GRAPH_VERSION") ?? "v23.0",
    recoveryD1ImageUrl: env("WHATSAPP_RECOVERY_D1_IMAGE_URL") ?? null,
    templates,
  };
}

type SendResult =
  | { ok: true; id: string | null }
  | { ok: false; status: number; code: number | null; message: string };

async function graphSend(phoneNumberId: string | null, to: string, message: { type: "text"; text: string } | { type: "template"; template: TemplatePayload }): Promise<SendResult> {
  const cfg = whatsappConfig();
  if (!cfg.token || !phoneNumberId) return { ok: false, status: 400, code: null, message: "Faltam WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID na Vercel" };
  const body = message.type === "text"
    ? { messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/\D/g, ""), type: "text", text: { body: message.text, preview_url: true } }
    : { messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/\D/g, ""), type: "template", template: message.template };
  try {
    const res = await fetch(`https://graph.facebook.com/${cfg.graphVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { code?: number; message?: string; error_data?: { details?: string } } };
    if (res.ok && json.messages?.length) return { ok: true, id: json.messages[0]?.id ?? null };
    const e = json.error ?? {};
    const msg = [e.message, e.error_data?.details].filter(Boolean).join(" — ") || `HTTP ${res.status}`;
    return { ok: false, status: res.status, code: typeof e.code === "number" ? e.code : null, message: msg.slice(0, 600) };
  } catch (err) {
    return { ok: false, status: 0, code: null, message: `Rede: ${(err as Error).message}`.slice(0, 300) };
  }
}

export async function groupUrlFor(sessionDate: string, cache?: Map<string, string | null>): Promise<string | null> {
  if (cache?.has(sessionDate)) return cache.get(sessionDate) ?? null;
  const { data } = await db.rpc("get_session_group_link", { _session_tag: sessionDayMonth(sessionDate) });
  const url = typeof data === "string" && data ? data : null;
  cache?.set(sessionDate, url);
  return url;
}

export type Reservation = {
  id: string; full_name: string; email: string; phone: string; session_date: string; session_at: string; created_at: string;
  whatsapp_window_expires_at: string | null; purchased: boolean; messages_paused: boolean; attended_at: string | null;
};
export const RES_COLS = "id, full_name, email, phone, session_date, session_at, created_at, whatsapp_window_expires_at, purchased, messages_paused, attended_at";

/** Dados de uma mensagem, com os links do grupo de investimento da pessoa (ou os normais). */
export async function contextFor(
  r: Reservation, segLinks: SegmentLinkRow[], investments: Map<string, string>, cache?: Map<string, string | null>,
): Promise<MessageContext> {
  const segment = segmentOf(investments.get(r.id));
  const own = resolveLinks(segLinks, segment, r.session_date);
  return {
    fullName: r.full_name, sessionAt: r.session_at, roomUrl: own.roomUrl, replayUrl: own.replayUrl, checkoutUrl: own.checkoutUrl,
    groupUrl: own.groupUrl ?? (await groupUrlFor(r.session_date, cache)), groupSegment: own.groupUrl ? segment : null,
  };
}

/** Agenda as mensagens de uma inscrição (chamado logo após gravar a reserva). Nunca duplica. */
export async function scheduleWorkshopWhatsapp(reservationId: string, cache?: Map<string, string | null>): Promise<{ ok: boolean; queued: number; error?: string }> {
  const { data: r, error } = await db.from("workshop_reservations").select("id, phone, session_date, session_at, created_at").eq("id", reservationId).maybeSingle();
  if (error || !r) return { ok: false, queued: 0, error: error?.message ?? "reserva não encontrada" };
  const hasGroup = Boolean(await groupUrlFor(r.session_date, cache));
  const plan = planWorkshopMessages({ createdAt: r.created_at, sessionAt: r.session_at, sessionDate: r.session_date }, hasGroup);
  const rows = plan.map((m) => ({ reservation_id: r.id, phone: r.phone, kind: m.kind, scheduled_for: m.scheduledFor, payload: { has_group: hasGroup } }));
  const ins = await db.from("whatsapp_messages").upsert(rows, { onConflict: "reservation_id,kind", ignoreDuplicates: true });
  if (ins.error) {
    console.error("[whatsapp] agendar falhou", ins.error.message?.slice(0, 160));
    return { ok: false, queued: 0, error: ins.error.message };
  }
  return { ok: true, queued: rows.length };
}

type MsgRow = { id: string; reservation_id: string; phone: string; kind: WaKind; scheduled_for: string; retry_count: number; payload: Record<string, unknown> | null; status: string };

async function update(id: string, patch: Record<string, unknown>) {
  await db.from("whatsapp_messages").update({ ...patch, locked_until: null, updated_at: new Date().toISOString() }).eq("id", id);
}

async function alertLiveFailure(m: MsgRow, r: Reservation, error: string) {
  const key = env("RESEND_API_KEY");
  if (!key) return;
  const html = `<p>A mensagem de WhatsApp "${WA_KIND_LABEL[m.kind]}" falhou depois de ${WA_MAX_RETRIES} tentativas.</p>
<p><strong>Inscrito:</strong> ${r.full_name.replace(/</g, "&lt;")} (${r.phone})<br><strong>Erro:</strong> ${error.replace(/</g, "&lt;")}</p>
<p>Ver em https://mmclub.pt/webinar/disparos/whatsapp</p>`;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "x-mm-access-email": "1" },
    body: JSON.stringify({ from: "MM Club <geral@mmclub.pt>", to: ["geral@mmclub.pt"], subject: "⚠️ WhatsApp do workshop: mensagem da live falhou", html }),
  }).catch(() => undefined);
}

/** Envia uma mensagem já apanhada (status "sending"). Janela aberta = texto livre; fechada = template. */
async function deliver(m: MsgRow, r: Reservation, ctx: MessageContext, now: number): Promise<"sent" | "failed" | "retry" | "skipped"> {
  // As mensagens com vagas/pagamento só vão para quem participou na live.
  if (RECOVERY_KINDS.has(m.kind) && !attendedLive(r.attended_at, r.session_at)) { await update(m.id, { status: "skipped", error: "Não participou na live" }); return "skipped"; }
  const cfg = whatsappConfig();
  const sender = senderFor(r.id, cfg.senders);
  const from = sender?.id ?? null;
  const forceTemplate = Boolean(m.payload?.force_template);
  const open = !forceTemplate && windowOpen(r.whatsapp_window_expires_at, now);
  let mode: "freeform" | "template" = open ? "freeform" : "template";
  let res: SendResult;
  if (open) {
    res = await graphSend(from, r.phone, { type: "text", text: freeformText(m.kind, ctx) });
    // A Meta disse que a janela já fechou: vai logo o template, na mesma execução.
    if (!res.ok && classifyError(res.status, res.code, res.message) === "fallback_template") mode = "template";
  } else {
    res = { ok: false, status: 0, code: null, message: "" };
  }
  if (mode === "template") {
    const tpl = buildTemplate(m.kind, ctx, { name: cfg.templates[m.kind], lang: cfg.lang, recoveryD1ImageUrl: cfg.recoveryD1ImageUrl });
    if ("error" in tpl) {
      await update(m.id, { status: "skipped", error: tpl.error, mode: "template" });
      return "skipped";
    }
    res = await graphSend(from, r.phone, { type: "template", template: tpl });
  }
  if (res.ok) {
    await update(m.id, { status: "sent", sent_at: new Date().toISOString(), mode, provider_message_id: res.id, delivery_status: "sent", error: null, payload: { sender: from } });
    return "sent";
  }
  const action = classifyError(res.status, res.code, res.message);
  const err = `${res.code ?? res.status}: ${res.message}`;
  if (action === "invalid_number") {
    await update(m.id, { status: "failed", error: `Número sem WhatsApp (${err})`, mode });
    await db.from("workshop_reservations").update({ messages_paused: true }).eq("id", r.id);
    await db.from("whatsapp_messages").update({ status: "skipped", error: "Número sem WhatsApp", updated_at: new Date().toISOString() })
      .eq("reservation_id", r.id).eq("status", "pending");
    return "failed";
  }
  if (action === "retry" && m.retry_count + 1 < WA_MAX_RETRIES) {
    await update(m.id, { status: "pending", retry_count: m.retry_count + 1, scheduled_for: new Date(now + 2 * MIN).toISOString(), error: err, mode });
    return "retry";
  }
  await update(m.id, { status: "failed", retry_count: m.retry_count + 1, error: err, mode });
  if (m.kind === "live") await alertLiveFailure(m, r, err);
  return "failed";
}

/** Compradores (pagamento pago depois da inscrição, por email ou telefone) saem da recuperação. */
export async function findBuyers(list: Reservation[]): Promise<Set<string>> {
  const buyers = new Set<string>();
  const candidates = list.filter((r) => !r.purchased);
  if (!candidates.length) return buyers;
  const since = candidates.reduce((min, r) => (r.created_at < min ? r.created_at : min), candidates[0]!.created_at);
  const pays: Array<{ email: string | null; phone: string | null; paid_at: string | null; created_at: string }> = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await db.from("mmpay_payments").select("email, phone, paid_at, created_at")
      .or("status.eq.paid,paid_at.not.is.null").gte("created_at", since).order("created_at").range(from, from + 999);
    if (error || !data?.length) break;
    pays.push(...data);
    if (data.length < 1000) break;
  }
  for (const r of candidates) {
    const em = r.email.trim().toLowerCase();
    if (pays.some((p) => (p.paid_at ?? p.created_at) >= r.created_at && ((p.email && p.email.trim().toLowerCase() === em) || samePhone(p.phone, r.phone)))) buyers.add(r.id);
  }
  if (buyers.size) await db.from("workshop_reservations").update({ purchased: true }).in("id", [...buyers]);
  return buyers;
}

/** Cron de minuto a minuto: agenda inscrições que ficaram por agendar e envia o que está na hora. */
export async function runWhatsappDispatch() {
  const cfg = whatsappConfig();
  if (!cfg.enabled) return { ok: true, disabled: true };
  if (!cfg.token || !cfg.senders.length) return { ok: false, error: "missing_credentials" };
  const now = Date.now();
  const groups = new Map<string, string | null>();

  // Rede de segurança: inscrições da última meia hora sem mensagens agendadas.
  const { data: recent } = await db.from("workshop_reservations").select("id").gte("created_at", new Date(now - 30 * MIN).toISOString()).limit(500);
  for (const r of (recent ?? []) as { id: string }[]) await scheduleWorkshopWhatsapp(r.id, groups);

  const { data: claimed, error } = await db.rpc("claim_whatsapp_messages", { _limit: 50 });
  if (error) return { ok: false, error: error.message };
  const msgs = (claimed ?? []) as MsgRow[];
  if (!msgs.length) return { ok: true, claimed: 0 };

  const { data: resRows } = await db.from("workshop_reservations").select(RES_COLS).in("id", [...new Set(msgs.map((m) => m.reservation_id))]);
  const byId = new Map(((resRows ?? []) as Reservation[]).map((r) => [r.id, r]));
  const needsBuyerCheck = [...byId.values()].filter((r) => msgs.some((m) => m.reservation_id === r.id && RECOVERY_KINDS.has(m.kind)));
  const buyers = await findBuyers(needsBuyerCheck);
  const [segLinks, investments] = await Promise.all([loadSegmentLinks(), loadInvestments([...byId.keys()])]);

  const counts = { sent: 0, failed: 0, retry: 0, skipped: 0, cancelled: 0 };
  const queue = [...msgs];
  const worker = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const r = byId.get(m.reservation_id);
      if (!r) { await update(m.id, { status: "cancelled", error: "Inscrição apagada" }); counts.cancelled++; continue; }
      if (RECOVERY_KINDS.has(m.kind) && (r.purchased || buyers.has(r.id))) { await update(m.id, { status: "cancelled", error: "Já comprou" }); counts.cancelled++; continue; }
      if (r.messages_paused) { await update(m.id, { status: "skipped", error: "Mensagens em pausa para esta pessoa" }); counts.skipped++; continue; }
      if (now > sendDeadline(m.kind, m.scheduled_for, r.session_at)) { await update(m.id, { status: "skipped", error: "Expirou (passou a hora de enviar)" }); counts.skipped++; continue; }
      const ctx = await contextFor(r, segLinks, investments, groups);
      counts[await deliver(m, r, ctx, Date.now())]++;
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  console.log(`[whatsapp] apanhadas=${msgs.length} ${JSON.stringify(counts)}`);
  return { ok: true, claimed: msgs.length, ...counts };
}

/** Confirma a assinatura X-Hub-Signature-256 dos avisos da Meta. */
export async function verifyMetaSignature(rawBody: string, header: string | null): Promise<boolean> {
  const secret = whatsappConfig().appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const { createHmac, timingSafeEqual } = await import("crypto");
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"), "utf8");
  const got = Buffer.from(header.slice(7), "utf8");
  return expected.length === got.length && timingSafeEqual(expected, got);
}

type InboundValue = {
  metadata?: { phone_number_id?: string };
  messages?: Array<{ from?: string; id?: string; timestamp?: string; type?: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }>;
  statuses?: Array<{ id?: string; status?: string; timestamp?: string; errors?: Array<{ code?: number; title?: string; message?: string; error_data?: { details?: string } }> }>;
};

/** Avisos da Meta: respostas dos leads (abrem a janela de 24 h) e estados das mensagens enviadas. */
export async function handleWhatsappWebhook(body: unknown) {
  const entries = ((body as { entry?: Array<{ changes?: Array<{ value?: InboundValue }> }> })?.entry ?? []);
  const values = entries.flatMap((e) => (e.changes ?? []).map((c) => c.value ?? {}));
  let inbound = 0;
  let statuses = 0;
  for (const v of values) {
    for (const msg of v.messages ?? []) {
      if (!msg.from) continue;
      inbound++;
      await handleInbound(v.metadata?.phone_number_id ?? null, msg.from, Number(msg.timestamp) * 1000 || Date.now(), msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title ?? null);
    }
    for (const s of v.statuses ?? []) {
      if (!s.id || !s.status) continue;
      statuses++;
      await handleStatus(s);
    }
  }
  return { ok: true, inbound, statuses };
}

async function handleInbound(toNumberId: string | null, waId: string, at: number, text: string | null) {
  const now = Date.now();
  const { data } = await db.from("workshop_reservations").select(RES_COLS)
    .in("phone", phoneCandidates(waId)).gte("session_at", new Date(now - 7 * 24 * 60 * MIN).toISOString());
  const senders = whatsappConfig().senders;
  // A janela de 24 h é por número: só conta se a pessoa escreveu para o número que lhe envia.
  const list = ((data ?? []) as Reservation[]).filter((r) => !toNumberId || senders.length < 2 || senderFor(r.id, senders)?.id === toNumberId);
  if (!list.length) return;
  const expires = new Date(Math.min(at, now) + 24 * 60 * MIN).toISOString();
  const patch: Record<string, unknown> = { whatsapp_window_expires_at: expires };
  if (isOptOut(text)) patch.messages_paused = true;
  await db.from("workshop_reservations").update(patch).in("id", list.map((r) => r.id));
  if (patch.messages_paused || !whatsappConfig().enabled) return;

  // Boas-vindas ainda por enviar: apanha-a já (só uma execução consegue) e vai em texto livre, sem custo.
  const groups = new Map<string, string | null>();
  const [segLinks, investments] = await Promise.all([loadSegmentLinks(), loadInvestments(list.map((r) => r.id))]);
  for (const r of list) {
    const { data: claimed } = await db.from("whatsapp_messages")
      .update({ status: "sending", locked_until: new Date(now + 3 * MIN).toISOString(), updated_at: new Date().toISOString() })
      .eq("reservation_id", r.id).eq("kind", "welcome").eq("status", "pending").select("*");
    const m = (claimed ?? [])[0] as MsgRow | undefined;
    if (!m) continue;
    const ctx = await contextFor(r, segLinks, investments, groups);
    await deliver(m, { ...r, whatsapp_window_expires_at: expires }, ctx, Date.now());
  }
}

type StatusValue = NonNullable<InboundValue["statuses"]>[number];

async function handleStatus(s: StatusValue) {
  const { data } = await db.from("whatsapp_messages").select("id, mode, status, kind, reservation_id").eq("provider_message_id", s.id).limit(1);
  const row = (data ?? [])[0] as { id: string; mode: string | null; status: string; kind: WaKind; reservation_id: string } | undefined;
  if (!row) return;
  const at = new Date((Number(s.timestamp) || Date.now() / 1000) * 1000).toISOString();
  const nowIso = new Date().toISOString();
  if (s.status === "delivered") return db.from("whatsapp_messages").update({ delivery_status: "delivered", delivered_at: at, updated_at: nowIso }).eq("id", row.id).neq("delivery_status", "read");
  if (s.status === "read") return db.from("whatsapp_messages").update({ delivery_status: "read", read_at: at, updated_at: nowIso }).eq("id", row.id);
  if (s.status !== "failed") return;
  const e = s.errors?.[0];
  const code = typeof e?.code === "number" ? e.code : null;
  const message = [e?.title ?? e?.message, e?.error_data?.details].filter(Boolean).join(" — ");
  const action = classifyError(400, code, message);
  // Texto livre recusado por a janela ter fechado entretanto: volta à fila e sai como template.
  if (action === "fallback_template" && row.mode === "freeform") {
    return db.from("whatsapp_messages").update({
      status: "pending", scheduled_for: nowIso, provider_message_id: null, delivery_status: "failed",
      error: `${code}: ${message} (vai como template)`.slice(0, 1000), payload: { force_template: true }, updated_at: nowIso,
    }).eq("id", row.id);
  }
  await db.from("whatsapp_messages").update({ status: "failed", delivery_status: "failed", error: `${code ?? ""}: ${message}`.slice(0, 1000), updated_at: nowIso }).eq("id", row.id);
  if (action === "invalid_number") {
    await db.from("workshop_reservations").update({ messages_paused: true }).eq("id", row.reservation_id);
  }
}

/** Envio de teste de um template para um número escrito no painel (sem passar pela fila). */
export async function sendWhatsappTest(phone: string, kind: WaKind, name: string) {
  const cfg = whatsappConfig();
  const { workshopSessionFor } = await import("./session");
  const session = workshopSessionFor(new Date());
  const groupUrl = await groupUrlFor(session.date);
  const tpl = buildTemplate(kind, { fullName: name, sessionAt: session.startsAt, groupUrl: groupUrl ?? "https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA" },
    { name: cfg.templates[kind], lang: cfg.lang, recoveryD1ImageUrl: cfg.recoveryD1ImageUrl });
  if ("error" in tpl) return { ok: false as const, error: tpl.error };
  const res = await graphSend(senderFor(phone, cfg.senders)?.id ?? null, phone, { type: "template", template: tpl });
  return res.ok ? { ok: true as const, id: res.id } : { ok: false as const, error: `${res.code ?? res.status}: ${res.message}` };
}
