import { hasWebinarClaims, isActiveSupportAgent } from "./super-admin";

type Ctx = { supabase: any; userId: string; claims?: unknown };
export type AccessMonths = 0 | 1 | 3 | 6 | 12;

/** Fim do acesso: meses de calendário a partir de agora (como make_interval na base de dados); 0 = sem fim. */
export function accessExpiry(months: AccessMonths, now: Date = new Date()): string | null {
  if (months === 0) return null;
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 1, now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds(), now.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return target.toISOString();
}

/**
 * "Dar acesso" ao MM Club. Primeiro a função da base de dados (grant_commercial_club_access), que é o caminho
 * de sempre para quem tem cargo no Comercial. Quem só tem o cargo Webinar ou só é do suporte é recusado pela base (ela só conhece
 * os cargos do Comercial); como o servidor já confirmou o cargo, repete aqui exatamente os mesmos passos com a
 * chave de serviço: mesmas funcionalidades, mesmo registo em admin_action_log.
 */
export async function grantClubAccess(ctx: Ctx, userId: string, months: AccessMonths, reason: string): Promise<{ expiresAt: string | null }> {
  const rpc = await ctx.supabase.rpc("grant_commercial_club_access", { _user_id: userId, _months: months, _reason: reason });
  if (!rpc.error) return { expiresAt: (rpc.data as string | null) ?? null };
  if (!hasWebinarClaims(ctx.claims) && !(await isActiveSupportAgent(ctx.userId))) throw new Error("grant_refused");
  const text = reason.trim();
  if (![0, 1, 3, 6, 12].includes(months) || text.length < 3 || reason.length > 500) throw new Error("grant_invalid");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: profile } = await db.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!profile) throw new Error("grant_member_not_found");
  const { data: feats, error } = await db.from("catalog_product_features").select("feature_key, quota, product_id, product:catalog_products!inner(kind)").eq("product.kind", "subscription");
  if (error) throw new Error("grant_features_unreadable");
  const rows = (feats ?? []) as { feature_key: string; quota: number | null; product_id: string }[];
  // Só os produtos de assinatura que dão a academia, como na função da base de dados.
  const clubProducts = new Set(rows.filter(f => f.feature_key === "academy.access").map(f => f.product_id));
  const quota = new Map<string, number | null>();
  for (const f of rows) {
    if (!clubProducts.has(f.product_id)) continue;
    const prev = quota.get(f.feature_key);
    quota.set(f.feature_key, f.quota == null ? (prev ?? null) : Math.max(prev ?? f.quota, f.quota));
  }
  if (!quota.size) throw new Error("grant_no_features");
  const expiresAt = accessExpiry(months);
  const sourceId = crypto.randomUUID();
  const metadata = { actor_id: ctx.userId, reason: text, months, lifetime: months === 0, origin: "commercial" };
  const ins = await db.from("entitlement_grants").insert([...quota].map(([feature_key, q]) => ({ user_id: userId, feature_key, source: "manual", source_id: sourceId, quota: q, expires_at: expiresAt, metadata })));
  if (ins.error) { console.error("[club-access] inserir", ins.error.code); throw new Error("grant_insert_failed"); }
  const log = await db.from("admin_action_log").insert({ actor_id: ctx.userId, action: "commercial.grant_access", entity_type: "user", entity_id: userId, after: { source_id: sourceId, expires_at: expiresAt, months, lifetime: months === 0, reason: text } });
  if (log.error) console.error("[club-access] registo", log.error.code);
  return { expiresAt };
}
