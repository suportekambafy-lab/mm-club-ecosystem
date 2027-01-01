import { describe, expect, it } from "vitest";
import { contractCents, isCommercial, isCommercialPayment, hasFixedTotal, paidEntries, paidTotals, paymentOrigin, recoveryFor, saleCountsAt, totalsByOrigin, type RecoveryContact } from "./commercial-scope-rules";

const contacts = new Map<string, RecoveryContact>([
  ["ana@x.pt", { outcome: "vai_comprar", contacted_at: "2026-12-02T10:00:00.000Z", contacted_by: "daniel" }],
  ["rui@x.pt", { outcome: "nao_atendeu", contacted_at: "2026-12-02T10:00:00.000Z", contacted_by: "daniel" }],
]);

describe("commercial scope rules", () => {
  it("takes the origin from the channel recorded on the payment", () => {
    expect(paymentOrigin({ sale_channel: "closer" })).toBe("closer");
    expect(paymentOrigin({ sale_channel: "suporte" })).toBe("suporte");
    expect(paymentOrigin({ sale_channel: "direta" })).toBe("direta");
    expect(paymentOrigin({ sale_channel: null })).toBe("direta");
  });

  it("offers a recovery contact as a hint only when the buyer was reached before paying", () => {
    expect(recoveryFor({ email: " Ana@X.pt ", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)?.contacted_by).toBe("daniel");
    expect(recoveryFor({ email: "ana@x.pt", paid_at: "2026-12-01T10:00:00.000Z" }, contacts)).toBeNull();
    expect(recoveryFor({ email: "ana@x.pt", paid_at: "2027-02-01T10:00:00.000Z" }, contacts)).toBeNull();
    expect(recoveryFor({ email: "rui@x.pt", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBeNull();
    expect(recoveryFor({ email: null, paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBeNull();
  });

  it("leaves direct, support and later installments out of the commercial total", () => {
    expect(["closer", "manual"].every(o => isCommercial(o as never))).toBe(true);
    expect(["direta", "suporte", "prestacao"].some(o => isCommercial(o as never))).toBe(false);
    const t = totalsByOrigin([
      { origin: "closer", cents: 99700 }, { origin: "manual", cents: 50000 },
      { origin: "direta", cents: 19700 }, { origin: "direta", cents: 19700 }, { origin: "suporte", cents: 9700 }, { origin: "prestacao", cents: 4900 },
    ]);
    expect(t.commercialCents).toBe(149700);
    expect(t.commercialCount).toBe(2);
    expect(t.outsideCents).toBe(54000);
    expect(t.direta).toEqual({ count: 2, cents: 39400 });
  });

  it("counts a paid sale on the payment day, or on the lead close date when the lead was closed in a later month", () => {
    // Paga e fechada no mesmo mês: dia do pagamento.
    expect(saleCountsAt("2026-12-09T22:36:00.000Z", "2026-12-10T00:14:00.000Z")).toBe("2026-12-09T22:36:00.000Z");
    // Paga a 30/11 e fechada em dezembro: conta em dezembro, na data do fecho.
    expect(saleCountsAt("2026-11-30T19:38:00.000Z", "2026-12-10T18:24:00.000Z")).toBe("2026-12-10T18:24:00.000Z");
    // Lead fechado antes do pagamento, ou sem data de fecho: dia do pagamento.
    expect(saleCountsAt("2026-12-05T10:00:00.000Z", "2026-11-28T10:00:00.000Z")).toBe("2026-12-05T10:00:00.000Z");
    expect(saleCountsAt("2026-12-05T10:00:00.000Z", null)).toBe("2026-12-05T10:00:00.000Z");
    // O mês é o de Lisboa: 23:30 UTC de 31/12 ainda é dezembro.
    expect(saleCountsAt("2026-12-31T23:30:00.000Z", "2027-01-01T00:10:00.000Z")).toBe("2027-01-01T00:10:00.000Z");
  });

  it("uses the contracted value as gross and what was paid as cash for installment plans", () => {
    expect(contractCents({ paidCents: 35000, amount_cents: 35000, total_amount_cents: 70000, total_cycles: 2 })).toBe(70000);
    expect(contractCents({ paidCents: 6567, installment_schedule_cents: [6567, 6567, 6566] })).toBe(19700);
    expect(contractCents({ paidCents: 35000, amount_cents: 35000, total_cycles: 2 })).toBe(70000);
    expect(contractCents({ paidCents: 9700, amount_cents: 9700, total_cycles: null })).toBe(9700);
    const t = totalsByOrigin([
      { origin: "closer", cents: 35000, grossCents: 70000 },
      { origin: "closer", cents: 49700, grossCents: 49700 },
      { origin: "direta", cents: 19700, grossCents: 19700 },
    ]);
    expect(t.commercialCents).toBe(119700);
    expect(t.cashCents).toBe(84700);
    expect(t.outsideCents).toBe(19700);
  });

  it("fatura pelo mês pago: a venda parcelada conta só a prestação que entrou em cada mês", () => {
    const nov = ["2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"] as const;
    const dez = ["2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"] as const;
    const entries = paidEntries(
      [
        // 900 € em 3 × 300 €, vendida em novembro: já entraram duas prestações.
        { at: "2026-11-10T10:00:00.000Z", origin: "closer", cents: 60000, firstCents: 30000 },
        // À vista em dezembro.
        { at: "2026-12-05T10:00:00.000Z", origin: "closer", cents: 99700, firstCents: 99700 },
        // Registada à mão, parcelada, em dezembro: só a primeira prestação.
        { at: "2026-12-06T10:00:00.000Z", origin: "manual", cents: 25000, firstCents: 25000 },
        // Venda direta (lives): fica de fora.
        { at: "2026-12-07T10:00:00.000Z", origin: "direta", cents: 19700, firstCents: 19700 },
      ],
      // A 2.ª prestação da venda de novembro entrou em dezembro.
      [{ at: "2026-12-10T09:00:00.000Z", cents: 30000 }],
    );
    expect(paidTotals(entries, ...nov)).toEqual({ paidCents: 30000, installmentsCents: 0, installments: 0 });
    expect(paidTotals(entries, ...dez)).toEqual({ paidCents: 99700 + 25000 + 30000, installmentsCents: 30000, installments: 1 });
  });

  it("sem o valor do primeiro pagamento, a venda conta pelo que entrou", () => {
    const entries = paidEntries([{ at: "2026-12-05T10:00:00.000Z", origin: "manual", cents: 50000 }], []);
    expect(entries).toEqual([{ at: "2026-12-05T10:00:00.000Z", cents: 50000, installment: false }]);
  });
});

describe("filtro Comercial/Webinar das transações", () => {
  const pay = (over: Partial<{ status: string; sale_channel: string | null; lead_id: string | null }> = {}) => ({ status: "paid", sale_channel: "direta", lead_id: null, ...over });
  it("paga: segue a regra do faturamento", () => {
    expect(isCommercialPayment(pay(), false)).toBe(false);
    expect(isCommercialPayment(pay({ sale_channel: "closer" }), false)).toBe(true);
    expect(isCommercialPayment(pay(), true)).toBe(true);
    // Passada para venda direta à mão: o lead ligado não a volta a pôr no Comercial.
    expect(isCommercialPayment(pay({ lead_id: "l1" }), false)).toBe(false);
  });
  it("por pagar: o link aberto a partir de um lead é do Comercial", () => {
    expect(isCommercialPayment(pay({ status: "pending", lead_id: "l1" }), false)).toBe(true);
    expect(isCommercialPayment(pay({ status: "pending" }), false)).toBe(false);
  });
});

describe("hasFixedTotal", () => {
  it("só uma assinatura sem fim definido volta a somar no bruto", () => {
    expect(hasFixedTotal({ total_amount_cents: 99700, total_cycles: 3 })).toBe(true);
    expect(hasFixedTotal({ installment_schedule_cents: [33234, 33233, 33233] })).toBe(true);
    expect(hasFixedTotal({ total_cycles: 3 })).toBe(true);
    expect(hasFixedTotal({ total_cycles: null, total_amount_cents: null, installment_schedule_cents: null })).toBe(false);
    expect(hasFixedTotal(null)).toBe(false);
  });
  it("997 € em 3 vezes fora do Comercial: bruto inteiro na venda, zero na prestação", () => {
    const sale = totalsByOrigin([{ origin: "direta", cents: 33234, grossCents: 99700 }]);
    expect(sale).toMatchObject({ outsideCents: 99700, outsideCount: 1 });
    const nextMonth = totalsByOrigin([{ origin: "prestacao", cents: 33233, grossCents: 0 }]);
    expect(nextMonth).toMatchObject({ outsideCents: 0, outsideCount: 0 });
  });
});
