import { beforeEach, describe, expect, it, vi } from "vitest";

const tables: Record<string, any[]> = {};

/** Imitação mínima do cliente Supabase: só os filtros usados por loadSales e loadInstallmentCharges. */
function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  const q: any = {
    select: () => q,
    order: () => q,
    limit: () => q,
    or: () => ((rows = []), q),
    eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
    neq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] !== v)), q),
    not: (k: string) => ((rows = rows.filter((r) => r[k] != null)), q),
    gt: (k: string, v: any) => ((rows = rows.filter((r) => r[k] > v)), q),
    gte: (k: string, v: any) => ((rows = rows.filter((r) => r[k] >= v)), q),
    lt: (k: string, v: any) => ((rows = rows.filter((r) => r[k] < v)), q),
    like: (k: string, v: string) => ((rows = rows.filter((r) => String(k.split(".").reduce((o: any, p) => o?.[p], r) ?? "").startsWith(v.replace("%", "")))), q),
    in: (k: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[k]))), q),
    range: (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q),
    then: (ok: any, no: any) => Promise.resolve({ data: rows, error: null }).then(ok, no),
  };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: query } }));

const { commercialRevenue, loadAllSales } = await import("./commercial-month.server");

const JAN = ["2027-01-01T00:00:00.000Z", "2027-02-01T00:00:00.000Z"] as const;
const FEB = ["2027-02-01T00:00:00.000Z", "2027-03-01T00:00:00.000Z"] as const;
const total = (rows: { cents: number }[]) => rows.reduce((t, r) => t + r.cents, 0);

/** Uma venda de 997 € em 3 vezes feita a 1 de janeiro, com a 2.ª prestação paga a 1 de fevereiro. */
function seed(channel: "direta" | "closer", plan: Record<string, unknown> = {}) {
  const sub = {
    id: "s1", viva_initial_order_code: "111", customer_email: "ana@x.pt", customer_name: "Ana", product_title: "MM Club", started_at: "2027-01-01T20:00:00.000Z",
    amount_cents: 33234, total_amount_cents: 99700, total_cycles: 3, installment_schedule_cents: [33234, 33233, 33233], status: "active", ...plan,
  };
  tables.mmpay_payments = [{ id: "p1", status: "paid", amount_cents: 33234, paid_at: "2027-01-01T20:00:00.000Z", name: "Ana", email: "ana@x.pt", sale_channel: channel, seller_id: null, lead_id: null, stripe_session_id: "vvo_111", mmpay_links: { title: "MM Club" } }];
  tables.mmpay_subscriptions = [sub];
  tables.mmpay_subscription_charges = [{ id: "c2", status: "paid", cycle_number: 2, amount_cents: 33233, finished_at: "2027-02-01T20:00:00.000Z", subscription_id: "s1", mmpay_subscriptions: sub }];
  tables.leads = [];
}

describe("bruto e líquido de uma venda em prestações (Victor, 01/01/2027)", () => {
  beforeEach(() => { for (const k of Object.keys(tables)) delete tables[k]; });

  for (const channel of ["direta", "closer"] as const) {
    it(`${channel}: 997 € no bruto do mês da venda; a prestação seguinte só soma no líquido`, async () => {
      seed(channel);
      const jan = await loadAllSales(...JAN);
      expect(total(jan.gross)).toBe(99700);
      expect(total(jan.net)).toBe(33234);
      const feb = await loadAllSales(...FEB);
      expect(total(feb.gross)).toBe(0);
      expect(total(feb.net)).toBe(33233);
      expect(feb.rows.filter((r) => r.kind !== "charge")).toHaveLength(0);
    });
  }

  it("a meta do Comercial conta o valor total e não repete a prestação no mês seguinte", async () => {
    seed("closer");
    expect(await commercialRevenue(...JAN)).toEqual({ revenueCents: 99700, sales: 1 });
    expect(await commercialRevenue(...FEB)).toEqual({ revenueCents: 0, sales: 0 });
  });

  it("transferência registada no /webinar: conta no Webinar e nunca no Comercial", async () => {
    const sub = { id: "s2", viva_initial_order_code: "manual-webinar-x", customer_email: "bia@x.pt", customer_name: "Bia", product_title: "MM Club", started_at: "2027-01-02T12:00:00.000Z", amount_cents: 14850, total_amount_cents: 29700, total_cycles: 2, installment_schedule_cents: null, status: "active" };
    const charge = (n: number, at: string) => ({ id: `w${n}`, status: "paid", cycle_number: n, amount_cents: 14850, finished_at: at, subscription_id: "s2", mmpay_subscriptions: sub });
    tables.mmpay_subscriptions = [sub];
    tables.mmpay_subscription_charges = [charge(1, "2027-01-02T12:00:00.000Z"), charge(2, "2027-02-02T12:00:00.000Z")];
    tables.leads = [];
    const jan = await loadAllSales(...JAN);
    expect(jan.rows).toHaveLength(1);
    expect(jan.rows[0]).toMatchObject({ kind: "transfer", origin: "direta", buyer: "Bia", plan: { paid: 2, cycles: 2 } });
    expect([total(jan.gross), total(jan.net)]).toEqual([29700, 14850]);
    const feb = await loadAllSales(...FEB);
    expect([total(feb.gross), total(feb.net)]).toEqual([0, 14850]);
    expect(await commercialRevenue(...JAN)).toEqual({ revenueCents: 0, sales: 0 });
  });

  it("assinatura sem fim definido: cada cobrança conta no bruto e no líquido do seu mês", async () => {
    for (const channel of ["direta", "closer"] as const) {
      seed(channel, { total_amount_cents: null, total_cycles: null, installment_schedule_cents: null });
      const feb = await loadAllSales(...FEB);
      expect(total(feb.gross)).toBe(33233);
      expect(total(feb.net)).toBe(33233);
    }
  });
});
