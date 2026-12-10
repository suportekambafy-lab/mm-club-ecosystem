import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isCommercial, totalsByOrigin } from "./commercial-scope-rules";

/**
 * Painel /webinar (pedido do victor, 10/12/2026): todas as vendas pagas que NÃO são do Comercial
 * (links MMpay diretos, lives, Stripe externo, suporte e prestações). O /comercial fica só com as
 * vendas do Comercial. Só o super admin.
 */
export const webinarSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fromIso: z.string().datetime(), toIso: z.string().datetime() }).parse(d))
  .handler(async ({ context, data: range }) => {
    const { assertCommercialSuperAdmin } = await import("./super-admin");
    await assertCommercialSuperAdmin(context);
    const { bucketByDay, previousRange } = await import("./dashboard-rules");
    const { loadSales } = await import("./commercial-sales.server");
    const prev = previousRange(range);
    const outside = (rows: Awaited<ReturnType<typeof loadSales>>) => rows.filter(r => !isCommercial(r.origin));
    const [cur, before] = await Promise.all([loadSales(range.fromIso, range.toIso).then(outside), loadSales(prev.fromIso, prev.toIso).then(outside)]);
    const t = totalsByOrigin(cur);
    const sum = (rows: { cents: number }[]) => rows.reduce((s, r) => s + r.cents, 0);
    return {
      days: bucketByDay(cur.map(r => ({ at: r.at, cents: r.cents })), range.fromIso, range.toIso),
      totalCents: t.outsideCents, sales: t.outsideCount,
      byOrigin: { direta: t.direta, suporte: t.suporte, prestacao: t.prestacao },
      previous: { totalCents: sum(before), sales: before.length },
      list: cur.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300)
        .map(r => ({ id: r.id, kind: r.kind, at: r.at, cents: r.cents, origin: r.origin, buyer: r.buyer, email: r.email, product: r.product })),
    };
  });
