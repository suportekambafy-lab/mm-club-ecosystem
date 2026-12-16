/**
 * Reservas do workshop com presença e pagamento. Uma só leitura para a página do admin (/webinar/workshop)
 * e para a lista de chamadas do suporte (/comercial/workshop), para "Participou" e "Pagou" baterem nas duas.
 */
export type WorkshopReservationRow = {
  id: string; full_name: string; email: string; phone: string; session_date: string; session_time: string;
  goal: string | null; utm_source: string | null; utm_campaign: string | null; created_at: string;
  attended_at?: string | null; paid_at: string | null; paid_cents: number | null;
};

export async function loadWorkshopReservations(db: any, sessionDate: string | null): Promise<{ rows: WorkshopReservationRow[]; error: { message?: string } | null }> {
  const baseCols = "id, full_name, email, phone, session_date, session_time, goal, utm_source, utm_campaign, created_at";
  const listRows = (cols: string) => {
    let q = db.from("workshop_reservations").select(cols).order("created_at", { ascending: false }).limit(500);
    if (sessionDate) q = q.eq("session_date", sessionDate);
    return q;
  };
  // attended_at vem da migração 0050; sem ela a lista continua a funcionar, só sem o badge.
  let rows = await listRows(`${baseCols}, attended_at`);
  if (rows.error && /attended_at/i.test(rows.error.message ?? "")) rows = await listRows(baseCols);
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
  return {
    rows: ((rows.data ?? []) as Array<{ id: string }>).map((r) => ({ ...r, paid_at: paidBy.get(r.id)?.at ?? null, paid_cents: paidBy.get(r.id)?.cents ?? null })) as WorkshopReservationRow[],
    error: rows.error ?? null,
  };
}
