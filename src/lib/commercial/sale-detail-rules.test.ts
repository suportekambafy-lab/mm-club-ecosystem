import { describe, expect, it } from "vitest";
import { kindLabel, saleDetail, saleRefOf, saleStatusLabel } from "./sale-detail-rules";

const ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const sub = {
  amount_cents: 6567,
  total_amount_cents: 39400,
  total_cycles: 6,
  installment_schedule_cents: null,
  next_charge_at: "2027-01-17T10:00:00Z",
  status: "active",
  product_title: "MM Club",
};

describe("saleRefOf", () => {
  it("encontra a venda pela chave da comissão", () => {
    expect(saleRefOf(`lead-${ID}-closer`)).toEqual({ type: "lead", id: ID });
    expect(saleRefOf(`sale-${ID}-sdr`)).toEqual({ type: "payment", id: ID });
    expect(saleRefOf(`charge-${ID}-sdr`)).toEqual({ type: "charge", id: ID });
    expect(saleRefOf(`total-mmpay-${ID}-${ID}`)).toEqual({ type: "payment", id: ID });
    expect(saleRefOf(`total-lead-${ID}-${ID}`)).toEqual({ type: "lead", id: ID });
    expect(saleRefOf(`total-charge-${ID}-${ID}`)).toEqual({ type: "charge", id: ID });
    expect(saleRefOf("outra-coisa")).toBeNull();
  });
});

describe("saleDetail", () => {
  it("pagamento único: o valor da venda é o que foi pago", () => {
    const s = saleDetail({
      first: { at: "2026-12-10T10:00:00Z", cents: 49700 },
      product: "MM Club",
      method: "Klarna",
      sub: null,
      later: [],
      cycle: 1,
    });
    expect(s).toMatchObject({ kind: "unico", contractCents: 49700, receivedCents: 49700 });
    expect([kindLabel(s), saleStatusLabel(s), s.method]).toEqual([
      "Pagamento único",
      "Pago",
      "Klarna",
    ]);
  });
  it("prestações: total do plano, o que já entrou e os pagamentos por ordem", () => {
    const s = saleDetail({
      first: { at: "2026-10-17T10:00:00Z", cents: 6567 },
      product: null,
      method: "card",
      sub,
      later: [
        { cycle: 3, at: "2026-12-17T10:00:00Z", cents: 6567 },
        { cycle: 2, at: "2026-11-17T10:00:00Z", cents: 6567 },
      ],
      cycle: 3,
    });
    expect(s).toMatchObject({ contractCents: 39400, receivedCents: 19701, product: "MM Club" });
    expect(s.payments.map((p) => p.cycle)).toEqual([1, 2, 3]);
    expect(kindLabel(s)).toBe("Assinatura em 6 prestações");
  });
  it("assinatura sem fim não tem valor total", () => {
    const s = saleDetail({
      first: { at: null, cents: 4900 },
      product: null,
      method: null,
      sub: { ...sub, total_amount_cents: null, total_cycles: null, status: "cancelled" },
      later: [],
      cycle: 1,
    });
    expect(s).toMatchObject({ kind: "assinatura", contractCents: null, nextAt: null });
    expect(saleStatusLabel(s)).toBe("Cancelada");
  });
  it("sem o primeiro pagamento, não inventa o que já foi pago", () => {
    const later = [{ cycle: 2, at: null, cents: 6567 }];
    const s = saleDetail({ first: null, product: null, method: null, sub, later, cycle: 2 });
    expect(s).toMatchObject({ contractCents: 39400, receivedCents: null });
  });
});
