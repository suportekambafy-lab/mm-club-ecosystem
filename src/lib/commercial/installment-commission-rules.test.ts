import { describe, expect, it } from "vitest";
import { installmentCommissions, paymentSaleCommissions, type PaymentSale, subscriptionOwners, type InstallmentCharge } from "./installment-commission-rules";
import type { CommissionRule } from "./commission-rules";

const pct = (bp: number, currency: "EUR" | "BRL" = "EUR"): CommissionRule => ({ kind: "percent", percentBp: bp, fixedCents: null, currency });
const charge = (over: Partial<InstallmentCharge> = {}): InstallmentCharge => ({ id: "c2", subscriptionId: "s1", at: "2027-01-07T10:00:00.000Z", soldAt: null, cents: 35000, cycle: 2, buyer: "Cliente", product: "Loja pronta", closerId: "closer", sdrId: "sdr", ...over });

describe("comissão das prestações", () => {
  it("a segunda prestação dá comissão ao closer e ao SDR, cada um com a sua regra", () => {
    const out = installmentCommissions([charge()], { closer: pct(700), sdr: pct(500) }, 6);
    expect(out.map(c => [c.role, c.personId, c.cents, c.currency])).toEqual([["closer", "closer", 2450, "EUR"], ["sdr", "sdr", 1750, "EUR"]]);
    expect(out[0]).toMatchObject({ at: "2027-01-07T10:00:00.000Z", cycle: 2, chargeCents: 35000 });
  });
  it("a primeira prestação não entra: fica no lead fechado", () => {
    expect(installmentCommissions([charge({ cycle: 1 })], { closer: pct(700), sdr: pct(500) }, 6)).toEqual([]);
  });
  it("a taxa é a do dia da venda, mesmo que a prestação seja paga depois de a taxa mudar", () => {
    const ruleOnDay = (_: string, at: string) => pct(at < "2026-12-06" ? 1000 : 500);
    const patricia = charge({ soldAt: "2026-11-23T12:00:00.000Z", at: "2026-12-20T10:00:00.000Z", cents: 33233, closerId: null });
    expect(installmentCommissions([patricia], ruleOnDay, 6)[0]).toMatchObject({ cents: 3323, at: "2026-12-20T10:00:00.000Z", rateAt: "2026-11-23T12:00:00.000Z" });
    expect(installmentCommissions([{ ...patricia, soldAt: null }], ruleOnDay, 6)[0].cents).toBe(1662);
  });
  it("comissão em reais usa o câmbio", () => {
    expect(installmentCommissions([charge({ sdrId: null })], { closer: pct(1000, "BRL") }, 6)[0]).toMatchObject({ cents: 21000, currency: "BRL" });
  });
  it("comissão fixa por venda não se repete nas prestações", () => {
    const fixed: CommissionRule = { kind: "fixed", percentBp: null, fixedCents: 15000, currency: "BRL" };
    expect(installmentCommissions([charge({ sdrId: null })], { closer: fixed }, 6)).toEqual([]);
  });
  it("sem comissão definida fica por definir, sem valor", () => {
    expect(installmentCommissions([charge({ sdrId: null })], {}, 6)[0]).toMatchObject({ personId: "closer", cents: null, currency: null });
  });
  it("closer e SDR iguais contam uma vez, como closer", () => {
    const out = installmentCommissions([charge({ sdrId: "closer" })], { closer: pct(700) }, 6);
    expect(out).toHaveLength(1);
    expect(out[0].role).toBe("closer");
  });
  it("sem closer nem SDR não há comissão", () => {
    expect(installmentCommissions([charge({ closerId: null, sdrId: null })], { closer: pct(700) }, 6)).toEqual([]);
  });
});

describe("de quem é a assinatura", () => {
  const lead = (over = {}) => ({ status: "fechou", sale_closed_by: "closer", call_scheduled_by: "sdr", ...over });
  it("lead fechado ligado ao pagamento manda", () => {
    expect(subscriptionOwners({ payment: { sale_channel: "direta", seller_id: "outro" }, closedLead: lead(), emailLead: null })).toEqual({ commercial: true, closerId: "closer", sdrId: "sdr" });
  });
  it("venda marcada no pagamento: closer do pagamento e SDR do lead com o mesmo email", () => {
    expect(subscriptionOwners({ payment: { sale_channel: "closer", seller_id: "vend" }, closedLead: null, emailLead: lead({ status: "call_marcada", sale_closed_by: null }) })).toEqual({ commercial: true, closerId: "vend", sdrId: "sdr" });
    expect(subscriptionOwners({ payment: { sale_channel: "closer", seller_id: null }, closedLead: null, emailLead: null })).toEqual({ commercial: true, closerId: null, sdrId: null });
  });
  it("venda direta (lives) não dá comissão", () => {
    expect(subscriptionOwners({ payment: { sale_channel: "direta", seller_id: null }, closedLead: null, emailLead: lead() })).toEqual({ commercial: false, closerId: null, sdrId: null });
  });
  it("assinatura adicionada à mão: só com lead fechado do mesmo cliente", () => {
    expect(subscriptionOwners({ payment: null, closedLead: null, emailLead: lead() })).toEqual({ commercial: true, closerId: "closer", sdrId: "sdr" });
    expect(subscriptionOwners({ payment: null, closedLead: null, emailLead: lead({ status: "em_contato" }) })).toEqual({ commercial: false, closerId: null, sdrId: null });
    expect(subscriptionOwners({ payment: null, closedLead: null, emailLead: null }).commercial).toBe(false);
  });
});

describe("comissão das vendas sem lead (recuperação de vendas)", () => {
  const rules = { daniel: { kind: "percent" as const, percentBp: 500, fixedCents: null, currency: "EUR" as const }, sdr: { kind: "percent" as const, percentBp: 200, fixedCents: null, currency: "EUR" as const } };
  const sale = (over: Partial<PaymentSale>): PaymentSale => ({ id: "p1", kind: "mmpay", at: "2026-12-10T10:00:00Z", commercial: true, byLead: false, firstCents: 49700, sellerId: "daniel", sdrId: null, ...over });
  it("5% sobre o que entrou na venda, para quem vendeu", () => {
    expect(paymentSaleCommissions([sale({})], rules, 6)).toEqual([{ saleId: "p1", at: "2026-12-10T10:00:00Z", personId: "daniel", role: "closer", cents: 2485, currency: "EUR" }]);
  });
  it("o SDR também recebe, se houver e for outra pessoa", () => {
    expect(paymentSaleCommissions([sale({ sdrId: "sdr" })], rules, 6).map(c => [c.personId, c.cents])).toEqual([["daniel", 2485], ["sdr", 994]]);
    expect(paymentSaleCommissions([sale({ sdrId: "daniel" })], rules, 6)).toHaveLength(1);
  });
  it("fora ficam as vendas com lead fechado (a comissão já está no lead), as de fora do Comercial e quem não tem comissão definida", () => {
    expect(paymentSaleCommissions([sale({ byLead: true }), sale({ commercial: false }), sale({ kind: "lead" }), sale({ sellerId: "outro" })], rules, 6)).toEqual([]);
  });
});
