/**
 * Painel /webinar/disparos/sms (pedido do victor, 20/12/2026): SMS do workshop pela IntegraX,
 * quantos saíram, saldo e estado de cada um. Só quem gere o /webinar (o servidor confirma).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { WA_KINDS, WA_KIND_LABEL, WA_KIND_WHEN, type WaKind, type WaStatus } from "./whatsapp-rules";
import { smsSegments, smsText } from "./sms-rules";
import { lisbonDateTimeToUtc, lisbonToday, workshopSessionFor } from "./session";

async function assertAccess(context: unknown) {
  const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
  await assertWebinarAccess(context as never);
}

const PERIODS = ["today", "7d", "30d", "all"] as const;
const STATUSES = ["pending", "sending", "sent", "failed", "cancelled", "skipped"] as const;

export type SmsRow = {
  id: string; kind: WaKind; phone: string; status: WaStatus; scheduled_for: string; sent_at: string | null;
  segments: number | null; message: string | null; error: string | null; retry_count: number;
  reservation_id: string; full_name: string; email: string; session_date: string; messages_paused: boolean;
};

type Counts = Record<WaStatus, number> & { segments: number };
const emptyCounts = (): Counts => ({ pending: 0, sending: 0, sent: 0, failed: 0, cancelled: 0, skipped: 0, segments: 0 });

export const smsDispatchOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    period: z.enum(PERIODS),
    status: z.enum(STATUSES).nullable(),
    kind: z.enum(WA_KINDS).nullable(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { smsConfig, smsCredits } = await import("./sms.server");
    const db = supabaseAdmin as any;
    const cfg = smsConfig();
    const now = Date.now();
    const from = data.period === "today" ? lisbonDateTimeToUtc(lisbonToday(), "00:00")
      : data.period === "7d" ? new Date(now - 7 * 864e5).toISOString()
      : data.period === "30d" ? new Date(now - 30 * 864e5).toISOString()
      : "2026-01-01T00:00:00Z";

    const stats = emptyCounts();
    const byKind = Object.fromEntries(WA_KINDS.map((k) => [k, emptyCounts()])) as Record<WaKind, Counts>;
    let tablesMissing = false;
    for (let off = 0; off < 50_000; off += 1000) {
      const { data: rows, error } = await db.from("sms_messages")
        .select("kind, status, segments").gte("scheduled_for", from).order("scheduled_for").range(off, off + 999);
      if (error) { tablesMissing = /does not exist|schema cache/i.test(error.message ?? ""); break; }
      for (const r of (rows ?? []) as Array<{ kind: WaKind; status: WaStatus; segments: number | null }>) {
        for (const c of [stats, byKind[r.kind]]) {
          if (!c) continue;
          c[r.status]++;
          if (r.status === "sent") c.segments += r.segments ?? 1;
        }
      }
      if (!rows || rows.length < 1000) break;
    }
    const allTime = tablesMissing ? { count: 0 } : await db.from("sms_messages").select("id", { count: "exact", head: true }).eq("status", "sent");

    let list: SmsRow[] = [];
    if (!tablesMissing) {
      let q = db.from("sms_messages")
        .select("id, kind, phone, status, scheduled_for, sent_at, segments, message, error, retry_count, reservation_id, workshop_reservations(full_name, email, session_date, messages_paused)")
        .gte("scheduled_for", from).order("scheduled_for", { ascending: false }).limit(500);
      if (data.status) q = q.eq("status", data.status);
      if (data.kind) q = q.eq("kind", data.kind);
      const { data: rows } = await q;
      list = ((rows ?? []) as Array<Record<string, any>>).map((r) => {
        const res = (Array.isArray(r.workshop_reservations) ? r.workshop_reservations[0] : r.workshop_reservations) ?? {};
        return { ...r, full_name: res.full_name ?? "—", email: res.email ?? "", session_date: res.session_date ?? "", messages_paused: Boolean(res.messages_paused), workshop_reservations: undefined } as unknown as SmsRow;
      });
    }

    const sample = workshopSessionFor(new Date());
    const messages = WA_KINDS.map((k) => {
      const t = smsText(k, { fullName: "Ana", sessionAt: sample.startsAt, groupUrl: "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv" });
      const text = typeof t === "string" ? t : t.error;
      return { kind: k, label: WA_KIND_LABEL[k], when: WA_KIND_WHEN[k], text, segments: typeof t === "string" ? smsSegments(t) : 0 };
    });

    const credits = cfg.token ? await smsCredits() : null;
    return {
      tablesMissing,
      config: { enabled: cfg.enabled, hasToken: Boolean(cfg.token), hasFrom: Boolean(cfg.from) },
      credits: credits ? { ok: credits.ok, value: credits.credits, error: credits.error ?? null, raw: credits.raw ? JSON.stringify(credits.raw).slice(0, 200) : null } : null,
      allTimeSent: Number(allTime.count ?? 0),
      stats, byKind, list, messages,
    };
  });

/** Cancelar um SMS que ainda não saiu, ou voltar a tentar um que falhou. */
export const smsMessageAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), action: z.enum(["cancel", "retry"]) }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const nowIso = new Date().toISOString();
    const q = data.action === "cancel"
      ? db.from("sms_messages").update({ status: "cancelled", error: "Cancelada no painel", updated_at: nowIso }).eq("id", data.id).eq("status", "pending")
      : db.from("sms_messages").update({ status: "pending", scheduled_for: nowIso, retry_count: 0, error: null, updated_at: nowIso }).eq("id", data.id).in("status", ["failed", "skipped"]);
    const { data: rows, error } = await q.select("id");
    if (error) throw new Error("Não foi possível guardar.");
    if (!rows?.length) throw new Error(data.action === "cancel" ? "Este SMS já não está na fila." : "Só dá para tentar de novo SMS falhados ou ignorados.");
    return { ok: true };
  });

/**
 * Agenda os SMS dos inscritos das sessões de hoje em diante (quem se inscreveu antes de haver SMS).
 * Só agenda: nada sai sem SMS_DISPATCH_ENABLED=1, e o que já passou da hora fica "ignorado".
 */
export const smsScheduleUpcoming = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { scheduleWorkshopSms } = await import("./sms.server");
    const db = supabaseAdmin as any;
    const groups = new Map<string, string | null>();
    let reservations = 0;
    for (let off = 0; off < 20_000; off += 1000) {
      const { data: rows, error } = await db.from("workshop_reservations").select("id").gte("session_date", lisbonToday()).order("created_at").range(off, off + 999);
      if (error) throw new Error("Não foi possível ler as inscrições.");
      for (const r of (rows ?? []) as { id: string }[]) { await scheduleWorkshopSms(r.id, groups, true); reservations++; }
      if (!rows || rows.length < 1000) break;
    }
    return { ok: true, reservations };
  });

/** SMS de teste para um número escrito no painel. */
export const smsSendTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    phone: z.string().trim().regex(/^\+?[0-9 ]{8,20}$/, "Número inválido (usa o indicativo, ex.: +351…)"),
    kind: z.enum(WA_KINDS),
    name: z.string().trim().min(1).max(60),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { sendSmsTest } = await import("./sms.server");
    return sendSmsTest(data.phone.replace(/\s/g, ""), data.kind, data.name);
  });

/** Cancela todos os SMS agendados (ainda não enviados). */
export const smsCancelAllPending = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any).from("sms_messages")
      .update({ status: "cancelled", error: "Cancelado no painel (todos os agendados)", locked_until: null, updated_at: new Date().toISOString() })
      .eq("status", "pending").select("id");
    if (error) throw new Error("Não foi possível cancelar.");
    return { ok: true, cancelled: (data ?? []).length };
  });

/** Quantos inscritos de hoje recebem o disparo manual, e quantos deles participaram na live. */
export const smsManualCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAccess(context);
    const { manualSmsTargets } = await import("./sms.server");
    const t = await manualSmsTargets();
    return { count: t.length, attended: t.filter((x) => x.attended).length };
  });

/** Disparo manual agora para os inscritos de hoje (texto com {nome}). */
export const smsManualSend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ text: z.string().trim().min(5).max(400) }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { sendManualSms } = await import("./sms.server");
    return sendManualSms(data.text);
  });
