/** Leitura das taxas por período e dos ajustes por venda. Só para o servidor. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withEda, type CommissionTerms } from "./commission-terms";

/** A migração ainda não foi aplicada (falta a tabela ou uma coluna). */
export const notReady = (error: { code?: string; message?: string } | null) =>
  Boolean(
    error &&
    (["42P01", "42703", "PGRST204", "PGRST205"].includes(error.code ?? "") ||
      /does not exist|schema cache/i.test(error.message ?? "")),
  );

/** O dia em que o cliente pagou, por pagamento: decide se a venda é de fim de semana. */
export async function loadPaidAt(paymentIds: (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(paymentIds.filter((id): id is string => Boolean(id)))];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const out = new Map<string, string>();
  await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await (supabaseAdmin as any)
        .from("mmpay_payments")
        .select("id, paid_at")
        .in("id", chunk);
      if (error) throw new Error("Não foi possível carregar as comissões.");
      for (const p of data ?? []) if (p.paid_at) out.set(p.id, p.paid_at);
    }),
  );
  return out;
}

export async function loadCommissionTerms(): Promise<CommissionTerms> {
  const db = supabaseAdmin as any;
  const [rates, overrides, totals] = await Promise.all([
    db
      .from("commercial_commission_rates")
      .select("user_id, starts_on, kind, percent_bp, fixed_cents, currency")
      .order("starts_on")
      .limit(1000),
    // Os mais recentes primeiro: o Supabase devolve no máximo 1000 linhas.
    db
      .from("commercial_commission_overrides")
      .select("entry_key, user_id, source_month, pay_month, percent_bp")
      .order("source_month", { ascending: false })
      .limit(1000),
    db
      .from("commercial_total_commissions")
      .select("user_id, starts_on, percent_bp")
      // Sem autor: posta por um ficheiro SQL em nome do Pablo. São os mesmos 20% da EDA (Victor, 22/12/2026).
      .not("created_by", "is", null)
      .order("starts_on")
      .limit(1000),
  ]);
  const failed = rates.error ?? overrides.error;
  if ((failed && !notReady(failed)) || (totals.error && !notReady(totals.error)))
    throw new Error("Não foi possível carregar as comissões.");
  if (failed)
    return { ready: false, periods: [], overrides: [], totals: withEda([]), totalsReady: false };
  return {
    ready: true,
    totalsReady: !totals.error,
    totals: withEda(
      (totals.data ?? []).map((t: any) => ({
        userId: t.user_id,
        startsOn: t.starts_on,
        percentBp: t.percent_bp,
      })),
    ),
    periods: rates.data.map((r: any) => ({
      userId: r.user_id,
      startsOn: r.starts_on,
      rule: {
        kind: r.kind,
        percentBp: r.percent_bp,
        fixedCents: r.fixed_cents === null ? null : Number(r.fixed_cents),
        currency: r.currency,
      },
    })),
    overrides: overrides.data.map((o: any) => ({
      entryKey: o.entry_key,
      userId: o.user_id,
      sourceMonth: o.source_month,
      payMonth: o.pay_month,
      percentBp: o.percent_bp,
    })),
  };
}
