import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ link: {} as Record<string, unknown>, payment: null as Record<string, unknown> | null, inserted: [] as Record<string, unknown>[], order: vi.fn() }));
vi.mock("./viva.server", () => ({ createVivaOrder: state.order }));
vi.mock("./catalog.server", () => ({ getPriceById: async () => null }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const result = { data: table === "mmpay_links" ? state.link : state.payment, error: null };
      const query: any = {
        select: () => query, eq: () => query, neq: () => query, is: () => query, in: () => query,
        maybeSingle: async () => result,
        insert: async (row: Record<string, unknown>) => { state.inserted.push(row); return { error: null }; },
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
      };
      return query;
    },
  },
}));

import { paymentGivesClubAccess, startMmpayCheckout } from "./mmpay.server";

const bump = { bump_title: "Acesso vitalício", bump_description: null, bump_amount_cents: 4900, bump_lifetime: true };
const buyer = { code: "4q9e2a65", email: "Ana@Exemplo.com", name: "Ana", phone: "+351912345678", origin: "https://mmclub.pt" };

beforeEach(() => {
  state.link = { id: "link", code: "4q9e2a65", title: "Adesão", active: true, custom_amount_cents: 29700, billing_type: "one_time", ...bump };
  state.payment = null;
  state.inserted = [];
  state.order.mockReset().mockResolvedValue({ orderCode: "123", checkoutUrl: "https://viva.test/123" });
});

describe("checkout MMpay com order bump", () => {
  it("cobra e regista o total com o extra", async () => {
    await startMmpayCheckout({ ...buyer, bump: true });
    expect(state.order).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 34600, title: "Adesão + Acesso vitalício" }));
    expect(state.inserted[0]).toMatchObject({ amount_cents: 34600, bump_title: "Acesso vitalício", bump_amount_cents: 4900, bump_lifetime: true });
  });
  it("sem escolher o extra, cobra só o produto", async () => {
    await startMmpayCheckout(buyer);
    expect(state.order).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 29700, title: "Adesão" }));
    expect(state.inserted[0]).not.toHaveProperty("bump_title");
  });
  it("se o extra foi desligado entretanto, não cobra nada", async () => {
    state.link = { ...state.link, bump_title: null, bump_amount_cents: null };
    await expect(startMmpayCheckout({ ...buyer, bump: true })).rejects.toThrow(/já não está disponível/);
    expect(state.order).not.toHaveBeenCalled();
  });
});

describe("acesso de uma venda com order bump", () => {
  const pay = (amount: number) => ({ id: "p", link_id: "link", email: null, amount_cents: amount, paid_at: null });
  it("149 € + 49 € no link do teste dá acesso", async () => {
    state.link = { ...state.link, code: "wk149mm7" };
    state.payment = { bump_amount_cents: 4900 };
    expect(await paymentGivesClubAccess(pay(19800))).toBe(true);
  });
  it("sinal de 150 € + extra de 49 € não dá acesso", async () => {
    state.payment = { bump_amount_cents: 4900 };
    expect(await paymentGivesClubAccess(pay(19900))).toBe(false);
  });
  it("um link do tipo Sinal nunca dá acesso, seja qual for o valor", async () => {
    state.link = { ...state.link, link_kind: "sinal" };
    state.payment = {};
    expect(await paymentGivesClubAccess(pay(5000))).toBe(false);
    expect(await paymentGivesClubAccess(pay(49700))).toBe(false);
    state.link = { ...state.link, link_kind: "comercial" };
    expect(await paymentGivesClubAccess(pay(49700))).toBe(true);
  });
});
