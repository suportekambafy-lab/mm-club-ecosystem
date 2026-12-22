import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "11111111-1111-4111-8111-111111111111",
  OTHER = "22222222-2222-4222-8222-222222222222";
let missing = false;
const tables: Record<string, Record<string, unknown>[]> = {
  commercial_payout_details: [ME, OTHER].map((id) => ({
    user_id: id,
    method: "iban",
    holder: `Titular ${id}`,
    account: `CONTA ${id}`,
    bank: null,
    note: null,
    updated_at: "2026-12-22T10:00:00Z",
  })),
  commercial_team_receipts: [ME, OTHER].map((id) => ({
    month_key: "2026-12",
    user_id: id,
    path: `${id}/2026-12-a.pdf`,
    name: "a.pdf",
    uploaded_at: "2026-12-31T10:00:00Z",
  })),
  commercial_team_payments: [ME, OTHER].map((id) => ({
    month_key: "2026-12",
    user_id: id,
    total_cents: 1000,
    paid_at: "2026-12-31T10:00:00Z",
  })),
};
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let rows = tables[table];
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (column: string, value: string) => {
          rows = rows.filter((r) => r[column] === value);
          return q;
        },
        then: (done: (r: unknown) => unknown) =>
          done(
            missing && table !== "commercial_team_payments"
              ? { data: null, error: { code: "PGRST205" } }
              : { data: rows, error: null },
          ),
      };
      return q;
    },
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[]) => ({
          data: paths.map((path) => ({ path, signedUrl: `https://ficheiro/${path}` })),
        }),
      }),
    },
  },
}));
const row = (id: string) => ({ id, name: `Pessoa ${id}`, entries: [{ key: `sale-${id}` }] });
vi.mock("./finance.server", () => ({
  buildMonth: async () => ({
    rate: { rates: { BRL: 6, USD: 1 } },
    rows: [row(ME), row(OTHER)],
    bonuses: [{ user_id: ME }, { user_id: OTHER }],
    inflow: { grossCents: 999 },
    costs: [{ name: "Custo da empresa" }],
  }),
}));
vi.mock("./sale-detail.server", () => ({
  loadSaleDetails: async (keys: string[]) => Object.fromEntries(keys.map((k) => [k, {}])),
}));

describe("Financeiro de cada colaborador", () => {
  beforeEach(() => void (missing = false));
  it("traz só o que é da própria pessoa", async () => {
    const { buildMyMonth } = await import("./payout.server");
    const mine = await buildMyMonth(ME, "2026-12");
    expect(mine.payout?.account).toBe(`CONTA ${ME}`);
    expect(mine.payments).toHaveLength(1);
    expect(mine.payments[0].receipt?.url).toBe(`https://ficheiro/${ME}/2026-12-a.pdf`);
    const sent = JSON.stringify(mine);
    expect(sent).toContain(ME);
    expect(sent).not.toContain(OTHER);
    expect(sent).not.toContain("Custo da empresa");
    expect(sent).not.toContain("999");
  });
  it("antes do SQL, mostra as contas e deixa os dados para receber desligados", async () => {
    missing = true;
    const { buildMyMonth } = await import("./payout.server");
    const mine = await buildMyMonth(ME, "2026-12");
    expect(mine).toMatchObject({ payoutsReady: false, payout: null });
    expect(mine.row?.id).toBe(ME);
  });
});
