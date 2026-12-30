/**
 * Painel /webinar/disparos (pedido do victor, 20/12/2026): mensagens de WhatsApp do workshop,
 * quantas saíram e o estado de cada uma. Só quem tem acesso ao /webinar (o servidor confirma).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { WA_KINDS, WA_KIND_LABEL, WA_KIND_WHEN, freeformText, type WaKind, type WaStatus } from "./whatsapp-rules";
import { lisbonDateTimeToUtc, lisbonToday, workshopSessionFor } from "./session";

async function assertAccess(context: unknown) {
  const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
  await assertWebinarAccess(context as never);
}

const PERIODS = ["today", "7d", "30d", "all"] as const;
const STATUSES = ["pending", "sending", "sent", "failed", "cancelled", "skipped"] as const;

export type DispatchRow = {
  id: string; kind: WaKind; phone: string; status: WaStatus; scheduled_for: string; sent_at: string | null;
  mode: "freeform" | "template" | null; delivery_status: string | null; error: string | null; retry_count: number;
  reservation_id: string; full_name: string; email: string; session_date: string; messages_paused: boolean;
};

type Counts = Record<WaStatus, number> & { freeform: number; template: number; delivered: number; read: number };
const emptyCounts = (): Counts => ({ pending: 0, sending: 0, sent: 0, failed: 0, cancelled: 0, skipped: 0, freeform: 0, template: 0, delivered: 0, read: 0 });

export const whatsappDispatchOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    period: z.enum(PERIODS),
    status: z.enum(STATUSES).nullable(),
    kind: z.enum(WA_KINDS).nullable(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { whatsappConfig } = await import("./whatsapp.server");
    const db = supabaseAdmin as any;
    const cfg = whatsappConfig();
    const now = Date.now();
    const from = data.period === "today" ? lisbonDateTimeToUtc(lisbonToday(), "00:00")
      : data.period === "7d" ? new Date(now - 7 * 864e5).toISOString()
      : data.period === "30d" ? new Date(now - 30 * 864e5).toISOString()
      : "2026-01-01T00:00:00Z";

    // Estatísticas do período (lê em páginas: o Supabase devolve no máximo 1000 linhas por pedido).
    const stats = emptyCounts();
    const byKind = Object.fromEntries(WA_KINDS.map((k) => [k, emptyCounts()])) as Record<WaKind, Counts>;
    let tablesMissing = false;
    const bySender = new Map<string, number>();
    for (let off = 0; off < 50_000; off += 1000) {
      const { data: rows, error } = await db.from("whatsapp_messages")
        .select("kind, status, mode, delivery_status, payload").gte("scheduled_for", from).order("scheduled_for").range(off, off + 999);
      if (error) { tablesMissing = /does not exist|schema cache/i.test(error.message ?? ""); break; }
      for (const r of (rows ?? []) as Array<{ kind: WaKind; status: WaStatus; mode: string | null; delivery_status: string | null; payload: { sender?: string } | null }>) {
        if (r.status === "sent" && r.payload?.sender) bySender.set(r.payload.sender, (bySender.get(r.payload.sender) ?? 0) + 1);
        for (const c of [stats, byKind[r.kind]]) {
          if (!c) continue;
          c[r.status]++;
          if (r.status === "sent") {
            if (r.mode === "freeform") c.freeform++; else if (r.mode === "template") c.template++;
            if (r.delivery_status === "delivered" || r.delivery_status === "read") c.delivered++;
            if (r.delivery_status === "read") c.read++;
          }
        }
      }
      if (!rows || rows.length < 1000) break;
    }
    const allTime = tablesMissing ? { count: 0 } : await db.from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("status", "sent");

    let list: DispatchRow[] = [];
    if (!tablesMissing) {
      let q = db.from("whatsapp_messages")
        .select("id, kind, phone, status, scheduled_for, sent_at, mode, delivery_status, error, retry_count, reservation_id, workshop_reservations(full_name, email, session_date, messages_paused)")
        .gte("scheduled_for", from).order("scheduled_for", { ascending: false }).limit(500);
      if (data.status) q = q.eq("status", data.status);
      if (data.kind) q = q.eq("kind", data.kind);
      const { data: rows } = await q;
      list = ((rows ?? []) as Array<Record<string, any>>).map((r) => {
        const res = (Array.isArray(r.workshop_reservations) ? r.workshop_reservations[0] : r.workshop_reservations) ?? {};
        return { ...r, full_name: res.full_name ?? "—", email: res.email ?? "", session_date: res.session_date ?? "", messages_paused: Boolean(res.messages_paused), workshop_reservations: undefined } as unknown as DispatchRow;
      });
    }

    // Exemplo do texto livre de cada tipo, com um nome e a próxima sessão.
    const sample = workshopSessionFor(new Date());
    const messages = WA_KINDS.map((k) => ({
      kind: k, label: WA_KIND_LABEL[k], when: WA_KIND_WHEN[k], template: cfg.templates[k],
      freeform: freeformText(k, { fullName: "Ana", sessionAt: sample.startsAt, groupUrl: "https://chat.whatsapp.com/…" }),
    }));

    return {
      tablesMissing,
      config: {
        enabled: cfg.enabled, hasToken: Boolean(cfg.token), hasPhoneId: cfg.senders.length > 0,
        hasVerifyToken: Boolean(cfg.verifyToken), hasAppSecret: Boolean(cfg.appSecret), lang: cfg.lang,
        hasRecoveryImage: Boolean(cfg.recoveryD1ImageUrl), webhookUrl: "https://mmclub.pt/api/public/whatsapp/webhook",
      },
      allTimeSent: Number(allTime.count ?? 0),
      stats, byKind, list, messages,
      senders: cfg.senders.map((s) => ({ label: s.label, sent: bySender.get(s.id) ?? 0 })),
    };
  });

/** Pausar / retomar todas as mensagens de uma pessoa. */
export const whatsappSetPaused = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ reservationId: z.string().uuid(), paused: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("workshop_reservations").update({ messages_paused: data.paused }).eq("id", data.reservationId);
    if (error) throw new Error("Não foi possível guardar.");
    return { ok: true };
  });

/** Cancelar uma mensagem que ainda não saiu, ou voltar a tentar uma que falhou. */
export const whatsappMessageAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), action: z.enum(["cancel", "retry"]) }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const nowIso = new Date().toISOString();
    const q = data.action === "cancel"
      ? db.from("whatsapp_messages").update({ status: "cancelled", error: "Cancelada no painel", updated_at: nowIso }).eq("id", data.id).eq("status", "pending")
      : db.from("whatsapp_messages").update({ status: "pending", scheduled_for: nowIso, retry_count: 0, error: null, payload: {}, updated_at: nowIso }).eq("id", data.id).in("status", ["failed", "skipped"]);
    const { data: rows, error } = await q.select("id");
    if (error) throw new Error("Não foi possível guardar.");
    if (!rows?.length) throw new Error(data.action === "cancel" ? "Esta mensagem já não está na fila." : "Só dá para tentar de novo mensagens falhadas ou ignoradas.");
    return { ok: true };
  });

/** Teste: envia o template de um tipo para um número (para ver se o template está aprovado e certo). */
export const whatsappSendTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    phone: z.string().trim().regex(/^\+?[0-9 ]{8,20}$/, "Número inválido (usa o indicativo, ex.: +351…)"),
    kind: z.enum(WA_KINDS),
    name: z.string().trim().min(1).max(60),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccess(context);
    const { sendWhatsappTest } = await import("./whatsapp.server");
    return sendWhatsappTest(data.phone.replace(/\s/g, ""), data.kind, data.name);
  });
