import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { summarizeSales, type OwnSale } from "./sales-rules";

const COLS = "id, nome, sale_amount_cents, sale_closed_at, sale_closed_by, call_scheduled_by, sale_commission_cents, sale_commission_currency, sdr_commission_cents, sdr_commission_currency";

/** As minhas vendas: como closer (fechei) e como SDR (marquei a call de um lead que fechou), com a comissão na minha moeda. */
export const listMySales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { stopwatch } = await import("@/lib/perf.server");
    const sw = stopwatch("listMySales");
    const { data: allowed, error: permissionError } = await sw.time("permission", context.supabase.rpc("has_commercial_access", { _user_id: context.userId }));
    if (permissionError || !allowed) throw new Error("Sem permissão para consultar vendas.");
    const { loadInstallmentCharges, loadCommissionRules } = await import("./installment-commissions.server");
    const { installmentCommissions } = await import("./installment-commission-rules");
    // Os leads e as prestações não dependem uns dos outros: carregam ao mesmo tempo.
    const loadRows = async () => {
      const rows: any[] = [];
      const batchSize = 500;
      for (let offset = 0; ; offset += batchSize) {
        const { data, error } = await sw.time("leads", context.supabase.from("leads")
          .select(COLS)
          .eq("status", "fechou").or(`sale_closed_by.eq.${context.userId},call_scheduled_by.eq.${context.userId}`)
          .order("sale_closed_at", { ascending: false }).order("id")
          .range(offset, offset + batchSize - 1));
        if (error) throw new Error("Não foi possível consultar as tuas vendas.");
        rows.push(...(data ?? []));
        if (!data || data.length < batchSize) break;
      }
      return rows;
    };
    const { loadCommissionTerms } = await import("./commission-terms.server");
    const { commissionWith, liveRule, overrideFor } = await import("./commission-terms");
    const [rows, charges, commission, terms] = await Promise.all([
      loadRows(),
      sw.time("charges", loadInstallmentCharges("2020-01-01T00:00:00.000Z", new Date(Date.now() + 86_400_000).toISOString())),
      sw.time("rules", loadCommissionRules()),
      sw.time("terms", loadCommissionTerms()),
    ]);
    sw.done();
    // Mesmas contas do Financeiro: a taxa que valia no dia da venda e o ajuste dessa venda, se houver.
    const own = (key: string, at: string | null, baseCents: number | null, cents: number | null, currency: string | null, rateAt = at) => {
      const c = rateAt ? commissionWith({ userId: context.userId, at: rateAt, baseCents, recorded: { cents, currency }, override: overrideFor(terms.overrides, key, context.userId) }, terms.periods, commission.eurBrlRate) : { cents, currency };
      return { commission_cents: c.cents, commission_currency: c.currency };
    };
    const sales: OwnSale[] = rows.flatMap((r): OwnSale[] => {
      if (r.sale_closed_by === context.userId) return [{ id: r.id, nome: r.nome, sale_amount_cents: r.sale_amount_cents, sale_closed_at: r.sale_closed_at, role: "closer", ...own(`lead-${r.id}-closer`, r.sale_closed_at, r.sale_amount_cents, r.sale_commission_cents, r.sale_commission_currency) }];
      if (r.call_scheduled_by === context.userId) return [{ id: r.id, nome: r.nome, sale_amount_cents: r.sale_amount_cents, sale_closed_at: r.sale_closed_at, role: "sdr", ...own(`lead-${r.id}-sdr`, r.sale_closed_at, r.sale_amount_cents, r.sdr_commission_cents, r.sdr_commission_currency) }];
      return [];
    });
    // Prestações pagas depois da primeira, das vendas em que fui closer ou SDR (só as minhas saem do servidor).
    const mine = installmentCommissions(charges, (id, at) => liveRule(terms.periods, commission.rules, id, at), commission.eurBrlRate).filter(c => c.personId === context.userId);
    const installments: OwnSale[] = mine.map(c => ({ id: `prestacao-${c.chargeId}`, nome: c.buyer, sale_amount_cents: c.chargeCents, sale_closed_at: c.at, role: c.role, ...own(`charge-${c.chargeId}-${c.role}`, c.at, c.chargeCents, c.cents, c.currency, c.rateAt), installment: c.cycle }));
    const all = [...sales, ...installments].sort((a, b) => (b.sale_closed_at ?? "").localeCompare(a.sale_closed_at ?? ""));
    return { sales: all, totals: summarizeSales(all) };
  });
