/**
 * Portal do atendente — funções de servidor.
 *
 * Quem pode atender: administradores, moderadores e as pessoas que um
 * administrador adicionou à equipa de atendimento (tabela support_agents).
 * Tudo corre com a service role depois de confirmar a permissão.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string; claims: Record<string, unknown> };

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function roles(ctx: Ctx): Promise<{ isAdmin: boolean; isMod: boolean }> {
  const [{ data: isAdmin }, { data: isMod }] = await Promise.all([
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" }),
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "moderator" }),
  ]);
  return { isAdmin: Boolean(isAdmin), isMod: Boolean(isMod) };
}

/** Confirma que é atendente; devolve se é admin. */
async function assertAgent(ctx: Ctx): Promise<{ isAdmin: boolean }> {
  const r = await roles(ctx);
  if (r.isAdmin || r.isMod) return { isAdmin: r.isAdmin };
  const { data } = await (
    await admin()
  )
    .from("support_agents")
    .select("active")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!data?.active) throw new Error("Sem acesso ao portal de atendimento.");
  return { isAdmin: false };
}

async function assertAdmin(ctx: Ctx): Promise<void> {
  const r = await roles(ctx);
  if (!r.isAdmin) throw new Error("Só um administrador pode gerir a equipa de atendimento.");
}

/** Atualiza a presença do atendente (cria a linha para admins e moderadores). */
async function touchAgent(userId: string, available?: boolean): Promise<boolean> {
  const db = await admin();
  const now = new Date().toISOString();
  const { data: row } = await db
    .from("support_agents")
    .select("is_available")
    .eq("user_id", userId)
    .maybeSingle();
  const next = available ?? Boolean(row?.is_available);
  if (row) {
    await db
      .from("support_agents")
      .update({ last_seen_at: now, is_available: next, updated_at: now })
      .eq("user_id", userId);
  } else {
    await db
      .from("support_agents")
      .insert({ user_id: userId, is_available: next, last_seen_at: now, added_by: userId });
  }
  return next;
}

export type AgentTeamMember = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  online: boolean;
  available: boolean;
};

async function team(): Promise<AgentTeamMember[]> {
  const store = await import("@/lib/support-store.server");
  const { isAgentOnline } = await import("@/lib/support-routing");
  const agents = (await store.listAgentPresence()).filter((a) => a.active);
  const profiles = await store.profilesById(agents.map((a) => a.user_id));
  return agents
    .map((a) => ({
      userId: a.user_id,
      name: profiles.get(a.user_id)?.display_name ?? "Atendente",
      avatarUrl: profiles.get(a.user_id)?.avatar_url ?? null,
      online: isAgentOnline(a),
      available: a.is_available,
    }))
    .sort((x, y) => Number(y.online) - Number(x.online) || x.name.localeCompare(y.name));
}

export const agentSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isAdmin } = await assertAgent(context as Ctx);
    const store = await import("@/lib/support-store.server");
    const profile = (await store.profilesById([context.userId])).get(context.userId);
    return {
      userId: context.userId,
      isAdmin,
      name: profile?.display_name ?? "Atendente",
      avatarUrl: profile?.avatar_url ?? null,
    };
  });

/** Batimento a cada 30 s enquanto o portal está aberto; opcionalmente muda a disponibilidade. */
export const agentHeartbeat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ available: z.boolean().optional() }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    const available = await touchAgent(context.userId, data.available);
    return { available, team: await team() };
  });

export type AgentThreadRow = {
  id: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  email: string | null;
  status: "bot" | "queued" | "active" | "closed";
  assignedAgentId: string | null;
  assignedAgentName: string | null;
  queuedAt: string | null;
  aiCovering: boolean;
  lastMessageAt: string;
  lastMessage: string | null;
  lastRole: string | null;
  unread: boolean;
};

export const listAgentThreads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        view: z.enum(["fila", "minhas", "ativas", "ia", "fechadas"]),
        search: z.string().max(120).default(""),
      })
      .parse(input),
  )
  .handler(
    async ({
      context,
      data,
    }): Promise<{ rows: AgentThreadRow[]; counts: Record<string, number> }> => {
      await assertAgent(context as Ctx);
      const db = await admin();
      const store = await import("@/lib/support-store.server");

      let query = db
        .from("support_threads")
        .select(
          "id, user_id, email, status, assigned_agent_id, queued_at, ai_fallback_at, last_message_at, last_member_message_at, agent_read_at",
        )
        .order("last_message_at", { ascending: false })
        .limit(150);
      if (data.view === "fila") query = query.eq("status", "queued");
      else if (data.view === "minhas")
        query = query.eq("status", "active").eq("assigned_agent_id", context.userId);
      else if (data.view === "ativas") query = query.eq("status", "active");
      else if (data.view === "ia") query = query.eq("status", "bot");
      else query = query.eq("status", "closed");
      const term = data.search.trim();
      if (term) query = query.ilike("email", `%${term.replace(/[%_,()]/g, "")}%`);

      const [{ data: rows, error }, queued, mine] = await Promise.all([
        query,
        db
          .from("support_threads")
          .select("id", { count: "exact", head: true })
          .eq("status", "queued"),
        db
          .from("support_threads")
          .select("id", { count: "exact", head: true })
          .eq("status", "active")
          .eq("assigned_agent_id", context.userId),
      ]);
      if (error) throw new Error("Não foi possível carregar as conversas.");
      const list = (rows ?? []) as any[];

      const ids = list.map((r) => r.id);
      const { data: lastMessages } = ids.length
        ? await db
            .from("support_messages")
            .select("thread_id, content, role, created_at")
            .in("thread_id", ids)
            .order("created_at", { ascending: false })
            .limit(Math.min(ids.length * 6, 900))
        : { data: [] };
      const lastByThread = new Map<string, { content: string; role: string }>();
      for (const m of (lastMessages ?? []) as any[]) {
        if (!lastByThread.has(m.thread_id)) lastByThread.set(m.thread_id, m);
      }
      const profiles = await store.profilesById([
        ...list.map((r) => r.user_id),
        ...list.map((r) => r.assigned_agent_id).filter(Boolean),
      ]);

      return {
        rows: list.map((r) => {
          const last = lastByThread.get(r.id);
          const unread =
            !!r.last_member_message_at &&
            (!r.agent_read_at ||
              Date.parse(r.last_member_message_at) > Date.parse(r.agent_read_at));
          return {
            id: r.id,
            userId: r.user_id,
            name: profiles.get(r.user_id)?.display_name ?? r.email ?? "Membro",
            avatarUrl: profiles.get(r.user_id)?.avatar_url ?? null,
            email: r.email,
            status: r.status,
            assignedAgentId: r.assigned_agent_id,
            assignedAgentName: r.assigned_agent_id
              ? (profiles.get(r.assigned_agent_id)?.display_name ?? "Atendente")
              : null,
            queuedAt: r.queued_at,
            aiCovering: r.status === "queued" && !!r.ai_fallback_at,
            lastMessageAt: r.last_message_at,
            lastMessage: last?.content ?? null,
            lastRole: last?.role ?? null,
            unread,
          };
        }),
        counts: { fila: queued.count ?? 0, minhas: mine.count ?? 0 },
      };
    },
  );

export type AgentMessage = {
  id: string;
  role: "user" | "assistant" | "agent" | "system";
  content: string;
  createdAt: string;
  senderName: string | null;
  senderId: string | null;
  senderAvatar: string | null;
};

export const getAgentThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { isAdmin } = await assertAgent(context as Ctx);
    const store = await import("@/lib/support-store.server");
    const thread = await store.getThreadById(data.threadId);
    if (!thread) throw new Error("Conversa não encontrada.");
    const messages = await store.loadMessages(thread.id, 300);
    const profiles = await store.profilesById([
      thread.user_id,
      ...(thread.assigned_agent_id ? [thread.assigned_agent_id] : []),
      ...messages.map((m) => m.sender_id ?? ""),
    ]);
    // Quem está a tratar (ou quem abre uma conversa sem dono) marca como lida.
    if (!thread.assigned_agent_id || thread.assigned_agent_id === context.userId) {
      await store.updateThread(thread.id, { agent_read_at: new Date().toISOString() });
    }
    const { supportAccountContext } = await import("@/lib/support-account.server");
    const account = (await supportAccountContext(thread.user_id))
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^\s*Conta do membro:\s*/i, "")
      .split(/(?<=\.)\s+(?=Diz-lhe|Se ele diz|Se não consegue|Explica|Só escalas)/)[0]
      .trim();
    const member = profiles.get(thread.user_id);
    const extra = await memberExtras(thread.user_id, thread.email);
    return {
      thread: {
        id: thread.id,
        status: thread.status,
        assignedAgentId: thread.assigned_agent_id,
        assignedAgentName: thread.assigned_agent_id
          ? (profiles.get(thread.assigned_agent_id)?.display_name ?? "Atendente")
          : null,
        aiCovering: thread.status === "queued" && !!thread.ai_fallback_at,
        queuedAt: thread.queued_at,
      },
      member: {
        userId: thread.user_id,
        name: member?.display_name ?? thread.email ?? "Membro",
        avatarUrl: member?.avatar_url ?? null,
        email: thread.email,
        account,
        memberSince: extra.memberSince,
        messageCount: messages.filter((m) => m.role === "user").length,
        lastPayment: extra.lastPayment,
      },
      isAdmin,
      messages: messages.map((m): AgentMessage => ({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.created_at,
        senderName:
          m.role === "agent"
            ? (profiles.get(m.sender_id ?? "")?.display_name ?? "Atendente")
            : null,
        senderId: m.role === "agent" ? m.sender_id : null,
        senderAvatar:
          m.role === "agent" ? (profiles.get(m.sender_id ?? "")?.avatar_url ?? null) : null,
      })),
    };
  });

/** Dados da ficha do membro: desde quando é membro e o último pagamento MMpay. */
async function memberExtras(
  userId: string,
  email: string | null,
): Promise<{
  memberSince: string | null;
  lastPayment: { amountCents: number; currency: string; paidAt: string } | null;
}> {
  try {
    const db = await admin();
    const [profile, payment] = await Promise.all([
      db.from("profiles").select("created_at").eq("id", userId).maybeSingle(),
      email
        ? db
            .from("mmpay_payments")
            .select("amount_cents, currency, paid_at")
            .eq("status", "paid")
            .ilike("email", email.replace(/[%_]/g, ""))
            .order("paid_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const p = payment.data as { amount_cents: number; currency: string | null; paid_at: string | null } | null;
    return {
      memberSince: (profile.data?.created_at as string | undefined) ?? null,
      lastPayment: p?.paid_at
        ? { amountCents: p.amount_cents, currency: p.currency ?? "EUR", paidAt: p.paid_at }
        : null,
    };
  } catch {
    return { memberSince: null, lastPayment: null };
  }
}

/** Assume a conversa (se ninguém a tiver, ou se o atendente anterior saiu). */
async function claim(threadId: string, agentId: string, force: boolean) {
  const store = await import("@/lib/support-store.server");
  const { isAgentPresent } = await import("@/lib/support-routing");
  const thread = await store.getThreadById(threadId);
  if (!thread) throw new Error("Conversa não encontrada.");
  if (
    thread.status === "active" &&
    thread.assigned_agent_id &&
    thread.assigned_agent_id !== agentId &&
    !force
  ) {
    const owner = (await store.listAgentPresence()).find(
      (a) => a.user_id === thread.assigned_agent_id,
    );
    if (owner && isAgentPresent(owner)) {
      const name =
        (await store.profilesById([owner.user_id])).get(owner.user_id)?.display_name ??
        "outro atendente";
      throw new Error(`Esta conversa está com ${name}.`);
    }
  }
  if (thread.status !== "active" || thread.assigned_agent_id !== agentId) {
    await store.updateThread(threadId, {
      status: "active",
      assigned_agent_id: agentId,
      handled: false,
      agent_read_at: new Date().toISOString(),
    });
    // O aluno vê quem entrou na conversa (nome e foto vêm do perfil) — só
    // quando é uma pessoa diferente da última que entrou.
    const history = await store.loadMessages(thread.id, 200);
    const lastJoin = [...history].reverse().find((m) => m.role === "system" && m.sender_id);
    const me = (await store.profilesById([agentId])).get(agentId);
    if (lastJoin?.sender_id !== agentId)
      await store.insertMessage({
        threadId: thread.id,
        userId: thread.user_id,
        clientId: `system-${crypto.randomUUID()}`,
        role: "system",
        content: `${store.shortName(me?.display_name)} da equipa MM Club entrou na conversa.`,
        senderId: agentId,
      });
  }
  return thread;
}

export const agentClaimThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: z.string().uuid(), force: z.boolean().default(false) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    await touchAgent(context.userId);
    await claim(data.threadId, context.userId, data.force);
    return { ok: true };
  });

export const agentSendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        threadId: z.string().uuid(),
        text: z.string().trim().min(1).max(4000),
        clientId: z.string().max(80),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    await touchAgent(context.userId);
    const thread = await claim(data.threadId, context.userId, false);
    const store = await import("@/lib/support-store.server");
    await store.insertMessage({
      threadId: thread.id,
      userId: thread.user_id,
      clientId: `agent-${data.clientId}`,
      role: "agent",
      content: data.text,
      senderId: context.userId,
    });
    await store.updateThread(thread.id, { last_message_at: new Date().toISOString() });
    await store.refreshMessageCount(thread.id);
    return { ok: true };
  });

export type SupportSentLink = {
  token: string;
  title: string;
  byAi: boolean;
  agentName: string | null;
  createdAt: string;
  paid: boolean;
};

/** Todos os links de pagamento ativos + os já enviados nesta conversa (e se foram pagos). */
export const listSupportPayLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    const { activeSupportPayLinks } = await import("@/lib/support-payment.server");
    const links = await activeSupportPayLinks();
    const db = await admin();
    let sent: SupportSentLink[] = [];
    const { data: refs, error } = await db
      .from("support_payment_refs")
      .select("token, link_id, agent_id, sent_by_ai, created_at, mmpay_links(title)")
      .eq("thread_id", data.threadId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (!error && refs?.length) {
      const { data: paid } = await db
        .from("mmpay_payments")
        .select("link_id")
        .eq("support_thread_id", data.threadId)
        .eq("status", "paid");
      const paidLinks = new Set((paid ?? []).map((p: any) => p.link_id));
      const store = await import("@/lib/support-store.server");
      const people = await store.profilesById(refs.map((r: any) => r.agent_id ?? ""));
      sent = refs.map((r: any) => ({
        token: r.token,
        title: r.mmpay_links?.title ?? "Link de pagamento",
        byAi: Boolean(r.sent_by_ai),
        agentName: r.agent_id ? (people.get(r.agent_id)?.display_name ?? "Atendente") : null,
        createdAt: r.created_at,
        paid: paidLinks.has(r.link_id),
      }));
    }
    return { links, sent, ready: !error };
  });

/** Envia um link de pagamento ao membro: a venda fica do suporte (de quem enviou). */
export const agentSendPaymentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        threadId: z.string().uuid(),
        linkId: z.string().uuid(),
        note: z.string().trim().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    await touchAgent(context.userId);
    const { activeSupportPayLinks, createSupportPaymentRef } = await import(
      "@/lib/support-payment.server"
    );
    const { supportLinkMessage, supportPaymentUrl } = await import("@/lib/support-payment");
    const link = (await activeSupportPayLinks()).find((l) => l.id === data.linkId);
    if (!link) throw new Error("Este link já não está ativo.");
    const thread = await claim(data.threadId, context.userId, false);
    const token = await createSupportPaymentRef({
      linkId: link.id,
      threadId: thread.id,
      agentId: context.userId,
    });
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    const store = await import("@/lib/support-store.server");
    await store.insertMessage({
      threadId: thread.id,
      userId: thread.user_id,
      clientId: `agent-pay-${token}`,
      role: "agent",
      content: supportLinkMessage(link, supportPaymentUrl(origin, link.code, token), data.note),
      senderId: context.userId,
    });
    await store.updateThread(thread.id, { last_message_at: new Date().toISOString() });
    await store.refreshMessageCount(thread.id);
    await (await admin()).from("admin_action_log").insert({
      actor_id: context.userId,
      action: "support.send_payment_link",
      entity_type: "support_thread",
      entity_id: thread.id,
      after: { code: link.code, token },
    });
    return { ok: true };
  });

/** Devolve a conversa à fila (outro atendente pode pegar). */
export const agentReleaseThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    const store = await import("@/lib/support-store.server");
    const now = new Date().toISOString();
    await store.updateThread(data.threadId, {
      status: "queued",
      assigned_agent_id: null,
      queued_at: now,
      ai_fallback_at: null,
    });
    return { ok: true };
  });

/** Encerra a conversa; o membro recebe um aviso e pode voltar a escrever. */
export const agentCloseThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ threadId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAgent(context as Ctx);
    const store = await import("@/lib/support-store.server");
    const { CLOSED_NOTICE } = await import("@/lib/support-routing");
    const thread = await store.getThreadById(data.threadId);
    if (!thread) throw new Error("Conversa não encontrada.");
    const now = new Date().toISOString();
    await store.insertMessage({
      threadId: thread.id,
      userId: thread.user_id,
      clientId: `system-${crypto.randomUUID()}`,
      role: "system",
      content: CLOSED_NOTICE,
    });
    await store.updateThread(thread.id, {
      status: "closed",
      assigned_agent_id: null,
      queued_at: null,
      ai_fallback_at: null,
      handled: true,
      escalated: false,
      last_message_at: now,
      agent_read_at: now,
    });
    await store.refreshMessageCount(thread.id);
    return { ok: true };
  });

/* ---------- Equipa de atendimento (só admin) ---------- */

export const listSupportTeam = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAgent(context as Ctx);
    return team();
  });

async function findUserIdByEmail(email: string): Promise<string | null> {
  const db = await admin();
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("Não foi possível procurar a conta.");
    const found = data.users.find(
      (u: { email?: string }) => (u.email ?? "").toLowerCase() === target,
    );
    if (found) return found.id as string;
    if (data.users.length < 1000) break;
  }
  return null;
}

export const addSupportAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ email: z.string().trim().email().max(200) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const userId = await findUserIdByEmail(data.email);
    if (!userId)
      throw new Error(
        "Não existe nenhuma conta com esse email. A pessoa tem de criar conta primeiro.",
      );
    const { error } = await (await admin()).from("support_agents").upsert(
      {
        user_id: userId,
        active: true,
        added_by: context.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error("Não foi possível adicionar à equipa.");
    return { ok: true };
  });

export const removeSupportAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const db = await admin();
    await db
      .from("support_agents")
      .update({ active: false, is_available: false, updated_at: new Date().toISOString() })
      .eq("user_id", data.userId);
    // As conversas que estavam com esta pessoa voltam para a fila.
    await db
      .from("support_threads")
      .update({
        status: "queued",
        assigned_agent_id: null,
        queued_at: new Date().toISOString(),
        ai_fallback_at: null,
      })
      .eq("status", "active")
      .eq("assigned_agent_id", data.userId);
    return { ok: true };
  });

/* ---------- Painel do atendimento ---------- */

export type SupportDashboardResult = import("@/lib/support-dashboard").SupportDashboard & {
  queueNow: number;
  activeNow: number;
  team: Array<AgentTeamMember & { conversations: number; messages: number; avgFirstReplySec: number | null }>;
  truncated: boolean;
  /** Vendas pagas por links enviados no chat (atendentes + IA) no período. */
  sales: { count: number; cents: number; aiCount: number };
};

/** Vendas do canal suporte no período (0 enquanto a migração 0045 não estiver aplicada). */
async function supportSales(db: any, fromIso: string, toIso: string) {
  const out = { count: 0, cents: 0, aiCount: 0 };
  try {
    const { data, error } = await db
      .from("mmpay_payments")
      .select("amount_cents, seller_id")
      .eq("status", "paid")
      .eq("sale_channel", "suporte")
      .gte("paid_at", fromIso)
      .lt("paid_at", toIso)
      .limit(5000);
    if (error) return out;
    for (const p of data ?? []) {
      out.count += 1;
      out.cents += p.amount_cents ?? 0;
      if (!p.seller_id) out.aiCount += 1;
    }
  } catch {
    /* sem vendas */
  }
  return out;
}

export const agentDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        fromIso: z.string().datetime(),
        toIso: z.string().datetime(),
        by: z.enum(["hour", "day"]),
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<SupportDashboardResult> => {
    await assertAgent(context as Ctx);
    const db = await admin();
    const { buildDashboard } = await import("@/lib/support-dashboard");

    // O Supabase devolve no máximo 1000 linhas por pedido: lê às páginas.
    const PAGE = 1000;
    const MAX_PAGES = 40;
    const rows: any[] = [];
    let truncated = false;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const { data: chunk, error } = await db
        .from("support_messages")
        .select("thread_id, role, created_at, sender_id")
        .gte("created_at", data.fromIso)
        .lt("created_at", data.toIso)
        .order("created_at", { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw new Error("Não foi possível carregar o painel.");
      rows.push(...(chunk ?? []));
      if ((chunk ?? []).length < PAGE) break;
      if (page === MAX_PAGES - 1) truncated = true;
    }

    const [queued, active, members, sales] = await Promise.all([
      db.from("support_threads").select("id", { count: "exact", head: true }).eq("status", "queued"),
      db.from("support_threads").select("id", { count: "exact", head: true }).eq("status", "active"),
      team(),
      supportSales(db, data.fromIso, data.toIso),
    ]);
    const dash = buildDashboard(rows, data, data.by);
    const stats = new Map(dash.agents.map((a) => [a.agentId, a]));
    // Quem respondeu no período mas já não está na equipa também aparece.
    const missing = dash.agents.filter((a) => !members.some((m) => m.userId === a.agentId));
    const store = await import("@/lib/support-store.server");
    const extraProfiles = await store.profilesById(missing.map((a) => a.agentId));
    const everyone: AgentTeamMember[] = [
      ...members,
      ...missing.map((a) => ({
        userId: a.agentId,
        name: extraProfiles.get(a.agentId)?.display_name ?? "Atendente",
        avatarUrl: extraProfiles.get(a.agentId)?.avatar_url ?? null,
        online: false,
        available: false,
      })),
    ];
    return {
      ...dash,
      queueNow: queued.count ?? 0,
      activeNow: active.count ?? 0,
      truncated,
      sales,
      team: everyone
        .map((m) => ({
          ...m,
          conversations: stats.get(m.userId)?.conversations ?? 0,
          messages: stats.get(m.userId)?.messages ?? 0,
          avgFirstReplySec: stats.get(m.userId)?.avgFirstReplySec ?? null,
        }))
        .sort(
          (x, y) =>
            Number(y.online) - Number(x.online) ||
            y.conversations - x.conversations ||
            x.name.localeCompare(y.name),
        ),
    };
  });

/** App MM Atendimento: envia uma notificação de teste para os aparelhos de quem carregou no botão. */
export const sendSupportAppTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAgent(context as Ctx);
    const { sendSupportTestPush } = await import("@/lib/support-push.server");
    return sendSupportTestPush(context.userId);
  });
