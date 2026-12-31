import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ partner: true, writes: [] as [string, any][] }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (d: unknown) => d;
    const builder = {
      middleware: () => builder,
      inputValidator: (p: typeof parse) => ((parse = p), builder),
      handler: (run: any) => (args: any) => run({ ...args, data: parse(args.data) }),
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./super-admin", () => ({
  assertSalesReader: async () => {},
  assertCommercialPartner: async () => {
    if (!state.partner) throw new Error("Só os sócios veem o Financeiro.");
  },
}));
const SOCIO = "11111111-1111-4111-8111-111111111111",
  PESSOA = "22222222-2222-4222-8222-222222222222";
vi.mock("./finance.server", () => ({
  loadPeople: async () => [
    { id: SOCIO, founder: true, manager: false },
    { id: PESSOA, founder: false, manager: false },
  ],
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const write = (table: string) => async (row: any) => {
    state.writes.push([table, row]);
    return { error: null };
  };
  return {
    supabaseAdmin: { from: (t: string) => ({ upsert: write(t), insert: write(t) }) },
  };
});
import { savePayoutFor as fn } from "./payout.functions";

// IBAN de exemplo do registo oficial, não é de ninguém.
const save = (over: object = {}) =>
  (fn as any)({
    context: { userId: SOCIO },
    data: {
      userId: PESSOA,
      method: "iban",
      holder: "Pessoa Exemplo",
      account: "PT50000201231234567890154",
      bank: "Banco Exemplo",
      ...over,
    },
  });

describe("sócio preenche os dados bancários de um colaborador", () => {
  beforeEach(() => {
    state.partner = true;
    state.writes = [];
  });
  it("guarda na ficha da pessoa e regista quem mudou, sem o IBAN completo", async () => {
    await save();
    const [details, entry] = state.writes;
    expect(details[0]).toBe("commercial_payout_details");
    expect(details[1]).toMatchObject({
      user_id: PESSOA,
      account: "PT50 0002 0123 1234 5678 9015 4",
    });
    expect(entry[1]).toMatchObject({ actor_id: SOCIO, entity_id: PESSOA });
    expect(entry[1].after).toEqual({ method: "iban", ending: "0154" });
  });
  it("recusa quem não é sócio, um IBAN errado e quem não recebe por aqui", async () => {
    state.partner = false;
    await expect(save()).rejects.toThrow("Só os sócios");
    state.partner = true;
    await expect(save({ account: "PT50000201231234567890155" })).rejects.toThrow("IBAN");
    await expect(save({ userId: SOCIO })).rejects.toThrow("não recebe por aqui");
    expect(state.writes).toEqual([]);
  });
});
