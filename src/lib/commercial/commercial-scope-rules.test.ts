import { describe, expect, it } from "vitest";
import { isCommercial, paymentOrigin, recoveryFor, totalsByOrigin, type RecoveryContact } from "./commercial-scope-rules";

const contacts = new Map<string, RecoveryContact>([
  ["ana@x.pt", { outcome: "vai_comprar", contacted_at: "2026-12-02T10:00:00.000Z", contacted_by: "daniel" }],
  ["rui@x.pt", { outcome: "nao_atendeu", contacted_at: "2026-12-02T10:00:00.000Z", contacted_by: "daniel" }],
]);

describe("commercial scope rules", () => {
  it("keeps the recorded channel for closer and support sales", () => {
    expect(paymentOrigin({ sale_channel: "closer", email: "ana@x.pt", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBe("closer");
    expect(paymentOrigin({ sale_channel: "suporte", email: "ana@x.pt", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBe("suporte");
  });

  it("counts a direct sale as recovered only when the buyer was reached before paying", () => {
    expect(paymentOrigin({ sale_channel: "direta", email: " Ana@X.pt ", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBe("recuperacao");
    expect(paymentOrigin({ sale_channel: "direta", email: "ana@x.pt", paid_at: "2026-12-01T10:00:00.000Z" }, contacts)).toBe("direta");
    expect(paymentOrigin({ sale_channel: "direta", email: "ana@x.pt", paid_at: "2027-02-01T10:00:00.000Z" }, contacts)).toBe("direta");
    expect(paymentOrigin({ sale_channel: "direta", email: "rui@x.pt", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBe("direta");
    expect(paymentOrigin({ sale_channel: null, email: null, paid_at: "2026-12-03T10:00:00.000Z" }, contacts)).toBe("direta");
    expect(recoveryFor({ email: "ana@x.pt", paid_at: "2026-12-03T10:00:00.000Z" }, contacts)?.contacted_by).toBe("daniel");
  });

  it("leaves direct, support and later installments out of the commercial total", () => {
    expect(["closer", "manual", "recuperacao"].every(o => isCommercial(o as never))).toBe(true);
    expect(["direta", "suporte", "prestacao"].some(o => isCommercial(o as never))).toBe(false);
    const t = totalsByOrigin([
      { origin: "closer", cents: 99700 }, { origin: "manual", cents: 50000 }, { origin: "recuperacao", cents: 19700 },
      { origin: "direta", cents: 19700 }, { origin: "direta", cents: 19700 }, { origin: "suporte", cents: 9700 }, { origin: "prestacao", cents: 4900 },
    ]);
    expect(t.commercialCents).toBe(169400);
    expect(t.commercialCount).toBe(3);
    expect(t.outsideCents).toBe(54000);
    expect(t.direta).toEqual({ count: 2, cents: 39400 });
  });
});
