import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, charge: vi.fn() }));
vi.mock("./viva.server", () => ({ chargeVivaRecurring: db.charge }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: ((r: Row) => boolean)[] = [];
      let patch: Row | null = null;
      const run = () => {
        const rows = (db.tables[table] ??= []).filter((r) => filters.every((f) => f(r)));
        if (patch) rows.forEach((r) => Object.assign(r, patch));
        return { data: rows.map((r) => ({ ...r })), error: null };
      };
      const q: any = {
        select: () => q, order: () => q, limit: () => q,
        single: async () => ({ data: q.row, error: null }),
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q; },
        or: () => { filters.push((r) => !r.locked_until || r.locked_until < new Date().toISOString()); return q; },
        update: (p: Row) => { patch = p; return q; },
        insert: (row: Row) => { q.row = { id: `c${db.tables[table].length}`, ...row }; db.tables[table].push(q.row); return q; },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  },
}));

import { changeSubscriptionPlan, chargeSubscriptionNow } from "./mmpay-subscriptions.server";
import { installmentsLabel, replanInstallments } from "@/lib/mmpay/subscription-rules";

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const later = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date(Date.now() + 20 * 86_400_000));
const sub = () => db.tables.mmpay_subscriptions[0];
const change = (over: Row = {}) => changeSubscriptionPlan({ id: "s", installments: 3, firstDate: later, expected: { chargesCount: 1, leftCents: 83100 }, ...over } as never);

beforeEach(() => {
  db.charge.mockReset().mockImplementation(async () => ({ ok: true, transactionId: "tx" }));
  db.tables = {
    mmpay_subscriptions: [{ id: "s", product_title: "MM Club", amount_cents: 16600, billing_interval: "month", billing_interval_count: 1, total_cycles: 6, total_amount_cents: 99700, installment_schedule_cents: null, charges_count: 1, failed_attempts: 2, status: "past_due", next_charge_at: null, viva_initial_transaction_id: "cartao", locked_until: null }],
    mmpay_subscription_charges: [{ id: "c0", subscription_id: "s", cycle_number: 1, attempt: 1, amount_cents: 16600, status: "paid" }, { id: "c1", subscription_id: "s", cycle_number: 2, attempt: 1, amount_cents: 16620, status: "failed" }],
  };
});

describe("alterar o plano a meio", () => {
  it("166 € pagos de 997 €: o resto em 3x de 277 €, sem mudar o total nem o cartão", async () => {
    await change();
    expect(sub()).toMatchObject({ total_cycles: 4, total_amount_cents: 99700, installment_schedule_cents: [16600, 27700, 27700, 27700], amount_cents: 27700, charges_count: 1, status: "active", failed_attempts: 0, viva_initial_transaction_id: "cartao", locked_until: null });
    expect(sub().next_charge_at.slice(0, 10)).toBe(later);
    expect(db.charge).not.toHaveBeenCalled();
  });
  it("depois cobra exatamente o que falta e fica concluída", async () => {
    await change();
    for (let i = 0; i < 3; i++) await chargeSubscriptionNow("s");
    expect(db.charge.mock.calls.map((c) => c[0].amountCents)).toEqual([27700, 27700, 27700]);
    expect(sub().status).toBe("completed");
    await expect(chargeSubscriptionNow("s")).rejects.toThrow();
  });
  it("pode ser alterado outra vez, só com o que falta", async () => {
    await change();
    await chargeSubscriptionNow("s");
    await change({ installments: 1, expected: { chargesCount: 2, leftCents: 55400 } });
    expect(sub().installment_schedule_cents).toEqual([16600, 27700, 55400]);
  });
  it("com data de hoje fica já por pagar, para o link cobrar", async () => {
    await change({ firstDate: today });
    expect(new Date(sub().next_charge_at).getTime()).toBeLessThanOrEqual(Date.now());
  });
  it("não altera nada se houver pagamento em curso, novo, ou histórico incoerente", async () => {
    const before = { ...sub() };
    const same = () => { const { updated_at: _u, ...now } = sub(); expect(now).toEqual(before); };
    await expect(change({ expected: { chargesCount: 0, leftCents: 99700 } })).rejects.toThrow("Entrou um pagamento"); same();
    db.tables.mmpay_subscription_charges[1].status = "processing";
    await expect(change()).rejects.toThrow("a ser cobrada"); same();
    db.tables.mmpay_subscription_charges = [];
    await expect(change()).rejects.toThrow("histórico"); same();
    await expect(change({ firstDate: "2020-01-01" })).rejects.toThrow("passado"); same();
    sub().locked_until = "2099-01-01T00:00:00.000Z";
    await expect(change()).rejects.toThrow("está a pagar");
    expect(sub().locked_until).toBe("2099-01-01T00:00:00.000Z");
  });
  it("recusa planos sem fim e já cancelados", async () => {
    sub().total_cycles = null;
    await expect(change()).rejects.toThrow("fim definido");
    sub().status = "cancelled";
    await expect(change()).rejects.toThrow("não está ativa");
  });
});

it("a soma bate sempre certo, mesmo com cêntimos", () => {
  const { schedule, rest } = replanInstallments(99700, [16600], 7);
  expect(schedule.reduce((a, b) => a + b, 0)).toBe(99700);
  expect(installmentsLabel(rest, String)).toContain("7x de cerca de");
  expect(() => replanInstallments(100, [], 2)).toThrow("1 €");
  expect(() => replanInstallments(100, [100], 2)).toThrow("nada por pagar");
});
