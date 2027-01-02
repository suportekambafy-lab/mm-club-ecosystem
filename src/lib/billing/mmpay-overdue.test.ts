import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, order: vi.fn(), mail: vi.fn() }));
vi.mock("@/lib/email.server", () => ({ sendEmail: db.mail }));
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
        like: (k: string, v: string) => { filters.push((r) => String(r[k]).startsWith(v.slice(0, -1))); return q; },
        order: () => q, range: () => q,
        update: (p: Record<string, any>) => { patch = p; return q; },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        insert: async (row: Record<string, any>) => { (db.tables[table] ??= []).push(row); return { error: null }; },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  },
}));

import { sendOverdueEmails } from "./mmpay-overdue-emails.server";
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

describe("emails de atraso", () => {
  const noon = new Date(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`);
  const logged = () => db.mail.mock.calls.map(([m]) => m);
  beforeEach(() => {
    db.mail.mockReset().mockImplementation(async (m) => { (db.tables.email_log ??= []).push({ kind: m.kind, ref: m.ref, status: "sent", sent_at: noon.toISOString() }); return { sent: true }; });
    db.tables.mmpay_subscriptions[0].next_charge_at = new Date(noon.getTime() - 8 * 86_400_000).toISOString();
  });
  it("avisa do bloqueio uma só vez, com o link de pagamento", async () => {
    expect(await sendOverdueEmails({ now: noon })).toMatchObject({ sent: 1 });
    expect(await sendOverdueEmails({ now: noon })).toMatchObject({ due: 0 });
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toMatchObject({ to: "Ana_S@exemplo.com", subject: "O teu acesso ao MM Club foi bloqueado", deliverInSafeMode: true });
    expect(logged()[0].text).toContain("https://mmclub.pt/cartao/");
  });
  it("não envia a quem está a pagar, a quem está em dia, de noite, nem em ensaio", async () => {
    expect(await sendOverdueEmails({ now: new Date(noon.getTime() + 11 * 3_600_000) })).toMatchObject({ sent: 0 });
    expect(await sendOverdueEmails({ now: noon, dry: true })).toMatchObject({ due: 1, sent: 0 });
    db.tables.mmpay_subscriptions[0].locked_until = ago(-1);
    expect(await sendOverdueEmails({ now: noon })).toMatchObject({ due: 0 });
    Object.assign(db.tables.mmpay_subscriptions[0], { locked_until: null, charges_count: 2, next_charge_at: ago(-20) });
    expect(await sendOverdueEmails({ now: noon })).toMatchObject({ due: 0 });
    expect(logged()).toHaveLength(0);
  });
});
