import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { WORKSHOP_GOALS, isSessionTag, normalizePhone, parseWhatsappGroupUrl, sessionDayMonth, workshopSessionFor } from "./session";
import { TEST_PRICES, type TestPrice } from "./price-test";
import { ALL_SESSIONS, INVESTMENT_IDS, REPLAY_MAX, checkoutCode, parseCheckoutUrl, parsePriceRoom, parseRoomUrl, resolveLinks, segmentOf, type SegmentLinkRow } from "./segments";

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
    // Disparos de WhatsApp (welcome, live, recuperação...). Nunca bloqueia a inscrição.
    try {
      const { scheduleWorkshopWhatsapp } = await import("./whatsapp.server");
      await scheduleWorkshopWhatsapp(row.id as string);
    } catch (err) {
      console.error("[whatsapp] agendar falhou", (err as Error).message?.slice(0, 160));
    }
    // Disparos de SMS (IntegraX), a mesma agenda. Nunca bloqueia a inscrição.
    try {
      const { scheduleWorkshopSms } = await import("./sms.server");
      await scheduleWorkshopSms(row.id as string);
    } catch (err) {
      console.error("[sms] agendar falhou", (err as Error).message?.slice(0, 160));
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

/** Guarda quanto a pessoa quer investir (pergunta logo a seguir à inscrição). Exige id + email da reserva. */
export const saveWorkshopInvestment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), email: z.string().trim().toLowerCase().email(), investment: z.enum(INVESTMENT_IDS) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("workshop_reservations")
      .update({ investment: data.investment, investment_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("email", data.email)
      .select("id");
    if (error) console.error("[workshop] investimento não gravado", error.message?.slice(0, 160));
    if (error || !rows?.length) return { ok: false };
    try {
      const { releaseWelcomeSms } = await import("./sms.server");
      await releaseWelcomeSms(data.id);
    } catch (err) {
      console.error("[sms] libertar boas-vindas falhou", (err as Error).message?.slice(0, 160));
    }
    return { ok: true };
  });

export type WorkshopConfirmInfo = { vipUrl: string | null; whatsappNumber: string | null };

/** Grupo VIP ativo para a sessão (tag DD/MM, pela função get_session_group_link) e o WhatsApp privado de reserva. */
export const getWorkshopConfirmInfo = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), investment: z.enum(INVESTMENT_IDS).nullable().optional() }).parse(input))
  .handler(async ({ data }): Promise<WorkshopConfirmInfo> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { loadSegmentLinks } = await import("./segments.server");
    const segment = segmentOf(data.investment);
    const [segLinks, link, settings] = await Promise.all([
      segment ? loadSegmentLinks() : [],
      db.rpc("get_session_group_link", { _session_tag: sessionDayMonth(data.sessionDate) }),
      db.from("workshop_settings").select("whatsapp_number").eq("id", 1).maybeSingle(),
    ]);
    const own = resolveLinks(segLinks, segment, data.sessionDate).groupUrl;
    const url = own ?? (typeof link.data === "string" ? parseWhatsappGroupUrl(link.data) : null);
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
  const { assertWebinarAccess } = await import("@/lib/commercial/super-admin");
  await assertWebinarAccess(context);
}

export const adminWorkshopOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const baseCols = "id, full_name, email, phone, session_date, session_time, goal, utm_source, utm_campaign, created_at";
    const listRows = (cols: string) => {
      let q = db.from("workshop_reservations").select(cols).order("created_at", { ascending: false }).limit(500);
      if (data.sessionDate) q = q.eq("session_date", data.sessionDate);
      return q;
    };
    // attended_at vem da migração 0050 e investment da 0059; sem elas a lista continua a funcionar, só sem essa parte.
    const withOptional = async () => {
      const r = await listRows(`${baseCols}, attended_at, investment`);
      if (!r.error || !/attended_at|investment/i.test(r.error.message ?? "")) return r;
      const r2 = await listRows(`${baseCols}, attended_at`);
      return r2.error && /attended_at/i.test(r2.error.message ?? "") ? listRows(baseCols) : r2;
    };
    const { selectSegmentLinks } = await import("./segments.server");
    const { priceRoomRows, readPriceRooms } = await import("./price-rooms.server");
    const [segLinks, priceRooms, rows, groups, settings] = await Promise.all([
      selectSegmentLinks(),
      readPriceRooms(),
      withOptional(),
      db.from("workshop_group_links").select("id, session_tag, invite_url, notes, active, updated_at").limit(400),
      db.from("workshop_settings").select("whatsapp_number, seats_per_session").eq("id", 1).maybeSingle(),
    ]);
    // "Pagou" = pagamento pago no MMpay (inclui links do Stripe) depois da inscrição, pelo email ou telefone.
    const resRows = (rows.data ?? []) as Array<{ id: string; email: string; phone: string; created_at: string }>;
    const paidBy = new Map<string, { at: string; cents: number }>();
    if (resRows.length) {
      const since = resRows.reduce((m, r) => (r.created_at < m ? r.created_at : m), resRows[0]!.created_at);
      const { data: pays } = await db.from("mmpay_payments")
        .select("email, phone, amount_cents, paid_at, created_at, status")
        .or("status.eq.paid,paid_at.not.is.null").gte("created_at", since).limit(5000);
      const { samePhone } = await import("./attendance");
      const list = (pays ?? []) as Array<{ email: string | null; phone: string | null; amount_cents: number | null; paid_at: string | null; created_at: string }>;
      for (const r of resRows) {
        const em = r.email.trim().toLowerCase();
        const hit = list.find((p) => (p.paid_at ?? p.created_at) >= r.created_at &&
          ((p.email && p.email.trim().toLowerCase() === em) || samePhone(p.phone, r.phone)));
        if (hit) paidBy.set(r.id, { at: hit.paid_at ?? hit.created_at, cents: Number(hit.amount_cents ?? 0) });
      }
    }
    const missing = [rows.error, groups.error, settings.error].some((e) => e && /does not exist|schema cache/i.test(e.message ?? ""));
    return {
      tablesMissing: missing,
      segmentsMissing: Boolean(segLinks.error),
      replayMissing: segLinks.missing.includes("replay_url"),
      checkoutMissing: segLinks.missing.includes("checkout_url"),
      segmentLinks: [...((segLinks.data ?? []) as SegmentLinkRow[]), ...priceRoomRows(priceRooms.rooms)],
      priceRooms: priceRooms.rooms,
      priceRoomsFailed: priceRooms.failed,
      reservations: ((rows.data ?? []) as Array<{ id: string }>).map((r) => ({ ...r, paid_at: paidBy.get(r.id)?.at ?? null, paid_cents: paidBy.get(r.id)?.cents ?? null })) as Array<{
        id: string; full_name: string; email: string; phone: string; session_date: string; session_time: string;
        goal: string | null; utm_source: string | null; utm_campaign: string | null; created_at: string;
        attended_at?: string | null; investment?: string | null; paid_at: string | null; paid_cents: number | null;
      }>,
      groups: (groups.data ?? []) as Array<{ id: string; session_tag: string; invite_url: string; notes: string | null; active: boolean; updated_at: string }>,
      settings: { whatsappNumber: settings.data?.whatsapp_number ?? "", seatsPerSession: Number(settings.data?.seats_per_session ?? 100) },
    };
  });

const tagSchema = z.string().refine(isSessionTag, "Data inválida (DD/MM).");

/** Guarda o link de uma sessão: atualiza se a tag DD/MM já existir, senão cria. */
export const adminSaveGroupLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ sessionTag: tagSchema, inviteUrl: z.string().max(300), notes: z.string().trim().max(300).optional().nullable(), active: z.boolean().default(true) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const url = parseWhatsappGroupUrl(data.inviteUrl);
    if (!url || !data.inviteUrl.trim().startsWith("https://chat.whatsapp.com/")) throw new Error("O link tem de começar por https://chat.whatsapp.com/");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("workshop_group_links").upsert(
      { session_tag: data.sessionTag, invite_url: url, notes: data.notes || null, active: data.active, updated_at: new Date().toISOString() },
      { onConflict: "session_tag" },
    );
    if (error) throw new Error("Não foi possível guardar o link.");
    return { ok: true };
  });

/** Sala de cada preço do teste. Vazio = sem sala própria. Muda logo os emails e SMS que ainda não saíram. */
export const adminSavePriceRooms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const url = z.string().max(300);
    return z.object({ 149: url, 197: url, 297: url, 497: url }).parse(input);
  })
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const rooms = { 149: null, 197: null, 297: null, 497: null } as Record<TestPrice, string | null>;
    for (const p of TEST_PRICES) {
      if (!data[p].trim()) continue;
      rooms[p] = parsePriceRoom(data[p]);
      if (!rooms[p]) throw new Error(`O link da sala de ${p} € tem de ser assim: https://www.globalstream.live/w/nome-da-sala`);
    }
    const { writePriceRooms } = await import("./price-rooms.server");
    try {
      await writePriceRooms(rooms);
    } catch (err) {
      console.error("[workshop] salas por preço não gravadas", (err as Error)?.message?.slice(0, 160));
      throw new Error("Não foi possível guardar as salas. Tenta novamente.");
    }
    return { ok: true };
  });

/** Links de um grupo de investimento, para uma sessão (DD/MM) ou para todas ("*"). Tudo vazio = apaga. */
export const adminSaveSegmentLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ segment: z.enum(["a", "b", "c"]), sessionTag: z.union([z.literal(ALL_SESSIONS), tagSchema]), roomUrl: z.string().max(300), replayUrl: z.string().max(300).default(""), checkoutUrl: z.string().max(300).default(""), groupUrl: z.string().max(300) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const room = data.roomUrl.trim() ? parseRoomUrl(data.roomUrl) : null;
    if (data.roomUrl.trim() && !room) throw new Error("O link da live tem de começar por https:// e ter no máximo 100 caracteres.");
    const replay = data.replayUrl.trim() ? parseRoomUrl(data.replayUrl, REPLAY_MAX) : null;
    if (data.replayUrl.trim() && !replay) throw new Error(`O link do replay tem de começar por https:// e ter no máximo ${REPLAY_MAX} caracteres.`);
    const group = data.groupUrl.trim() ? parseWhatsappGroupUrl(data.groupUrl) : null;
    if (data.groupUrl.trim() && !group) throw new Error("O link do grupo tem de começar por https://chat.whatsapp.com/");
    const checkout = data.checkoutUrl.trim() ? parseCheckoutUrl(data.checkoutUrl) : null;
    if (data.checkoutUrl.trim() && !checkout) throw new Error("O link de pagamento tem de ser do MMpay: https://mmclub.pt/pagar/…");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (checkout) {
      const { data: link, error: linkError } = await (supabaseAdmin as any).from("mmpay_links").select("active, deleted_at").eq("code", checkoutCode(checkout)).maybeSingle();
      if (linkError) throw new Error("Não foi possível confirmar o link de pagamento. Tenta novamente.");
      if (!link || link.deleted_at || !link.active) throw new Error("Esse link de pagamento não existe ou está desligado no MMpay.");
    }
    const table = () => (supabaseAdmin as any).from("workshop_segment_links");
    const row: Record<string, unknown> = {
      segment: data.segment, session_tag: data.sessionTag, room_url: room, replay_url: replay, checkout_url: checkout, group_url: group, updated_at: new Date().toISOString(),
    };
    const write = () => !room && !group && !replay && !checkout
      ? table().delete().eq("segment", data.segment).eq("session_tag", data.sessionTag)
      : table().upsert(row, { onConflict: "segment,session_tag" });
    let { error } = await write();
    // Sem as migrações 0060/0061, guarda-se o resto; só falha se o campo em falta estiver preenchido.
    for (const col of ["replay_url", "checkout_url", "replay_url"] as const) {
      if (!error || !(col in row) || !(error.message ?? "").includes(col)) continue;
      if (row[col]) throw new Error(`Para guardar o ${col === "replay_url" ? "replay" : "link de pagamento"} falta correr o SQL no Supabase.`);
      delete row[col];
      ({ error } = await write());
    }
    if (error) throw new Error("Não foi possível guardar os links.");
    return { ok: true };
  });

export const adminSetGroupLinkActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), active: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("workshop_group_links").update({ active: data.active, updated_at: new Date().toISOString() }).eq("id", data.id);
    if (error) throw new Error("Não foi possível alterar o link.");
    return { ok: true };
  });

export const adminDeleteGroupLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("workshop_group_links").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível apagar o link.");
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
