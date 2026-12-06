import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };
async function assertAccess(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
  if (error || data !== true) throw new Error("Sem permissão.");
}
async function assertAdmin(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error || data !== true) throw new Error("Só o super admin pode gerir a equipa.");
}

export type TeamRole = "sdr" | "closer" | "atendente";
const ROLE = z.enum(["sdr", "closer", "atendente"]);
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
  await assertAccess(context as Ctx);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: roles, error } = await db.from("user_roles").select("user_id, role").in("role", ["sdr", "closer"]);
  if (error) throw new Error("Não foi possível carregar a equipa.");
  const roleOf = new Map<string, TeamRole>((roles ?? []).map(r => [r.user_id as string, r.role as TeamRole]));
  for (const id of await supportAgentIds(db)) if (!roleOf.has(id)) roleOf.set(id, "atendente");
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
    out.push({ id, name: p?.display_name ?? null, photo, email: u?.user?.email ?? null, role: roleOf.get(id)! });
  }
  return out.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
});

/** Fotos da equipa comercial (admin, SDR e closer) para mostrar ao lado dos nomes. */
export const commercialStaffPhotos = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAccess(context as Ctx);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: roles, error } = await db.from("user_roles").select("user_id").in("role", ["admin", "sdr", "closer"]);
  if (error) throw new Error("Não foi possível carregar a equipa.");
  const ids = [...new Set((roles ?? []).map(r => r.user_id))];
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
  .inputValidator((i: unknown) => z.object({ email: z.string().trim().email(), role: ROLE, name: z.string().trim().max(80).optional() }).parse(i))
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
    let invited = false;
    if (!userId) {
      // Conta nova sem palavra-passe: a pessoa recebe um email para escolher a sua.
      const name = data.name && data.name.length >= 2 ? data.name : email.split("@")[0];
      const created = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { display_name: name } });
      if (created.error || !created.data.user) throw new Error("Não foi possível criar a conta.");
      userId = created.data.user.id;
      if (data.name && data.name.length >= 2) await db.from("profiles").update({ display_name: data.name }).eq("id", userId);
      const next = data.role === "atendente" ? "/atendimento" : "/comercial";
      const { error: mailErr } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${SITE}/reset-password?next=${encodeURIComponent(next)}` });
      if (mailErr) throw new Error("A conta foi criada, mas o email de acesso falhou. Usa \"Esqueci a palavra-passe\" com este email.");
      invited = true;
    }
    if (data.role === "atendente") {
      await setSupportAgent(db, userId, true, context.userId);
    } else {
      const { error } = await context.supabase.rpc("set_commercial_role", { _user_id: userId, _role: data.role });
      if (error) throw new Error("Não foi possível adicionar à equipa.");
    }
    return { ok: true, invited };
  });

export const updateCommercialTeamMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    userId: z.string().uuid(), name: z.string().trim().min(2).max(80), role: ROLE,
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
    // Os cargos são exclusivos: atendente sai do comercial e vice-versa.
    const { error: rErr } = await context.supabase.rpc("set_commercial_role", { _user_id: data.userId, _role: data.role === "atendente" ? "none" : data.role });
    if (rErr) throw new Error("Não foi possível alterar o cargo.");
    await setSupportAgent(db, data.userId, data.role === "atendente", context.userId);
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
    // Bloqueia o login (a conta e o histórico de vendas mantêm-se) e termina sessões ativas.
    const { error: banErr } = await db.auth.admin.updateUserById(data.userId, { ban_duration: "876000h" });
    if (banErr) throw new Error("Saiu da equipa, mas não foi possível bloquear o login.");
    await db.from("entitlement_grants").update({ revoked_at: new Date().toISOString() }).eq("user_id", data.userId).is("revoked_at", null);
    return { ok: true };
  });
