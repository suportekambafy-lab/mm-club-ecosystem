import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { commercialRole, manualAccessSchema } from "./rules";
import { assertAccessGranter, assertCommercialSuperAdmin, hasFullAccessClaims, hasWebinarClaims, isActiveSupportAgent, isPartnerClaims, isSuperAdminClaims } from "./super-admin";

export const commercialSession = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [{ data, error }, isSupport] = await Promise.all([
    context.supabase.rpc("has_commercial_access", { _user_id: context.userId }),
    isActiveSupportAgent(context.userId).catch(() => false),
  ]);
  const commercial = !error && data === true;
  // O suporte entra para Início, Vendas, Alunos, Utilizadores e Recorrentes.
  const claims = (context as { claims?: unknown }).claims;
  // O cargo Webinar entra no CRM do Webinar mesmo sem cargo no Comercial (os dois acessos são separados).
  const webinar = hasWebinarClaims(claims);
  if (!commercial && !isSupport && !webinar) throw new Error("Sem permissão para a área comercial.");
  // "isAdmin" no Comercial = acesso total (fundador, gestor comercial ou sócio). Outros admins veem como a equipa.
  const isAdmin = commercial && hasFullAccessClaims(claims);
  const isFounder = commercial && isSuperAdminClaims(claims);
  const isManager = isAdmin && !isFounder;
  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    context.supabase.from("profiles").select("display_name").eq("id", context.userId).maybeSingle(),
    context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
  ]);
  const roles = ((roleRows ?? []) as { role: string }[]).map(r => String(r.role));
  const partner = (claims as { app_metadata?: { commercial_partner?: unknown } } | null)?.app_metadata?.commercial_partner === true;
  const { accessTitle } = await import("./access-rules");
  return {
    title: accessTitle({ founder: isFounder, partner: isManager && partner, manager: isManager, closer: commercial && roles.includes("closer"), sdr: commercial && roles.includes("sdr"), support: isSupport }),
    isAdmin: Boolean(isAdmin), isFounder, isManager, isSupport,
    // Sócios (fundador incluído): os únicos que abrem o Financeiro.
    isPartner: isAdmin && isPartnerClaims(claims),
    // CRM do Webinar: quem tem o cargo Webinar, ou acesso total ao Comercial (como sempre foi).
    isWebinar: webinar || Boolean(isAdmin),
    isCloser: commercial && roles.includes("closer"), isSdr: commercial && roles.includes("sdr"), isTeam: commercial,
    userId: context.userId, displayName: (profile?.display_name as string | null | undefined) ?? null,
  };
});

/**
 * Lista de utilizadores (Comercial e Webinar). victor 12/12/2026: mostra o total e "X resultados de Y".
 * Lê tudo em páginas (o PostgREST corta em 1000 linhas e o Auth em 1000 por página), por isso a pesquisa
 * corre sobre todos; a resposta leva só os 100 primeiros resultados.
 */
export const commercialMembers = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ search: z.string().max(120).default("") }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAccessGranter(context);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const PAGE = 1000;
    async function all<T>(fetch: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
      const out: T[] = [];
      for (let from = 0; from < 200_000; from += PAGE) {
        const { data, error } = await fetch(from, from + PAGE - 1);
        if (error) throw new Error("Não foi possível consultar os utilizadores.");
        out.push(...((data ?? []) as T[]));
        if (!data || data.length < PAGE) break;
      }
      return out;
    }
    async function allAuthUsers() {
      const out: { id: string; email?: string | null; phone?: string | null }[] = [];
      for (let page = 1; page <= 200; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE });
        if (error) throw new Error("Não foi possível consultar os utilizadores.");
        out.push(...data.users);
        if (data.users.length < PAGE) break;
      }
      return out;
    }
    const [profiles, customers, roles, grants, accounts] = await Promise.all([
      all<{ id: string; display_name: string | null; avatar_url: string | null; created_at: string }>((f, t) => db.from("profiles").select("id, display_name, avatar_url, created_at").order("created_at", { ascending: false }).order("id").range(f, t)),
      all<{ user_id: string; email: string | null }>((f, t) => db.from("billing_customers").select("user_id, email").order("user_id").range(f, t)),
      all<{ user_id: string; role: string }>((f, t) => db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]).order("user_id").range(f, t)),
      all<{ user_id: string; expires_at: string | null }>((f, t) => db.from("entitlement_grants").select("id, user_id, expires_at").eq("feature_key", "academy.access").is("revoked_at", null).order("id").range(f, t)),
      allAuthUsers(),
    ]);
    const emailMap = new Map(customers.map(c => [c.user_id, c.email]));
    for (const user of accounts) { if (user.email) emailMap.set(user.id, user.email); }
    const roleMap = new Map(roles.map(r => [r.user_id, r.role]));
    const grantsByUser = new Map<string, { expires_at: string | null }[]>();
    for (const g of grants) { const l = grantsByUser.get(g.user_id) ?? []; l.push(g); grantsByUser.set(g.user_id, l); }
    const term = data.search.trim().toLocaleLowerCase();
    const now = Date.now();
    // Pesquisa por telefone/WhatsApp (victor 12/12/2026): as contas não guardam telefone, por isso procura nos
    // pagamentos MMpay, leads e assinaturas, compara só os algarismos e liga pelo email.
    const { phoneDigitsOf, phoneMatches } = await import("./sale-search");
    const digits = phoneDigitsOf(data.search);
    const phoneEmails = new Set<string>();
    if (digits) {
      const db2 = db as any;
      const [pays, leads, subs] = await Promise.all([
        all<{ email: string | null; phone: string | null }>((f, t) => db2.from("mmpay_payments").select("email, phone").not("phone", "is", null).order("id").range(f, t)),
        all<{ email: string | null; whatsapp: string | null }>((f, t) => db2.from("leads").select("email, whatsapp").not("whatsapp", "is", null).order("id").range(f, t)),
        all<{ customer_email: string | null; customer_phone: string | null }>((f, t) => db2.from("mmpay_subscriptions").select("customer_email, customer_phone").not("customer_phone", "is", null).order("id").range(f, t)),
      ]);
      const add = (email: string | null, phone: string | null) => { if (email && phoneMatches(phone, digits)) phoneEmails.add(email.trim().toLowerCase()); };
      for (const r of pays) add(r.email, r.phone);
      for (const r of leads) add(r.email, r.whatsapp);
      for (const r of subs) add(r.customer_email, r.customer_phone);
      for (const u of accounts as { email?: string | null; phone?: string | null }[]) add(u.email ?? null, u.phone ?? null);
    }
    const matches = profiles.filter(p => !term
      || `${p.display_name ?? ""} ${emailMap.get(p.id) ?? ""} ${p.id}`.toLocaleLowerCase().includes(term)
      || (digits !== null && phoneEmails.has((emailMap.get(p.id) ?? "").trim().toLowerCase())));
    // Telefone de cada utilizador mostrado (victor 13/12/2026, para o agente de voz ligar): pagamentos MMpay mais
    // recentes, depois assinaturas, leads e a conta. Prefere um número com indicativo (+).
    const shown = matches.slice(0, 100);
    const phoneByEmail = new Map<string, string>();
    {
      const keys = [...new Set(shown.map(p => emailMap.get(p.id)).filter((e): e is string => Boolean(e)).flatMap(e => [e, e.trim().toLowerCase()]))];
      const db3 = db as any;
      const [pays, subs, leads] = keys.length ? await Promise.all([
        db3.from("mmpay_payments").select("email, phone").in("email", keys).not("phone", "is", null).order("created_at", { ascending: false }).limit(2000),
        db3.from("mmpay_subscriptions").select("customer_email, customer_phone").in("customer_email", keys).not("customer_phone", "is", null).order("created_at", { ascending: false }).limit(1000),
        db3.from("leads").select("email, whatsapp").in("email", keys).not("whatsapp", "is", null).order("created_at", { ascending: false }).limit(1000),
      ]) : [{ data: [] }, { data: [] }, { data: [] }];
      const candidates = new Map<string, string[]>();
      const push = (email: string | null, phone: string | null) => {
        const k = (email ?? "").trim().toLowerCase(); const v = (phone ?? "").trim();
        if (!k || v.replace(/\D/g, "").length < 7) return;
        const l = candidates.get(k) ?? []; l.push(v); candidates.set(k, l);
      };
      for (const r of (pays.data ?? []) as { email: string | null; phone: string | null }[]) push(r.email, r.phone);
      for (const r of (subs.data ?? []) as { customer_email: string | null; customer_phone: string | null }[]) push(r.customer_email, r.customer_phone);
      for (const r of (leads.data ?? []) as { email: string | null; whatsapp: string | null }[]) push(r.email, r.whatsapp);
      for (const u of accounts as { email?: string | null; phone?: string | null }[]) if (u.phone) push(u.email ?? null, `+${u.phone.replace(/^\+/, "")}`);
      for (const [k, list] of candidates) phoneByEmail.set(k, list.find(v => /^(\+|00)/.test(v)) ?? list[0]);
    }
    const members = shown.map(p => {
      const active = (grantsByUser.get(p.id) ?? []).filter(g => !g.expires_at || Date.parse(g.expires_at) > now);
      const indefinite = active.some(g => !g.expires_at);
      const expiry = active.map(g => g.expires_at).filter((v): v is string => Boolean(v)).sort().at(-1) ?? null;
      return { ...p, email: emailMap.get(p.id) ?? null, phone: phoneByEmail.get((emailMap.get(p.id) ?? "").trim().toLowerCase()) ?? null, role: roleMap.get(p.id) ?? null, hasAccess: active.length > 0, expiresAt: indefinite ? null : expiry };
    });
    return { total: profiles.length, matched: matches.length, members };
  });

export const giveCommercialAccess = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => manualAccessSchema.parse(input)).handler(async ({ context, data }) => {
    await assertAccessGranter(context);
    const { grantClubAccess } = await import("./club-access.server");
    const granted = await grantClubAccess(context, data.userId, data.months === "lifetime" ? 0 : data.months, data.reason).catch(() => null);
    if (!granted) throw new Error("Não foi possível atribuir o acesso. Confirma a tua permissão e tenta novamente.");
    return { expiresAt: data.months === "lifetime" ? null : granted.expiresAt };
  });

export const changeCommercialRole = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), role: commercialRole }).parse(input))
  .handler(async ({ context, data }) => {
    await assertCommercialSuperAdmin(context, "Só o super admin pode alterar a equipa.");
    const { error } = await context.supabase.rpc("set_commercial_role", { _user_id: data.userId, _role: data.role });
    if (error) throw new Error("Só um administrador pode alterar a equipa.");
    return { ok: true };
  });