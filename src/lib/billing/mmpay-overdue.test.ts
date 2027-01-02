import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, order: vi.fn() }));
vi.mock("./viva.server", () => ({ createVivaOrder: db.order, createVivaCardVerification: vi.fn(), vivaCardVerificationReady: () => true }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: ((r: Record<string, any>) => boolean)[] = [];
      let patch: Record<string, any> | null = null;
      const run = () => {
        const rows = (db.tables[table] ??= []).filter((r) => filters.every((f) => f(r)));
        if (patch) rows.forEach((r) => Object.assign(r, patch));
        return { data: rows.map((r) => ({ ...r })), error: null };
      };
      const q: any = {
        select: () => q, limit: () => q,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q; },
        ilike: (k: string, v: string) => { filters.push((r) => r[k].toLowerCase() === v.replace(/\\(.)/g, "$1").toLowerCase()); return q; },
        update: (p: Record<string, any>) => { patch = p; return q; },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        insert: async (row: Record<string, any>) => { (db.tables[table] ??= []).push(row); return { error: null }; },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  },
}));

import { getOverdueBlock, startOverduePayment } from "./mmpay-overdue.server";

const ID = "3f2b8c1e-7a4d-4c55-9b1e-0a1b2c3d4e5f";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "segredo-de-teste";
  db.order.mockReset().mockResolvedValue({ orderCode: "9", checkoutUrl: "https://viva.test/pagar" });
  db.tables = {
    mmpay_subscriptions: [{ id: ID, product_title: "MM CLUB", customer_email: "Ana_S@exemplo.com", customer_name: "Ana Silva", customer_phone: null, amount_cents: 3234, currency: "EUR", billing_interval: "month", billing_interval_count: 1, total_cycles: 3, total_amount_cents: 9700, installment_schedule_cents: null, charges_count: 1, status: "active", next_charge_at: ago(8), last_charge_at: ago(38), viva_initial_order_code: "111", viva_initial_transaction_id: "tx" }],
    mmpay_subscription_charges: [{ subscription_id: ID, cycle_number: 2, status: "failed", created_at: ago(2) }],
  };
});

describe("aluno com prestação em atraso", () => {
  it("fica bloqueado e paga o valor exato dessa prestação", async () => {
    expect(await getOverdueBlock("ana_s@exemplo.com")).toMatchObject({ firstName: "Ana", cycle: 2, totalCycles: 3, amountCents: 3233 });
    expect(await startOverduePayment("ana_s@exemplo.com", 3233)).toEqual({ checkoutUrl: "https://viva.test/pagar" });
    expect(db.order).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 3233, allowRecurring: true }));
  });
  it("volta a entrar assim que a prestação fica paga", async () => {
    Object.assign(db.tables.mmpay_subscriptions[0], { charges_count: 2, next_charge_at: ago(-22) });
    expect(await getOverdueBlock("ana_s@exemplo.com")).toBeNull();
    await expect(startOverduePayment("ana_s@exemplo.com", 3233)).rejects.toThrow("Já não tens");
    expect(db.order).not.toHaveBeenCalled();
  });
  it("não bloqueia outro aluno", async () => expect(await getOverdueBlock("anaXs@exemplo.com")).toBeNull());
});
