/**
 * Quem vê que leads no Comercial (pedido do victor, 09/12/2026):
 * - super admin: todos, com valores e comissões;
 * - SDR: leads ainda sem responsável e os que ele assumiu ou marcou;
 * - closer (e outros admins): só os leads atribuídos a ele. O closer "puro" (sem SDR/admin) só vê os leads com
 *   call marcada para ele, ou vendas que fechou (victor, 15/12/2026).
 * Fora do super admin, valores de venda e comissões só seguem quando a venda é da própria pessoa.
 */
type LeadLike = {
  responsavel_id?: string | null;
  call_booked_at?: string | null;
  call_scheduled_by?: string | null;
  sale_closed_by?: string | null;
  sale_amount_cents?: number | null;
  sale_commission_cents?: number | null;
  sale_commission_currency?: string | null;
  sdr_commission_cents?: number | null;
  sdr_commission_currency?: string | null;
};

export function visibleLeadsFor<T extends LeadLike>(leads: T[], who: { userId: string; roles: string[]; superAdmin: boolean }): { leads: T[]; closerOnly: boolean } {
  if (who.superAdmin) return { leads, closerOnly: false };
  const me = who.userId;
  const isSdr = who.roles.includes("sdr");
  const pureCloser = who.roles.includes("closer") && !isSdr && !who.roles.includes("admin");
  const mine = (l: T) => l.responsavel_id === me || l.call_scheduled_by === me || l.sale_closed_by === me;
  const callForMe = (l: T) => (l.responsavel_id === me && !!l.call_booked_at) || l.sale_closed_by === me;
  const rows = leads.filter(l => pureCloser ? callForMe(l) : mine(l) || (isSdr && !l.responsavel_id));
  return {
    closerOnly: !isSdr,
    leads: rows.map(l => ({
      ...l,
      sale_amount_cents: mine(l) ? l.sale_amount_cents ?? null : null,
      sale_commission_cents: l.sale_closed_by === me ? l.sale_commission_cents ?? null : null,
      sale_commission_currency: l.sale_closed_by === me ? l.sale_commission_currency ?? null : null,
      sdr_commission_cents: l.call_scheduled_by === me ? l.sdr_commission_cents ?? null : null,
      sdr_commission_currency: l.call_scheduled_by === me ? l.sdr_commission_currency ?? null : null,
    })),
  };
}
