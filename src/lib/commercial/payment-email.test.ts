import { writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const PESSOA = "22222222-2222-4222-8222-222222222222";
const PAID_AT = "2026-12-31T12:00:00+00:00",
  RECEIPT_AT = "2026-12-31T12:00:05+00:00";
const state = vi.hoisted(() => ({
  row: null as any,
  sales: {} as any,
  receipt: null as any,
  receiptOpens: true,
  log: [] as any[],
  mails: [] as any[],
  ok: true,
}));
vi.mock("@/lib/email.server", () => ({
  sendEmail: async (m: any) => {
    state.mails.push(m);
    return state.ok ? { sent: true } : { sent: false, error: "500" };
  },
}));
vi.mock("./payout.server", () => ({
  buildMyMonth: async () => ({
    row: state.row,
    rate: { rates: { BRL: 6, USD: 1.1 }, date: null },
    bonuses: [
      {
        id: "b",
        user_id: PESSOA,
        month_key: "2026-12",
        amount_cents: 5000,
        note: "Melhor mês da equipa",
      },
    ],
    sales: state.sales,
  }),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const table = (name: string) => {
    const q: any = {
      then: (ok: any) => ok({ data: state.log, error: null }),
      maybeSingle: async () => ({ data: state.receipt, error: null }),
    };
    for (const m of ["select", "eq", "is", "like", "order", "limit"]) q[m] = () => q;
    return name && q;
  };
  return {
    supabaseAdmin: {
      from: table,
      auth: {
        admin: { getUserById: async () => ({ data: { user: { email: "ana@exemplo.pt" } } }) },
      },
      storage: {
        from: () => ({
          download: async () =>
            state.receiptOpens
              ? { data: new Blob(["comprovativo"]), error: null }
              : { data: null, error: { message: "não existe" } },
        }),
      },
    },
  };
});
import { EDA_ID } from "./commission-terms";
import { paymentEmail } from "./payment-email";
import { EDA_EMAIL, paymentEmailsOf, sendPaymentEmail } from "./payment-email.server";

const entry = (n: number, over: object = {}) => ({
  key: `mmpay-${n}`,
  personId: PESSOA,
  role: "closer",
  at: `2026-12-0${n}T12:00:00Z`,
  label: `Cliente ${n}`,
  detail: "Mentoria",
  cents: 3500,
  currency: "EUR",
  baseCents: 50000,
  percentBp: 700,
  sourceMonth: "2026-12",
  payMonth: "2026-12",
  adjusted: false,
  ...over,
});
const sale = (over: object = {}) => ({
  product: "Mentoria",
  kind: "unico",
  method: "Cartão",
  contractCents: 50000,
  receivedCents: 50000,
  cycles: null,
  cycle: 1,
  payments: [{ cycle: 1, at: "2026-12-01T12:00:00Z", cents: 50000 }],
  nextAt: null,
  status: null,
  ...over,
});
const paidRow = () => ({
  id: PESSOA,
  name: "Ana Exemplo",
  role: "Closer",
  totalCents: 58500,
  fixed: { cents: 240000, currency: "BRL" },
  fixedEurCents: 40000,
  commissions: { EUR: 13500 },
  commissionsEurCents: 13500,
  commissionCount: 3,
  scaleCents: 0,
  bonusCents: 5000,
  entries: [
    entry(1),
    entry(5, {
      detail: "Mentoria · fim de semana",
      percentBp: 1000,
      baseCents: 90000,
      cents: 9000,
    }),
    entry(8, { detail: "Prestação 2", baseCents: 14286, cents: 1000 }),
  ],
  movedOut: [],
  rule: null,
  totalBp: null,
  paidAt: PAID_AT,
  rate: 6,
  changedCents: 0,
});
const send = (again = false) => sendPaymentEmail({ monthKey: "2026-12", userId: PESSOA, again });
const loggedAs = (ref: string) => ({ user_id: PESSOA, ref, sent_at: PAID_AT });

beforeEach(() => {
  Object.assign(state, {
    row: paidRow(),
    sales: {
      "mmpay-1": sale(),
      "mmpay-5": sale({
        contractCents: 90000,
        receivedCents: 90000,
        payments: [{ cycle: 1, at: "2026-12-05T12:00:00Z", cents: 90000 }],
      }),
      "mmpay-8": sale({
        kind: "prestacoes",
        cycles: 3,
        cycle: 2,
        contractCents: 42858,
        receivedCents: 28572,
        status: "active",
        nextAt: "2027-01-08T12:00:00Z",
        payments: [
          { cycle: 1, at: "2026-11-08T12:00:00Z", cents: 14286 },
          { cycle: 2, at: "2026-12-08T12:00:00Z", cents: 14286 },
        ],
      }),
    },
    receipt: { path: `${PESSOA}/2026-12-abc.jpg`, uploaded_at: RECEIPT_AT },
    receiptOpens: true,
    log: [],
    mails: [],
    ok: true,
  });
});

describe("email de pagamento", () => {
  it("vai para a pessoa com o total, o comprovativo e o PDF", async () => {
    expect(await send()).toEqual({ sent: true, withReceipt: true });
    const [mail] = state.mails;
    expect(mail).toMatchObject({ to: "ana@exemplo.pt", userId: PESSOA, deliverInSafeMode: true });
    expect(mail.subject).toBe("Pagamento de dezembro de 2026: 585,00 €".replace(" €", "\u00a0€"));
    expect(mail.attachments.map((a: any) => a.filename)).toEqual([
      "comprovativo-dezembro-2026.jpg",
      "pagamento-ana-exemplo-2026-12.pdf",
    ]);
    expect(Buffer.from(mail.attachments[0].content, "base64").toString()).toBe("comprovativo");
    const pdf = Buffer.from(mail.attachments[1].content, "base64");
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(0);
    if (process.env.PAYMENT_SAMPLE) {
      writeFileSync(`${process.env.PAYMENT_SAMPLE}.pdf`, pdf);
      writeFileSync(`${process.env.PAYMENT_SAMPLE}.html`, mail.html);
    }
  });
  it("sem comprovativo segue só o PDF e o texto não o promete", async () => {
    state.receipt = null;
    await send();
    expect(state.mails[0].attachments).toHaveLength(1);
    expect(state.mails[0].html).not.toContain("O comprovativo do pagamento");
  });
  it("não envia se o pagamento não estiver marcado, ou se o comprovativo não abrir", async () => {
    state.row.paidAt = null;
    await expect(send()).rejects.toThrow("não está marcado");
    state.row = paidRow();
    state.receiptOpens = false;
    await expect(send()).rejects.toThrow("comprovativo");
    expect(state.mails).toHaveLength(0);
  });
  it("não repete o mesmo email, mas volta a enviar com um comprovativo novo ou a pedido", async () => {
    await send();
    state.log = [loggedAs(state.mails[0].ref)];
    expect((await send()).sent).toBe(false);
    expect((await send(true)).sent).toBe(true);
    state.receipt.uploaded_at = "2026-12-31T15:00:00+00:00";
    expect((await send()).sent).toBe(true);
    // Pagamento anulado e marcado outra vez.
    state.log = [loggedAs(state.mails[0].ref)];
    state.receipt.uploaded_at = RECEIPT_AT;
    state.row.paidAt = "2026-12-31T18:00:00+00:00";
    expect((await send()).sent).toBe(true);
    expect(new Set(state.mails.map((m) => m.ref)).size).toBe(state.mails.length);
  });
  it("a EDA recebe no email dela, sem conta no registo, e não repete", async () => {
    state.row = {
      ...paidRow(),
      id: EDA_ID,
      name: "EDA",
      role: "Empresa parceira",
      fixed: null,
      fixedEurCents: 0,
      bonusCents: 0,
      totalCents: 30857,
      commissions: { EUR: 30857 },
      commissionsEurCents: 30857,
      entries: paidRow().entries.map((e) => ({
        ...e,
        role: "total",
        detail: "Mentoria",
        percentBp: 2000,
        cents: Math.round(e.baseCents * 0.2),
      })),
    };
    const eda = () => sendPaymentEmail({ monthKey: "2026-12", userId: EDA_ID, again: false });
    expect((await eda()).sent).toBe(true);
    const [mail] = state.mails;
    expect(mail).toMatchObject({ to: EDA_EMAIL, userId: null });
    expect(mail.html).toContain("Obrigado pela parceria.");
    expect(mail.html).not.toContain("em Financeiro");
    expect(mail.attachments).toHaveLength(2);
    state.log = [{ user_id: null, recipient: EDA_EMAIL, ref: mail.ref, sent_at: PAID_AT }];
    expect((await eda()).sent).toBe(false);
    const month = {
      monthKey: "2026-12",
      rows: [{ id: EDA_ID, paidAt: PAID_AT }],
      receipts: { [EDA_ID]: { uploadedAt: RECEIPT_AT } },
    };
    expect(await paymentEmailsOf(month)).toEqual({ [EDA_ID]: { sentAt: PAID_AT, current: true } });
    if (process.env.PAYMENT_SAMPLE) {
      writeFileSync(
        `${process.env.PAYMENT_SAMPLE}-eda.pdf`,
        Buffer.from(mail.attachments[1].content, "base64"),
      );
    }
  });
  it("se o envio falhar, diz", async () => {
    state.ok = false;
    await expect(send()).rejects.toThrow("O email não saiu.");
  });
  it("mostra no ecrã quem já recebeu e se foi com o comprovativo atual", async () => {
    await send();
    state.log = [loggedAs(state.mails[0].ref)];
    const month = (uploadedAt: string) => ({
      monthKey: "2026-12",
      rows: [
        { id: PESSOA, paidAt: PAID_AT },
        { id: "outra", paidAt: PAID_AT },
      ],
      receipts: { [PESSOA]: { uploadedAt } },
    });
    expect(await paymentEmailsOf(month(RECEIPT_AT))).toEqual({
      [PESSOA]: { sentAt: PAID_AT, current: true },
    });
    expect((await paymentEmailsOf(month(PAID_AT)))[PESSOA].current).toBe(false);
  });
  it("não deixa passar código no nome", () => {
    const { html } = paymentEmail({ ...paidRow(), name: "<b>Ana</b>" }, "2026-12", true);
    expect(html).not.toContain("<b>");
  });
});
