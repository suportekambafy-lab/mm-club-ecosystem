import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, order: vi.fn(), verify: vi.fn(), status: vi.fn(), charge: vi.fn(), ready: true }));
vi.mock("./mmpay-subscriptions.server", () => ({ chargeSubscriptionNow: db.charge, activateSubscriptionFromFirstPayment: vi.fn() }));
vi.mock("./viva.server", () => ({ createVivaOrder: db.order, createVivaCardVerification: db.verify, getVivaOrderStatus: db.status, vivaCardVerificationReady: () => db.ready }));
vi.mock("./catalog.server", () => ({ getPriceById: async () => null }));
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
        select: () => q, limit: () => q,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
        neq: (k: string, v: unknown) => { filters.push((r) => r[k] !== v); return q; },
        lt: (k: string, v: number) => { filters.push((r) => r[k] < v); return q; },
        update: (p: Row) => { patch = p; return q; },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        insert: async (row: Row) => {
          const rows = (db.tables[table] ??= []);
          if (table === "mmpay_subscription_charges" && rows.some((r) => r.cycle_number === row.cycle_number && r.status !== "failed")) return { error: { code: "23505", message: "dup" } };
          rows.push({ ...row });
          return { error: null };
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  },
}));

import { createCardLink, createCardToken, getCardLink, readCardToken, settleCardOrder, startCardUpdate } from "./mmpay-card-link.server";
import { resolveVivaReturn, settleVivaOrder } from "./mmpay.server";

const ID = "3f2b8c1e-7a4d-4c55-9b1e-0a1b2c3d4e5f";
const ORDER = "9486002723466153";
const future = "2099-01-15T12:00:00.000Z";
const sub = () => db.tables.mmpay_subscriptions[0];
const charges = () => db.tables.mmpay_subscription_charges;
const paid = (amountCents: number, tx = "tx-novo", reference: string | null = `mmcard:${ID}`) => db.status.mockResolvedValue({ paid: true, amountCents, method: "card", transactionId: tx, reference });

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "segredo-de-teste";
  db.ready = true;
  db.tables = {
    mmpay_subscriptions: [{ id: ID, product_title: "MM Club", customer_email: "ana@exemplo.com", customer_name: "Ana Silva", customer_phone: "+351912345678", amount_cents: 10000, currency: "EUR", billing_interval: "month", billing_interval_count: 1, total_cycles: 3, total_amount_cents: 30000, installment_schedule_cents: null, charges_count: 1, failed_attempts: 0, status: "active", next_charge_at: future, viva_initial_order_code: "111", viva_initial_transaction_id: "tx-antigo" }],
    mmpay_subscription_charges: [{ subscription_id: ID, cycle_number: 1, attempt: 1, status: "paid", viva_order_code: "111" }],
  };
  db.order.mockReset().mockResolvedValue({ orderCode: ORDER, checkoutUrl: "https://viva.test/pagar" });
  db.verify.mockReset().mockResolvedValue({ orderCode: ORDER, checkoutUrl: "https://viva.test/verificar" });
  db.status.mockReset();
  db.charge.mockReset();
});

describe("código do link", () => {
  it("volta à mesma assinatura e recusa alterados e fora de prazo", () => {
    const t = createCardToken(ID);
    expect(readCardToken(t)).toBe(ID);
    expect(readCardToken(t.replace(/^./, (c) => (c === "3" ? "4" : "3")))).toBeNull();
    expect(readCardToken(t, Date.now() + 8 * 86_400_000)).toBeNull();
    expect(readCardToken("concluido")).toBeNull();
  });
});

describe("abrir a troca", () => {
  it("sem atraso só verifica o cartão, sem cobrar", async () => {
    const link = await createCardLink(ID);
    expect(link).toMatchObject({ mode: "verify" });
    expect(link.message).toContain(link.url);
    await startCardUpdate(link.url.split("/cartao/")[1], { mode: "verify", amountCents: 10000 });
    expect(db.verify).toHaveBeenCalledOnce();
    expect(db.order).not.toHaveBeenCalled();
    expect(sub().viva_initial_transaction_id).toBe("tx-antigo");
  });
  it("em atraso cobra a prestação e segura a cobrança no cartão antigo", async () => {
    Object.assign(sub(), { status: "past_due", next_charge_at: null });
    await startCardUpdate(createCardToken(ID), { mode: "pay", amountCents: 10000 });
    expect(db.order).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 10000, allowRecurring: true, reference: `mmcard:${ID}` }));
    expect(new Date(sub().locked_until).getTime()).toBeGreaterThan(Date.now());
  });
  it("não cobra se o cliente viu 0 € e a prestação venceu entretanto", async () => {
    sub().status = "past_due";
    await expect(startCardUpdate(createCardToken(ID), { mode: "verify", amountCents: 10000 })).rejects.toThrow(/mudou entretanto/);
    expect(db.order).not.toHaveBeenCalled();
  });
  it("não cobra enquanto o cartão antigo está a ser cobrado", async () => {
    sub().status = "past_due";
    charges().push({ subscription_id: ID, cycle_number: 2, attempt: 1, status: "processing" });
    await expect(startCardUpdate(createCardToken(ID), { mode: "pay", amountCents: 10000 })).rejects.toThrow(/a ser cobrada/);
  });
  it("não há link para canceladas nem para as adicionadas à mão, e avisa se faltarem as chaves", async () => {
    db.ready = false;
    await expect(createCardLink(ID)).rejects.toThrow(/Client ID/);
    sub().status = "cancelled";
    expect(await getCardLink(createCardToken(ID))).toEqual({ found: false });
    Object.assign(sub(), { status: "active", viva_initial_order_code: "manual-x" });
    await expect(createCardLink(ID)).rejects.toThrow(/à mão/);
  });
});

describe("confirmação da Viva", () => {
  it("verificação: troca o cartão sem mexer nas prestações", async () => {
    paid(0);
    await settleVivaOrder(ORDER);
    expect(sub()).toMatchObject({ viva_initial_transaction_id: "tx-novo", charges_count: 1, next_charge_at: future });
    expect(charges()).toHaveLength(1);
  });
  it("prestação paga: conta uma só vez, mesmo com webhook e regresso", async () => {
    Object.assign(sub(), { status: "past_due", next_charge_at: "2026-12-01T12:00:00.000Z", failed_attempts: 2 });
    charges().push({ subscription_id: ID, cycle_number: 2, attempt: 1, status: "failed" });
    paid(10000);
    const input = { subscriptionId: ID, orderCode: ORDER, transactionId: "tx-novo", amountCents: 10000 };
    await Promise.all([settleCardOrder(input), settleCardOrder(input)]);
    await settleVivaOrder(ORDER);
    expect(charges().filter((c) => c.status === "paid")).toHaveLength(2);
    expect(sub()).toMatchObject({ status: "active", charges_count: 2, failed_attempts: 0, locked_until: null, next_charge_at: "2027-01-01T12:00:00.000Z", viva_initial_transaction_id: "tx-novo" });
  });
  it("um aviso antigo repetido não repõe o cartão anterior", async () => {
    paid(0, "tx-a");
    await settleVivaOrder(ORDER);
    paid(0, "tx-b");
    await settleVivaOrder("9486002723466154");
    paid(0, "tx-a");
    await settleVivaOrder(ORDER);
    expect(sub().viva_initial_transaction_id).toBe("tx-b");
  });
  it("cancelada a meio: regista o dinheiro mas não reativa", async () => {
    Object.assign(sub(), { status: "cancelled", next_charge_at: null });
    paid(10000);
    await settleVivaOrder(ORDER);
    expect(sub().status).toBe("cancelled");
    expect(charges()).toHaveLength(2);
  });
  it("regresso do cliente: encontra a ordem pelo registo e mostra o resultado", async () => {
    await startCardUpdate(createCardToken(ID), { mode: "verify", amountCents: 10000 });
    db.status.mockResolvedValue({ paid: false, amountCents: null, method: null, transactionId: null, reference: null });
    expect(await resolveVivaReturn(ORDER)).toEqual({ code: null, redirect: "/cartao/por-confirmar" });
    expect(sub().viva_initial_transaction_id).toBe("tx-antigo");
    paid(0, "tx-novo", null);
    expect(await resolveVivaReturn(ORDER)).toEqual({ code: null, redirect: "/cartao/concluido" });
    expect(sub().viva_initial_transaction_id).toBe("tx-novo");
  });
  it("uma ordem desconhecida não é uma troca de cartão", async () => {
    expect(await resolveVivaReturn("12345678")).toEqual({ code: null });
  });
});

describe("várias prestações em atraso", () => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const late = (days: number) => Object.assign(sub(), { total_cycles: 4, total_amount_cents: 40000, next_charge_at: daysAgo(days) });
  const payCharge = () => db.charge.mockImplementation(async () => { const s = sub(); s.charges_count++; const d = new Date(s.next_charge_at); d.setUTCMonth(d.getUTCMonth() + 1); s.next_charge_at = d.toISOString(); });
  const pay = async () => { await startCardUpdate(createCardToken(ID), { mode: "pay", amountCents: 10000 }); paid(10000); await settleVivaOrder(ORDER); };

  it("mostra e cobra logo as outras vencidas no cartão novo", async () => {
    late(70); payCharge();
    expect(await getCardLink(createCardToken(ID))).toMatchObject({ amountCents: 10000, alsoOverdue: [10000, 10000] });
    await pay();
    expect(db.charge).toHaveBeenCalledTimes(2);
    expect(sub()).toMatchObject({ charges_count: 4, viva_initial_transaction_id: "tx-novo" });
    await settleVivaOrder(ORDER);
    expect(db.charge).toHaveBeenCalledTimes(2);
  });
  it("com uma só em atraso não cobra mais nada", async () => {
    late(8); payCharge();
    await pay();
    expect(db.charge).not.toHaveBeenCalled();
  });
  it("se a seguinte for recusada, para e o pagamento feito fica", async () => {
    late(70);
    db.charge.mockRejectedValue(new Error("O banco recusou a cobrança."));
    await pay();
    expect(db.charge).toHaveBeenCalledOnce();
    expect(sub()).toMatchObject({ charges_count: 2, viva_initial_transaction_id: "tx-novo" });
  });
});
