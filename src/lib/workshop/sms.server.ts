/**
 * Disparos de SMS do Workshop Marca Milionária pela IntegraX (pedido do victor, 20/12/2026).
 * Mesma agenda do WhatsApp (planWorkshopMessages), textos curtos em sms-rules.ts.
 *
 * Variáveis na Vercel:
 *   INTEGRAX_TOKEN          token da integração (painel IntegraX › /dashboard/external). Vai no endereço do
 *                           pedido: nunca o escrever em logs nem em erros.
 *   INTEGRAX_SMS_FROM       remetente ("from") dado pela IntegraX (ex.: 29094)
 *   SMS_DISPATCH_ENABLED=1  liga o envio. Sem isto as mensagens ficam agendadas e nada sai.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { attendedLive, isOfferText } from "./attendance";
import { RECOVERY_KINDS, WA_KIND_LABEL, sendDeadline, type MessageContext, type WaKind } from "./whatsapp-rules";
import {
  SMS_BATCH_MAX, SMS_MAX_RETRIES, classifySmsError, manualSmsText, parseSmsKinds, planSmsMessages, integraxError, parseBatchIds, parseInvalidIndexes, smsPhone, smsSegments, smsText,
} from "./sms-rules";
import { resolveLinks, segmentOf, welcomeAt } from "./segments";
import { loadInvestments, loadSegmentLinks } from "./segments.server";
import { RES_COLS, contextFor, findBuyers, groupUrlFor, type Reservation } from "./whatsapp.server";

const db = supabaseAdmin as any;
const MIN = 60_000;
const API = "https://sms.aresfun.com/v1/integration";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function smsConfig() {
  return {
    enabled: env("SMS_DISPATCH_ENABLED") === "1",
    token: env("INTEGRAX_TOKEN"),
    from: env("INTEGRAX_SMS_FROM"),
    kinds: parseSmsKinds(env("SMS_KINDS")),
  };
}

type ApiResult = { ok: true; status: number; json: unknown } | { ok: false; status: number; json: unknown; message: string };

async function integrax(path: string, body?: unknown): Promise<ApiResult> {
  const { token } = smsConfig();
  if (!token) return { ok: false, status: 400, json: null, message: "Falta INTEGRAX_TOKEN na Vercel" };
  try {
    const res = await fetch(`${API}/${encodeURIComponent(token)}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const json = await res.json().catch(() => null);
    const o = (json ?? {}) as Record<string, unknown>;
    const failed = !res.ok || o.success === false || (typeof o.error === "number" && o.error !== 0) || (typeof o.error === "boolean" && o.error);
    return failed ? { ok: false, status: res.status, json, message: integraxError(json, res.status) } : { ok: true, status: res.status, json };
  } catch (err) {
    // Só a mensagem do erro: o endereço tem o token.
    return { ok: false, status: 0, json: null, message: `Rede: ${(err as Error).name}` };
  }
}

/** Saldo da conta IntegraX (para o painel). */
export async function smsCredits(): Promise<{ ok: boolean; credits: number | null; raw?: unknown; error?: string }> {
  if (!smsConfig().token) return { ok: false, credits: null, error: "Falta INTEGRAX_TOKEN" };
  const r = await integrax("/consult/credits");
  if (!r.ok) return { ok: false, credits: null, error: r.message };
  const o = (r.json ?? {}) as Record<string, any>;
  const v = o.credits ?? o.balance ?? o.saldo ?? o.data?.credits ?? o.data?.balance ?? o.data?.saldo;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return { ok: true, credits: Number.isFinite(n) ? n : null, raw: Number.isFinite(n) ? undefined : r.json };
}

/** Agenda os SMS de uma inscrição (logo após gravar a reserva). Nunca duplica. */
export async function scheduleWorkshopSms(reservationId: string, cache?: Map<string, string | null>, force = false): Promise<{ ok: boolean; queued: number; error?: string }> {
  // Com os SMS automáticos desligados não se agenda nada (victor, 20/12 20:04). O botão "Agendar inscritos atuais" força.
  if (!force && !smsConfig().enabled) return { ok: true, queued: 0 };
  const { data: r, error } = await db.from("workshop_reservations").select("id, phone, session_date, session_at, created_at").eq("id", reservationId).maybeSingle();
  if (error || !r) return { ok: false, queued: 0, error: error?.message ?? "reserva não encontrada" };
  const hasGroup = Boolean(await groupUrlFor(r.session_date, cache));
  const plan = planSmsMessages({ createdAt: r.created_at, sessionAt: r.session_at, sessionDate: r.session_date }, hasGroup, smsConfig().kinds);
  if (!plan.length) return { ok: true, queued: 0 };
  // Sem resposta ao orçamento, as boas-vindas esperam 5 min (saem logo que ela chega: releaseWelcomeSms).
  const welcome = plan.find((m) => m.kind === "welcome");
  if (welcome) welcome.scheduledFor = new Date(welcomeAt(r.created_at, (await loadInvestments([r.id])).has(r.id))).toISOString();
  const rows = plan.map((m) => ({ reservation_id: r.id, phone: r.phone, kind: m.kind, scheduled_for: m.scheduledFor, payload: { has_group: hasGroup } }));
  const ins = await db.from("sms_messages").upsert(rows, { onConflict: "reservation_id,kind", ignoreDuplicates: true });
  if (ins.error) {
    console.error("[sms] agendar falhou", ins.error.message?.slice(0, 160));
    return { ok: false, queued: 0, error: ins.error.message };
  }
  return { ok: true, queued: rows.length };
}

type MsgRow = { id: string; reservation_id: string; phone: string; kind: WaKind; scheduled_for: string; retry_count: number; status: string };

async function update(id: string, patch: Record<string, unknown>) {
  await db.from("sms_messages").update({ ...patch, locked_until: null, updated_at: new Date().toISOString() }).eq("id", id);
}

async function alertLiveFailure(r: Reservation, error: string) {
  const key = env("RESEND_API_KEY");
  if (!key) return;
  const html = `<p>O SMS "${WA_KIND_LABEL.live}" falhou depois de ${SMS_MAX_RETRIES} tentativas.</p>
<p><strong>Inscrito:</strong> ${r.full_name.replace(/</g, "&lt;")} (${r.phone})<br><strong>Erro:</strong> ${error.replace(/</g, "&lt;")}</p>
<p>Ver em https://mmclub.pt/webinar/disparos/sms</p>`;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "x-mm-access-email": "1" },
    body: JSON.stringify({ from: "MM Club <geral@mmclub.pt>", to: ["geral@mmclub.pt"], subject: "⚠️ SMS do workshop: mensagem da live falhou", html }),
  }).catch(() => undefined);
}

type Ready = { m: MsgRow; r: Reservation; to: string; text: string };

/** Envia um lote (até 500) num só pedido. Devolve quantas saíram, falharam ou voltam à fila. */
async function sendBatch(items: Ready[], from: string, now: number) {
  const counts = { sent: 0, failed: 0, retry: 0 };
  if (!items.length) return counts;
  const res = await integrax("/send-sms/batch", { from, messages: items.map((i) => ({ to: i.to, message: i.text })) });
  if (res.ok) {
    const ids = parseBatchIds(res.json, items.length);
    const sentAt = new Date().toISOString();
    await Promise.all(items.map((i, k) => update(i.m.id, {
      status: "sent", sent_at: sentAt, provider_message_id: ids[k], message: i.text, segments: smsSegments(i.text), error: null,
    })));
    counts.sent = items.length;
    return counts;
  }
  // Lote recusado por causa de alguns números/textos: esses falham, os outros voltam já à fila.
  const bad = new Set(parseInvalidIndexes(res.json));
  if (bad.size && bad.size < items.length) {
    await Promise.all(items.map((i, k) => bad.has(k)
      ? update(i.m.id, { status: "failed", error: `Recusado pela IntegraX: ${res.message}`, message: i.text })
      : update(i.m.id, { status: "pending", scheduled_for: new Date(now).toISOString() })));
    counts.failed = bad.size;
    counts.retry = items.length - bad.size;
    return counts;
  }
  const err = `${res.status || "rede"}: ${res.message}`;
  const retry = classifySmsError(res.status) === "retry";
  for (const i of items) {
    if (retry && i.m.retry_count + 1 < SMS_MAX_RETRIES) {
      await update(i.m.id, { status: "pending", retry_count: i.m.retry_count + 1, scheduled_for: new Date(now + 2 * MIN).toISOString(), error: err });
      counts.retry++;
    } else {
      await update(i.m.id, { status: "failed", retry_count: i.m.retry_count + 1, error: err, message: i.text });
      if (i.m.kind === "live") await alertLiveFailure(i.r, err);
      counts.failed++;
    }
  }
  return counts;
}

/**
 * Nos 10 min antes da live, garante o SMS "ao vivo" de todos os inscritos dessa sessão, mesmo dos que se
 * inscreveram antes de este tipo estar ligado (victor, 22/12). Quem já o tem na fila não é duplicado.
 */
async function queueLiveForUpcoming(now: number) {
  for (let off = 0; off < 20_000; off += 1000) {
    const { data, error } = await db.from("workshop_reservations").select("id, phone, session_at")
      .gt("session_at", new Date(now).toISOString()).lte("session_at", new Date(now + 10 * MIN).toISOString())
      .order("id").range(off, off + 999);
    if (error) { console.error("[sms] ler inscritos da live falhou", error.message?.slice(0, 160)); return; }
    const list = (data ?? []) as Array<{ id: string; phone: string; session_at: string }>;
    if (list.length) {
      const rows = list.map((r) => ({ reservation_id: r.id, phone: r.phone, kind: "live", scheduled_for: new Date(new Date(r.session_at).getTime() - 2 * MIN).toISOString(), payload: { backfill: true } }));
      const ins = await db.from("sms_messages").upsert(rows, { onConflict: "reservation_id,kind", ignoreDuplicates: true });
      if (ins.error) console.error("[sms] agendar ao vivo falhou", ins.error.message?.slice(0, 160));
    }
    if (list.length < 1000) return;
  }
}

/** Cron de minuto a minuto: agenda o que ficou por agendar e envia o que está na hora, em lote. */
export async function runSmsDispatch() {
  const cfg = smsConfig();
  if (!cfg.enabled) return { ok: true, disabled: true };
  if (!cfg.token || !cfg.from) return { ok: false, error: "missing_credentials" };
  const now = Date.now();
  const groups = new Map<string, string | null>();

  const { data: recent } = await db.from("workshop_reservations").select("id").gte("created_at", new Date(now - 30 * MIN).toISOString()).limit(500);
  for (const r of (recent ?? []) as { id: string }[]) await scheduleWorkshopSms(r.id, groups);

  if (cfg.kinds.has("live")) await queueLiveForUpcoming(now);

  const { data: claimed, error } = await db.rpc("claim_sms_messages", { _limit: SMS_BATCH_MAX });
  if (error) return { ok: false, error: error.message };
  const msgs = (claimed ?? []) as MsgRow[];
  if (!msgs.length) return { ok: true, claimed: 0 };

  const { data: resRows } = await db.from("workshop_reservations").select(RES_COLS).in("id", [...new Set(msgs.map((m) => m.reservation_id))]);
  const byId = new Map(((resRows ?? []) as Reservation[]).map((r) => [r.id, r]));
  const buyers = await findBuyers([...byId.values()].filter((r) => msgs.some((m) => m.reservation_id === r.id && RECOVERY_KINDS.has(m.kind))));

  const [segLinks, investments] = await Promise.all([loadSegmentLinks(), loadInvestments([...byId.keys()])]);

  const counts = { sent: 0, failed: 0, retry: 0, skipped: 0, cancelled: 0 };
  const ready: Ready[] = [];
  for (const m of msgs) {
    const r = byId.get(m.reservation_id);
    if (!r) { await update(m.id, { status: "cancelled", error: "Inscrição apagada" }); counts.cancelled++; continue; }
    if (!cfg.kinds.has(m.kind)) { await update(m.id, { status: "skipped", error: "Este tipo de SMS está desligado" }); counts.skipped++; continue; }
    if (RECOVERY_KINDS.has(m.kind) && (r.purchased || buyers.has(r.id))) { await update(m.id, { status: "cancelled", error: "Já comprou" }); counts.cancelled++; continue; }
    if (RECOVERY_KINDS.has(m.kind) && !attendedLive(r.attended_at, r.session_at)) { await update(m.id, { status: "skipped", error: "Não participou na live" }); counts.skipped++; continue; }
    if (r.messages_paused) { await update(m.id, { status: "skipped", error: "Mensagens em pausa para esta pessoa" }); counts.skipped++; continue; }
    if (now > sendDeadline(m.kind, m.scheduled_for, r.session_at)) { await update(m.id, { status: "skipped", error: "Expirou (passou a hora de enviar)" }); counts.skipped++; continue; }
    const to = smsPhone(r.phone);
    if (!to) { await update(m.id, { status: "failed", error: "Número de telefone inválido" }); counts.failed++; continue; }
    const ctx: MessageContext = await contextFor(r, segLinks, investments, groups);
    const text = smsText(m.kind, ctx);
    if (typeof text !== "string") { await update(m.id, { status: "skipped", error: text.error }); counts.skipped++; continue; }
    ready.push({ m, r, to, text });
  }
  const b = await sendBatch(ready, cfg.from, now);
  counts.sent += b.sent; counts.failed += b.failed; counts.retry += b.retry;
  console.log(`[sms] apanhadas=${msgs.length} ${JSON.stringify(counts)}`);
  return { ok: true, claimed: msgs.length, ...counts };
}

/** SMS de teste para um número escrito no painel (sem passar pela fila), com o texto do tipo escolhido. */
export async function sendSmsTest(phone: string, kind: WaKind, name: string) {
  const cfg = smsConfig();
  if (!cfg.token || !cfg.from) return { ok: false as const, error: "Faltam INTEGRAX_TOKEN / INTEGRAX_SMS_FROM na Vercel" };
  const to = smsPhone(phone);
  if (!to) return { ok: false as const, error: "Número inválido (usa o indicativo, ex.: +351…)" };
  const { workshopSessionFor } = await import("./session");
  const session = workshopSessionFor(new Date());
  const groupUrl = (await groupUrlFor(session.date)) ?? "https://chat.whatsapp.com/exemplo";
  const text = smsText(kind, { fullName: name, sessionAt: session.startsAt, groupUrl });
  if (typeof text !== "string") return { ok: false as const, error: text.error };
  const res = await integrax("/send-sms", { to: [to], from: cfg.from, message: text });
  return res.ok ? { ok: true as const, segments: smsSegments(text) } : { ok: false as const, error: `${res.status || "rede"}: ${res.message}` };
}

type ManualTarget = { id: string; full_name: string; phone: string; attended: boolean };

/** A pessoa respondeu: se as boas-vindas ainda estavam à espera, saem já. */
export async function releaseWelcomeSms(reservationId: string) {
  await db.from("sms_messages").update({ scheduled_for: new Date().toISOString() })
    .eq("reservation_id", reservationId).eq("kind", "welcome").eq("status", "pending").gt("scheduled_for", new Date().toISOString());
}

/** Inscritos da sessão de hoje (Lisboa) com telefone válido e sem pausa. */
export async function manualSmsTargets(): Promise<ManualTarget[]> {
  const { lisbonToday } = await import("./session");
  const out: ManualTarget[] = [];
  const seen = new Map<string, ManualTarget>();
  for (let off = 0; off < 20_000; off += 1000) {
    const { data, error } = await db.from("workshop_reservations").select("id, full_name, phone, messages_paused, session_at, attended_at")
      .eq("session_date", lisbonToday()).order("created_at").range(off, off + 999);
    if (error) throw new Error("Não foi possível ler as inscrições.");
    for (const r of (data ?? []) as Array<{ id: string; full_name: string; phone: string; messages_paused: boolean; session_at: string; attended_at: string | null }>) {
      const to = smsPhone(r.phone);
      if (!to || r.messages_paused) continue;
      const attended = attendedLive(r.attended_at, r.session_at);
      const same = seen.get(to);
      if (same) { same.attended ||= attended; continue; }
      const t: ManualTarget = { id: r.id, full_name: r.full_name, phone: to, attended };
      seen.set(to, t);
      out.push(t);
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Disparo manual para os inscritos de hoje (botão no painel). Com vagas ou link de pagamento, só para quem participou na live. */
export async function sendManualSms(template: string) {
  const cfg = smsConfig();
  if (!cfg.token || !cfg.from) return { ok: false as const, error: "Faltam INTEGRAX_TOKEN / INTEGRAX_SMS_FROM na Vercel" };
  const targets = (await manualSmsTargets()).filter((t) => t.attended || !isOfferText(template));
  const { lisbonToday } = await import("./session");
  const today = lisbonToday();
  const [segLinks, investments] = await Promise.all([loadSegmentLinks(), loadInvestments(targets.map((t) => t.id))]);
  const textFor = (t: ManualTarget) => {
    const own = resolveLinks(segLinks, segmentOf(investments.get(t.id)), today);
    return manualSmsText(template, t.full_name, own.roomUrl, own.checkoutUrl);
  };
  let sent = 0;
  const errors: string[] = [];
  for (let i = 0; i < targets.length; i += SMS_BATCH_MAX) {
    const chunk = targets.slice(i, i + SMS_BATCH_MAX);
    const res = await integrax("/send-sms/batch", { from: cfg.from, messages: chunk.map((t) => ({ to: t.phone, message: textFor(t) })) });
    if (res.ok) sent += chunk.length;
    else errors.push(`${res.status || "rede"}: ${res.message}`);
  }
  console.log(`[sms] disparo manual alvos=${targets.length} enviados=${sent} erros=${errors.length}`);
  return { ok: errors.length === 0, total: targets.length, sent, error: errors[0] ?? null };
}

/**
 * Põe na fila, para sair já, o SMS de boas-vindas de todos os inscritos de uma sessão que ainda não o receberam
 * (victor, 20/12 20:42: "manda para todos os da sessão de amanhã"). O cron envia no minuto seguinte.
 */
export async function queueWelcomeForSession(sessionDate: string) {
  const nowIso = new Date().toISOString();
  let queued = 0;
  let alreadySent = 0;
  for (let off = 0; off < 20_000; off += 1000) {
    const { data, error } = await db.from("workshop_reservations").select("id, phone").eq("session_date", sessionDate).order("created_at").range(off, off + 999);
    if (error) throw new Error(error.message);
    const list = (data ?? []) as Array<{ id: string; phone: string }>;
    if (list.length) {
      const { data: existing } = await db.from("sms_messages").select("reservation_id, status").eq("kind", "welcome").in("reservation_id", list.map((r) => r.id));
      const byRes = new Map(((existing ?? []) as Array<{ reservation_id: string; status: string }>).map((e) => [e.reservation_id, e.status]));
      const fresh = list.filter((r) => !byRes.has(r.id)).map((r) => ({ reservation_id: r.id, phone: r.phone, kind: "welcome", scheduled_for: nowIso, payload: { backfill: true } }));
      if (fresh.length) {
        const ins = await db.from("sms_messages").upsert(fresh, { onConflict: "reservation_id,kind", ignoreDuplicates: true });
        if (ins.error) throw new Error(ins.error.message);
      }
      const redo = list.filter((r) => ["cancelled", "skipped", "pending"].includes(byRes.get(r.id) ?? "")).map((r) => r.id);
      if (redo.length) {
        await db.from("sms_messages").update({ status: "pending", scheduled_for: nowIso, error: null, retry_count: 0, locked_until: null, updated_at: nowIso })
          .eq("kind", "welcome").in("reservation_id", redo).in("status", ["cancelled", "skipped", "pending"]);
      }
      queued += fresh.length + redo.length;
      alreadySent += list.filter((r) => ["sent", "sending"].includes(byRes.get(r.id) ?? "")).length;
    }
    if (list.length < 1000) break;
  }
  return { ok: true, queued, alreadySent };
}
