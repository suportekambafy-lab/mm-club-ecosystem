import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { WORKSHOP_GOALS, normalizePhone, parseWhatsappGroupUrl, workshopSessionFor } from "./session";

/**
 * Workshop Marca Milionária (/workshop e /workshop/confirmado), pedido do victor a 12/12/2026.
 * As tabelas só aceitam escritas do servidor (service role); nada aqui envia mensagens a ninguém.
 */

const opt = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

const reserveSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(320),
  phone: z.string().trim().min(6).max(30),
  phoneCountry: z.string().trim().regex(/^[A-Za-z]{2}$/).optional().nullable(),
  consent: z.literal(true),
  utm_source: opt(200),
  utm_medium: opt(200),
  utm_campaign: opt(200),
  utm_content: opt(200),
  utm_term: opt(200),
  ref: opt(120),
  fbclid: opt(500),
  ttclid: opt(500),
  fbc: opt(500),
  fbp: opt(200),
  referrer: opt(1000),
  landingUrl: opt(1000),
  /** Honeypot: escondido das pessoas; os robôs preenchem. */
  website: z.string().max(500).optional().default(""),
});

const PER_IP_PER_HOUR = 8;

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type ReserveResult =
  | { ok: true; id: string | null; sessionDate: string; sessionTime: string; sessionStartsAt: string; saved: boolean }
  | { ok: false; error: "limit" };

/** Grava a reserva. A sessão é sempre recalculada aqui, no momento do envio (regra das 18:30). */
export const reserveWorkshopSeat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => reserveSchema.parse(input))
  .handler(async ({ data }): Promise<ReserveResult> => {
    const session = workshopSessionFor(new Date());
    const base = { sessionDate: session.date, sessionTime: session.time, sessionStartsAt: session.startsAt };
    if (data.website) return { ok: true, id: null, saved: false, ...base };

    const phone = normalizePhone(data.phone);
    if (!/^\+\d{6,16}$/.test(phone)) throw new Error("Telefone inválido.");

    let ip = "unknown";
    let userAgent: string | null = null;
    try {
      const { getRequest, getRequestIP } = await import("@tanstack/react-start/server");
      ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
      userAgent = getRequest()?.headers.get("user-agent")?.slice(0, 500) ?? null;
    } catch {
      /* sem contexto de pedido */
    }
    const ipHash = (await sha256(`mm-workshop:${ip}`)).slice(0, 32);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await db
      .from("workshop_reservations")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since);
    if (!recent.error && (recent.count ?? 0) >= PER_IP_PER_HOUR) return { ok: false, error: "limit" };

    // A mesma pessoa a carregar duas vezes para a mesma sessão: devolve a reserva que já existe.
    const existing = await db
      .from("workshop_reservations")
      .select("id")
      .eq("session_date", session.date)
      .eq("email", data.email)
      .eq("phone", phone)
      .limit(1)
      .maybeSingle();
    if (existing.data?.id) return { ok: true, id: existing.data.id as string, saved: true, ...base };

    const { data: row, error } = await db
      .from("workshop_reservations")
      .insert({
        full_name: data.name,
        email: data.email,
        phone,
        phone_country: data.phoneCountry ? data.phoneCountry.toUpperCase() : null,
        session_date: session.date,
        session_time: session.time,
        session_at: session.startsAt,
        consent_whatsapp: true,
        utm_source: data.utm_source,
        utm_medium: data.utm_medium,
        utm_campaign: data.utm_campaign,
        utm_content: data.utm_content,
        utm_term: data.utm_term,
        ref: data.ref,
        fbclid: data.fbclid,
        ttclid: data.ttclid,
        fbc: data.fbc,
        fbp: data.fbp,
        referrer: data.referrer,
        landing_url: data.landingUrl,
        ip_hash: ipHash,
        user_agent: userAgent,
      })
      .select("id")
      .single();
    if (error) {
      // Nunca bloquear a pessoa: segue para a confirmação e fica o registo nos logs.
      console.error("[workshop] reserva não gravada", error.code ?? "", error.message?.slice(0, 160));
      return { ok: true, id: null, saved: false, ...base };
    }
    return { ok: true, id: row.id as string, saved: true, ...base };
  });

const goalIds = WORKSHOP_GOALS.map((g) => g.id) as [string, ...string[]];

/** Guarda o objetivo escolhido na página de confirmação. Exige id + email da reserva. */
export const saveWorkshopGoal = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), email: z.string().trim().toLowerCase().email(), goal: z.enum(goalIds) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("workshop_reservations")
      .update({ goal: data.goal })
      .eq("id", data.id)
      .eq("email", data.email);
    if (error) console.error("[workshop] objetivo não gravado", error.message?.slice(0, 160));
    return { ok: !error };
  });

export type WorkshopConfirmInfo = { vipUrl: string | null; whatsappNumber: string | null };

/** Grupo VIP ativo para a data da sessão (DD/MM) e o WhatsApp privado de reserva. */
export const getWorkshopConfirmInfo = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(input))
  .handler(async ({ data }): Promise<WorkshopConfirmInfo> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [group, settings] = await Promise.all([
      db.from("workshop_vip_groups").select("invite_url, active").eq("session_date", data.sessionDate).maybeSingle(),
      db.from("workshop_settings").select("whatsapp_number").eq("id", 1).maybeSingle(),
    ]);
    const url = group.data?.active ? parseWhatsappGroupUrl(String(group.data.invite_url ?? "")) : null;
    return { vipUrl: url, whatsappNumber: settings.data?.whatsapp_number ?? null };
  });

/** Vagas preenchidas na sessão em que alguém entraria agora (contagem real). */
export const getWorkshopSeats = createServerFn({ method: "GET" }).handler(async () => {
  const session = workshopSessionFor(new Date());
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [count, settings] = await Promise.all([
      db.from("workshop_reservations").select("id", { count: "exact", head: true }).eq("session_date", session.date),
      db.from("workshop_settings").select("seats_per_session").eq("id", 1).maybeSingle(),
    ]);
    const total = Number(settings.data?.seats_per_session ?? 100);
    const taken = Math.min(count.count ?? 0, total);
    return { sessionDate: session.date, taken, total };
  } catch {
    return { sessionDate: session.date, taken: 0, total: 100 };
  }
});

/* ───────────────────────── Área de gestão (/webinar/workshop) ───────────────────────── */

async function assertAdmin(context: { supabase: any; userId: string; claims?: unknown }) {
  const { assertCommercialSuperAdmin } = await import("@/lib/commercial/super-admin");
  await assertCommercialSuperAdmin(context);
}

export const adminWorkshopOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    let q = db
      .from("workshop_reservations")
      .select("id, full_name, email, phone, session_date, session_time, goal, utm_source, utm_campaign, created_at")
      .order("created_at", { ascending: false })
      .limit(500);
    if (data.sessionDate) q = q.eq("session_date", data.sessionDate);
    const [rows, groups, settings] = await Promise.all([
      q,
      db.from("workshop_vip_groups").select("session_date, invite_url, active").order("session_date", { ascending: false }).limit(60),
      db.from("workshop_settings").select("whatsapp_number, seats_per_session").eq("id", 1).maybeSingle(),
    ]);
    const missing = [rows.error, groups.error, settings.error].some((e) => e && /does not exist|schema cache/i.test(e.message ?? ""));
    return {
      tablesMissing: missing,
      reservations: (rows.data ?? []) as Array<{
        id: string; full_name: string; email: string; phone: string; session_date: string; session_time: string;
        goal: string | null; utm_source: string | null; utm_campaign: string | null; created_at: string;
      }>,
      groups: (groups.data ?? []) as Array<{ session_date: string; invite_url: string; active: boolean }>,
      settings: { whatsappNumber: settings.data?.whatsapp_number ?? "", seatsPerSession: Number(settings.data?.seats_per_session ?? 100) },
    };
  });

export const adminSaveVipGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), inviteUrl: z.string().max(300), active: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const url = parseWhatsappGroupUrl(data.inviteUrl);
    if (!url) throw new Error("O link tem de ser de um grupo do WhatsApp (chat.whatsapp.com/…).");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("workshop_vip_groups").upsert(
      { session_date: data.sessionDate, invite_url: url, active: data.active, created_by: (context as any).userId, updated_at: new Date().toISOString() },
      { onConflict: "session_date" },
    );
    if (error) throw new Error("Não foi possível guardar o grupo.");
    return { ok: true };
  });

export const adminDeleteVipGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("workshop_vip_groups").delete().eq("session_date", data.sessionDate);
    if (error) throw new Error("Não foi possível apagar o grupo.");
    return { ok: true };
  });

export const adminSaveWorkshopSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ whatsappNumber: z.string().max(30), seatsPerSession: z.number().int().min(1).max(100000) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const digits = data.whatsappNumber.replace(/\D/g, "");
    if (digits && (digits.length < 8 || digits.length > 15)) throw new Error("Número de WhatsApp inválido (com indicativo, só algarismos).");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("workshop_settings")
      .upsert({ id: 1, whatsapp_number: digits || null, seats_per_session: data.seatsPerSession, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw new Error("Não foi possível guardar.");
    return { ok: true };
  });
