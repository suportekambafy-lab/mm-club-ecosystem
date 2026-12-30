import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string; claims?: unknown };
async function assertAccess(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (error || data !== true) throw new Error("Sem permissão.");
}
async function assertAdmin(ctx: Ctx) {
  const { assertCommercialFounder } = await import("./super-admin");
  await assertCommercialFounder(ctx, "Só o fundador pode gerir a equipa.");
}

import { teamPasswordProblem } from "./team-password-rules";
import { TEAM_ROLES, commercialBaseRole, hasBaseTeamRole, hasFullAccessTitle, isManagerOnly, shownTeamRoles, type TeamRole } from "./team-roles";
export type { TeamRole };
const ROLES = z.array(z.enum(TEAM_ROLES)).min(1, "Escolhe pelo menos um cargo.")
  .refine(r => !(r.includes("sdr") && r.includes("closer")), "Escolhe SDR ou Closer, não os dois.")
  .refine(hasBaseTeamRole, "O Webinar junta-se a outro cargo: escolhe também SDR, Closer, Atendente, Gestor ou Sócio.");
/** source_id é uuid: um valor fixo identifica as concessões da equipa. */
/** Palavra-passe escrita pelo fundador: nunca vai para logs nem volta na resposta. */
const PASSWORD = z.string().max(200).superRefine((v, ctx) => { const p = teamPasswordProblem(v); if (p) ctx.addIssue({ code: z.ZodIssueCode.custom, message: p }); });
/** Erro do Supabase ao gravar a palavra-passe, em português (a mensagem original nunca traz a palavra-passe, mas não a mostramos). */
function passwordSaveError(err: { message?: string; code?: string } | null): string {
  const m = `${err?.code ?? ""} ${err?.message ?? ""}`.toLowerCase();
  if (m.includes("weak") || m.includes("pwned") || m.includes("characters")) return "O Supabase achou esta palavra-passe fraca. Usa uma mais longa, com letras e números.";
  if (m.includes("same")) return "Essa já é a palavra-passe atual desta conta.";
  return GENERIC_PASSWORD_ERROR;
}
const GENERIC_PASSWORD_ERROR = "Não foi possível guardar a palavra-passe.";
async function logPasswordSet(db: any, actorId: string, targetId: string, created: boolean) {
  await db.from("admin_action_log").insert({ actor_id: actorId, action: created ? "commercial.team_account_created_with_password" : "commercial.team_password_set", entity_type: "auth_user", entity_id: targetId } as never).then(() => null, () => null);
}
const TEAM_ACCESS_SOURCE_ID = "6c3a1f00-0000-4000-8000-7e4a00000001";

/** Acesso de aluno ao MM Club para quem está na equipa (as mesmas funcionalidades de uma assinatura, sem fim). Idempotente. */
async function grantTeamAccess(db: any, userIds: string[]): Promise<number> {
  if (!userIds.length) return 0;
  const { data: feats, error } = await db
    .from("catalog_product_features")
    .select("feature_key, quota, product:catalog_products!inner(kind)")
    .eq("product.kind", "subscription");
  if (error) throw new Error("Não foi possível ler as funcionalidades do MM Club.");
  const keys = new Map<string, number | null>();
  for (const f of feats ?? []) keys.set(f.feature_key, Math.max(keys.get(f.feature_key) ?? 0, f.quota ?? 0) || null);
  if (!keys.has("academy.access")) keys.set("academy.access", null);
  const { data: existing, error: exErr } = await db.from("entitlement_grants").select("id, user_id, feature_key, revoked_at").in("user_id", userIds).eq("source", "manual").eq("source_id", TEAM_ACCESS_SOURCE_ID);
  if (exErr) { console.error("[team-access] ler concessões", exErr); throw new Error("Não foi possível dar acesso ao MM Club."); }
  const now = new Date().toISOString();
  const revoked = (existing ?? []).filter((g: { revoked_at: string | null }) => g.revoked_at).map((g: { id: string }) => g.id);
  if (revoked.length) await db.from("entitlement_grants").update({ revoked_at: null, expires_at: null, updated_at: now }).in("id", revoked);
  const have = new Set((existing ?? []).map((g: { user_id: string; feature_key: string }) => `${g.user_id}:${g.feature_key}`));
  const rows = userIds.flatMap(uid => [...keys].filter(([k]) => !have.has(`${uid}:${k}`)).map(([feature_key, quota]) => ({
    user_id: uid, feature_key, quota, source: "manual" as const, source_id: TEAM_ACCESS_SOURCE_ID, expires_at: null,
    metadata: { origin: "team", reason: "Equipa MM Club (SDR, Closer ou Atendente)" },
  })));
  if (rows.length) { const r = await db.from("entitlement_grants").insert(rows); if (r.error && r.error.code !== "23505") { console.error("[team-access] inserir", r.error); throw new Error("Não foi possível dar acesso ao MM Club."); } }
  return new Set([...rows.map(r => r.user_id), ...(existing ?? []).filter((g: { revoked_at: string | null }) => g.revoked_at).map((g: { user_id: string }) => g.user_id)]).size;
}

type ManagerMeta = { commercial_manager?: unknown; commercial_manager_solo?: unknown; commercial_partner?: unknown; webinar_access?: unknown };
const managerOf = (meta: unknown) => ({ is: (meta as ManagerMeta | null)?.commercial_manager === true, solo: (meta as ManagerMeta | null)?.commercial_manager_solo === true, partner: (meta as ManagerMeta | null)?.commercial_partner === true, webinar: (meta as ManagerMeta | null)?.webinar_access === true });

/**
 * "Gestor comercial" é um título guardado na própria conta (app_metadata, que só o servidor escreve).
 * Não muda permissões: o acesso vem do papel SDR/Closer. Só escreve quando o valor muda.
 */
async function setManagerTitle(db: any, userId: string, manager: boolean, solo: boolean, partner = false, webinar = false) {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data?.user) throw new Error("Não foi possível ler a conta.");
  const current = managerOf(data.user.app_metadata);
  if (current.is === manager && current.solo === (manager && solo) && current.partner === (manager && partner) && current.webinar === webinar) return;
  const { error: failed } = await db.auth.admin.updateUserById(userId, { app_metadata: { ...(data.user.app_metadata ?? {}), commercial_manager: manager, commercial_manager_solo: manager && solo, commercial_partner: manager && partner, webinar_access: webinar } });
  if (failed) throw new Error("Não foi possível guardar o cargo de gestor comercial.");
}

/** SDR/Closer vão para user_roles (um dos dois); Atendente é uma linha em support_agents; Gestor comercial é um título na conta. */
async function applyRoles(ctx: Ctx, db: any, userId: string, roles: TeamRole[]) {
  const { error } = await ctx.supabase.rpc("set_commercial_role", { _user_id: userId, _role: commercialBaseRole(roles) });
  if (error) throw new Error("Não foi possível alterar o cargo.");
  await setManagerTitle(db, userId, hasFullAccessTitle(roles), isManagerOnly(roles), roles.includes("socio"), roles.includes("webinar"));
  await setSupportAgent(db, userId, roles.includes("atendente"), ctx.userId);
  // Toda a equipa tem também acesso de aluno ao MM Club.
  await grantTeamAccess(db, [userId]);
}

/** Ao entrar no MM Club: se a própria pessoa está na equipa e ainda não tem acesso, dá-lho na hora. */
export const ensureMyTeamAccess = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const uid = (context as Ctx).userId;
  const [{ data: roles }, { data: agent }] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", uid).in("role", ["sdr", "closer"]),
    db.from("support_agents").select("active").eq("user_id", uid).maybeSingle(),
  ]);
  if (!(roles ?? []).length && !agent?.active) return { granted: false };
  await grantTeamAccess(db, [uid]);
  return { granted: true };
});

/** Dá o acesso de aluno a quem já estava na equipa antes desta regra (o admin abre a página Equipa). */
export const syncTeamAccess = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAdmin(context as Ctx);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: roles } = await db.from("user_roles").select("user_id").in("role", ["sdr", "closer"]);
  const ids = [...new Set([...(roles ?? []).map(r => r.user_id as string), ...(await supportAgentIds(db))])];
  return { updated: await grantTeamAccess(db, ids) };
});
const SITE = "https://mmclub.pt";

/** Atendentes = linhas ativas em support_agents de quem não é admin nem moderador (esses têm linha automática). */
async function supportAgentIds(db: any): Promise<string[]> {
  const { data: agents } = await db.from("support_agents").select("user_id").eq("active", true);
  const ids = (agents ?? []).map((a: { user_id: string }) => a.user_id);
  if (!ids.length) return [];
  const { data: staff } = await db.from("user_roles").select("user_id").in("role", ["admin", "moderator"]).in("user_id", ids);
  const skip = new Set((staff ?? []).map((r: { user_id: string }) => r.user_id));
  return ids.filter((id: string) => !skip.has(id));
}

async function setSupportAgent(db: any, userId: string, active: boolean, by: string) {
  const now = new Date().toISOString();
  if (active) {
    const { error } = await db.from("support_agents").upsert({ user_id: userId, active: true, added_by: by, updated_at: now }, { onConflict: "user_id" });
    if (error) throw new Error("Não foi possível dar acesso ao atendimento.");
    return;
  }
  await db.from("support_agents").update({ active: false, is_available: false, updated_at: now }).eq("user_id", userId);
  // As conversas que estavam com esta pessoa voltam para a fila.
  await db.from("support_threads").update({ status: "queued", assigned_agent_id: null, queued_at: now, ai_fallback_at: null }).eq("status", "active").eq("assigned_agent_id", userId);
}

export const listCommercialTeam = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  // A lista da equipa (com emails) é para quem tem acesso total; alterar a equipa é só do fundador.
  { const { assertCommercialSuperAdmin } = await import("./super-admin"); await assertCommercialSuperAdmin(context as Ctx, "Sem permissão para ver a equipa."); }
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: roles, error } = await db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]);
  if (error) throw new Error("Não foi possível carregar a equipa.");
  const roleOf = new Map<string, TeamRole[]>();
  for (const r of roles ?? []) roleOf.set(r.user_id as string, [...(roleOf.get(r.user_id as string) ?? []), r.role as TeamRole]);
  for (const id of await supportAgentIds(db)) roleOf.set(id, [...(roleOf.get(id) ?? []), "atendente"]);
  const ids = [...roleOf.keys()];
  if (!ids.length) return [];
  const { data: profiles } = await db.from("profiles").select("id, display_name, avatar_url").in("id", ids);
  const out = [];
  for (const id of ids) {
    const p = profiles?.find(x => x.id === id);
    let photo: string | null = p?.avatar_url ?? null;
    if (photo && !/^https?:/.test(photo)) {
      const { data } = await db.storage.from("avatars").createSignedUrl(photo, 3600);
      photo = data?.signedUrl ?? null;
    }
    const { data: u } = await db.auth.admin.getUserById(id);
    out.push({ id, name: p?.display_name ?? null, photo, email: u?.user?.email ?? null, roles: shownTeamRoles(roleOf.get(id)!, managerOf(u?.user?.app_metadata)) });
  }
  return out.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
});

/** Fotos da equipa comercial (admin, SDR e closer) para mostrar ao lado dos nomes. */
export const commercialStaffPhotos = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  // Quem vê as vendas vê as fotos de quem vendeu: equipa do Comercial, suporte e quem tem o cargo Webinar.
  const { assertSalesReader, hasWebinarClaims } = await import("./super-admin");
  if (!hasWebinarClaims((context as Ctx).claims)) await assertSalesReader(context as Ctx, "Sem permissão.");
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [{ data: roles, error }, { data: agents }] = await Promise.all([
    db.from("user_roles").select("user_id").in("role", ["admin", "sdr", "closer"]),
    // O suporte ativo também vende (recuperação de vendas): sem isto a foto dele não aparecia nas vendas.
    (db as any).from("support_agents").select("user_id").eq("active", true),
  ]);
  if (error) throw new Error("Não foi possível carregar a equipa.");
  const ids = [...new Set([...(roles ?? []), ...((agents ?? []) as { user_id: string }[])].map(r => r.user_id))];
  if (!ids.length) return [] as { id: string; name: string | null; photo: string | null }[];
  const { data: profiles } = await db.from("profiles").select("id, display_name, avatar_url").in("id", ids);
  return Promise.all((profiles ?? []).map(async p => {
    let photo: string | null = p.avatar_url ?? null;
    if (photo && !/^https?:/.test(photo)) {
      const { data } = await db.storage.from("avatars").createSignedUrl(photo, 6 * 3600);
      photo = data?.signedUrl ?? null;
    }
    return { id: p.id as string, name: (p.display_name as string | null) ?? null, photo };
  }));
});

export const addCommercialTeamMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ email: z.string().trim().email(), roles: ROLES, name: z.string().trim().max(80).optional(), password: PASSWORD.optional() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const email = data.email.toLowerCase();
    let userId: string | null = null;
    for (let page = 1; page <= 20 && !userId; page++) {
      const { data: list, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error("Não foi possível procurar a conta.");
      userId = list.users.find(u => u.email?.toLowerCase() === email)?.id ?? null;
      if (list.users.length < 1000) break;
    }
    let invited = false; let created = false; let passwordSet = false;
    if (!userId) {
      // Conta nova (email já confirmado). Com palavra-passe definida pelo fundador entra logo;
      // sem ela, a pessoa recebe um email para escolher a sua.
      const name = data.name && data.name.length >= 2 ? data.name : email.split("@")[0];
      const made = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { display_name: name }, ...(data.password ? { password: data.password } : {}) });
      if (made.error || !made.data.user) {
        const why = data.password ? passwordSaveError(made.error) : null;
        throw new Error(why && why !== GENERIC_PASSWORD_ERROR ? why : "Não foi possível criar a conta.");
      }
      userId = made.data.user.id;
      created = true;
      if (data.name && data.name.length >= 2) await db.from("profiles").update({ display_name: data.name }).eq("id", userId);
      if (data.password) {
        passwordSet = true;
        await logPasswordSet(db, context.userId, userId, true);
      } else {
        const next = data.roles.includes("sdr") || data.roles.includes("closer") ? "/comercial" : "/atendimento";
        const { error: mailErr } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${SITE}/reset-password?next=${encodeURIComponent(next)}` });
        if (mailErr) throw new Error("A conta foi criada, mas o email de acesso falhou. Usa \"Esqueci a palavra-passe\" com este email.");
        invited = true;
      }
    } else if (data.password) {
      await assertNotAdminTarget(context as Ctx, userId);
      const { passwordAttributes } = await import("./team-login.server");
      const { error } = await db.auth.admin.updateUserById(userId, passwordAttributes(data.password));
      if (error) throw new Error(passwordSaveError(error));
      passwordSet = true;
      await logPasswordSet(db, context.userId, userId, false);
    } else {
      // Quem saiu da equipa ficou com o login bloqueado: ao voltar, tem de poder entrar.
      const { error } = await db.auth.admin.updateUserById(userId, { ban_duration: "none" });
      if (error) throw new Error("Não foi possível desbloquear o login desta conta.");
    }
    await applyRoles(context as Ctx, db, userId, data.roles);
    if (data.password) { const { assertCanSignIn } = await import("./team-login.server"); await assertCanSignIn(email, data.password); }
    return { ok: true, invited, created, passwordSet };
  });

/** Contas de administrador não mudam de palavra-passe por aqui (nem a do próprio fundador). */
async function assertNotAdminTarget(ctx: Ctx, userId: string) {
  if (userId === ctx.userId) throw new Error("A tua palavra-passe muda-se no teu perfil, não aqui.");
  const { data: targetAdmin } = await ctx.supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (targetAdmin === true) throw new Error("Não é possível mudar a palavra-passe de um administrador aqui.");
}

/**
 * "Definir palavra-passe" num colaborador (pedido do victor a 14/12/2026): só o fundador, só para quem está
 * na equipa (SDR, Closer ou Atendente) e nunca para administradores. A palavra-passe não é guardada em lado
 * nenhum além do Supabase Auth, não aparece em logs e não volta na resposta; o registo diz só quem mudou e a quem.
 */
export const setTeamMemberPassword = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ userId: z.string().uuid(), password: PASSWORD }).parse(i))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    await assertNotAdminTarget(context as Ctx, data.userId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [{ data: roles }, agents] = await Promise.all([
      db.from("user_roles").select("role").eq("user_id", data.userId).in("role", ["sdr", "closer"]),
      supportAgentIds(db),
    ]);
    if (!(roles ?? []).length && !agents.includes(data.userId)) throw new Error("Esta pessoa não está na equipa.");
    const { passwordAttributes, assertCanSignIn } = await import("./team-login.server");
    const { data: saved, error } = await db.auth.admin.updateUserById(data.userId, passwordAttributes(data.password));
    if (error) throw new Error(passwordSaveError(error));
    await logPasswordSet(db, context.userId, data.userId, false);
    await assertCanSignIn(saved.user?.email, data.password);
    return { ok: true };
  });

export const updateCommercialTeamMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    userId: z.string().uuid(), name: z.string().trim().min(2).max(80), roles: ROLES,
    photo: z.object({ base64: z.string().max(4_000_000), type: z.enum(["image/jpeg", "image/png", "image/webp"]) }).optional(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const update: { display_name: string; avatar_url?: string } = { display_name: data.name };
    if (data.photo) {
      const bytes = Uint8Array.from(atob(data.photo.base64), c => c.charCodeAt(0));
      if (bytes.length > 3_000_000) throw new Error("Foto demasiado grande (máx. 3 MB).");
      const ext = data.photo.type.split("/")[1];
      const path = `${data.userId}/avatar-${Date.now()}.${ext}`;
      const { error } = await db.storage.from("avatars").upload(path, bytes, { contentType: data.photo.type, upsert: true });
      if (error) throw new Error("Não foi possível enviar a foto.");
      update.avatar_url = path;
    }
    const { error } = await db.from("profiles").update(update).eq("id", data.userId);
    if (error) throw new Error("Não foi possível guardar.");
    await applyRoles(context as Ctx, db, data.userId, data.roles);
    return { ok: true };
  });

export const removeCommercialTeamMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ userId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    if (data.userId === context.userId) throw new Error("Não te podes remover a ti próprio.");
    const { data: targetAdmin } = await context.supabase.rpc("has_role", { _user_id: data.userId, _role: "admin" });
    if (targetAdmin === true) throw new Error("Não é possível remover um administrador.");
    const { error } = await context.supabase.rpc("set_commercial_role", { _user_id: data.userId, _role: "none" });
    if (error) throw new Error("Não foi possível remover.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await setSupportAgent(db, data.userId, false, context.userId);
    await setManagerTitle(db, data.userId, false, false);
    // Bloqueia o login (a conta e o histórico de vendas mantêm-se) e termina sessões ativas.
    const { error: banErr } = await db.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" });
    if (banErr) throw new Error("Saiu da equipa, mas não foi possível bloquear o login.");
    await db.from("entitlement_grants").update({ revoked_at: new Date().toISOString() }).eq("user_id", data.userId).is("revoked_at", null);
    return { ok: true };
  });

/**
 * "Enviar acesso à equipa": cada pessoa da equipa (SDR, closers e suporte) recebe o email para escolher a sua
 * palavra-passe e entrar no Comercial. Não muda a palavra-passe de ninguém: quem não usar a ligação continua
 * a entrar como antes. Só o fundador, e nunca para a própria conta.
 */
export const sendTeamAccess = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAdmin(context as Ctx);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const [roles, agents] = await Promise.all([
    db.from("user_roles").select("user_id").in("role", ["sdr", "closer"]),
    (db as any).from("support_agents").select("user_id").eq("active", true),
  ]);
  if (roles.error || agents.error) throw new Error("Não foi possível carregar a equipa.");
  const ids = [...new Set([...(roles.data ?? []), ...((agents.data ?? []) as { user_id: string }[])].map(r => r.user_id))].filter(id => id !== context.userId);
  const { data: profiles } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
  const sent: string[] = []; const failed: string[] = [];
  for (const id of ids) {
    const name = (profiles ?? []).find(p => p.id === id)?.display_name ?? "Membro";
    const { data: u } = await db.auth.admin.getUserById(id);
    const email = u?.user?.email;
    const banned = Boolean((u?.user as { banned_until?: string | null } | undefined)?.banned_until && Date.parse(String((u?.user as { banned_until?: string | null }).banned_until)) > Date.now());
    if (!email || banned) { failed.push(name); continue; }
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${SITE}/reset-password?next=${encodeURIComponent("/comercial")}` });
    if (error) failed.push(name); else sent.push(name);
  }
  await db.from("admin_action_log").insert({ actor_id: context.userId, action: "commercial.send_team_access", entity_type: "commercial_team", after: { sent: sent.length, failed: failed.length } } as never).then(() => null, () => null);
  return { sent, failed };
});

