import { describe, expect, it } from "vitest";
import { contractCents, isCommercial, paymentOrigin, recoveryFor, saleCountsAt, totalsByOrigin, type RecoveryContact } from "./commercial-scope-rules";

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
});
