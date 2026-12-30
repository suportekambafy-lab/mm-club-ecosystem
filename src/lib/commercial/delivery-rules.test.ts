import { describe, expect, it } from "vitest";
import { agenda, columnOf, mergeDeliveries, paidOf, patchStep, progressOf, servicesOf, type Delivery, type DeliverySale } from "./delivery-rules";

const sale = (over: Partial<DeliverySale> = {}): DeliverySale => ({ key: "mmpay:1", at: "2026-12-10T10:00:00.000Z", buyer: "Ana", email: "ana@x.pt", phone: null, product: "Loja pronta", cents: 25000, grossCents: 25000, plan: null, ...over });
const NOW = "2026-12-27T12:00:00.000Z";
const save = (d: Delivery) => ({ ...d, rev: "1" });

describe("servicesOf", () => {
  it("reconhece os produtos pelo nome", () => {
    expect(servicesOf("Loja Pronta")).toEqual(["loja"]);
    expect(servicesOf("Mentoria individual E-commerce")).toEqual(["mentoria"]);
    expect(servicesOf("Loja + Mentoria")).toEqual(["loja", "mentoria"]);
    expect(servicesOf("MM Club")).toEqual([]);
    expect(servicesOf(null)).toEqual([]);
  });
});

describe("mergeDeliveries", () => {
  it("junta o sinal e o resto da mesma pessoa numa só entrega", () => {
    const list = mergeDeliveries([], [sale({ key: "mmpay:2", at: "2026-12-12T10:00:00.000Z", email: "ANA@x.pt " }), sale()]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "loja-mmpay-1", saleKeys: ["mmpay:1", "mmpay:2"], rev: null });
  });
  it("um sinal não abre uma entrega, mas soma ao que foi pago quando há compra", () => {
    const deposit = sale({ key: "mmpay:0", at: "2026-12-01T10:00:00.000Z", product: "Sinal loja", cents: 3000, grossCents: 3000 });
    expect(mergeDeliveries([], [deposit])).toEqual([]);
    const list = mergeDeliveries([], [deposit, sale()]);
    expect(list).toHaveLength(1);
    expect(list[0]!.id).toBe("loja-mmpay-1");
    expect(paidOf(list[0]!.sales).cents).toBe(28000);
  });
  it("um produto com Sinal no nome é sinal seja qual for o valor", () => {
    expect(mergeDeliveries([], [sale({ product: "Sinal de mentoria  individual", cents: 1000, grossCents: 1000 }), sale({ key: "mmpay:2", product: "Sinal loja pronta" })])).toEqual([]);
  });
  it("uma prestação pequena de uma venda grande não é sinal", () => {
    expect(mergeDeliveries([], [sale({ cents: 17500, grossCents: 17500, plan: { paid: 1, cycles: 4 } })])).toHaveLength(1);
  });
  it("uma entrega gravada a partir de um sinal sai, mas a que foi juntada à mão fica", () => {
    const deposit = sale({ cents: 3000, grossCents: 3000 });
    const auto = save({ ...mergeDeliveries([], [sale()])[0]!, startedAt: NOW });
    expect(mergeDeliveries([auto], [deposit])).toEqual([]);
    expect(mergeDeliveries([{ ...auto, id: "loja-a-mao" }], [deposit])).toHaveLength(1);
  });
  it("mantém o que foi gravado e não repete a venda", () => {
    const saved = save(patchStep(mergeDeliveries([], [sale()])[0]!, "contacto", { doneAt: NOW }, NOW));
    const list = mergeDeliveries([saved], [sale()]);
    expect(list).toHaveLength(1);
    expect(list[0]!.sales).toHaveLength(1);
    expect(columnOf(list[0]!)).toBe("briefing");
  });
  it("uma compra depois da entrega concluída abre uma nova", () => {
    const saved = save({ ...mergeDeliveries([], [sale()])[0]!, deliveredAt: NOW });
    expect(mergeDeliveries([saved], [sale(), sale({ key: "mmpay:9", at: "2027-01-10T10:00:00.000Z" })])).toHaveLength(2);
  });
  it("uma venda marcada como não sendo entrega não volta", () => {
    const saved = save({ ...mergeDeliveries([], [sale()])[0]!, dismissedAt: NOW });
    expect(mergeDeliveries([saved], [sale()])).toEqual([]);
  });
  it("uma venda com outro nome de produto só entra se for ligada à mão", () => {
    const other = sale({ product: "Fecho" });
    expect(mergeDeliveries([], [other])).toEqual([]);
    const byHand = save({ ...mergeDeliveries([], [sale()])[0]!, id: "x" });
    expect(mergeDeliveries([byHand], [other])[0]!.sales).toEqual([other]);
  });
});

describe("progresso", () => {
  it("todos os passos feitos concluem a entrega; desfazer um reabre", () => {
    let d: Delivery = mergeDeliveries([], [sale()])[0]!;
    expect(columnOf(d)).toBe("por_comecar");
    for (const s of d.steps) d = patchStep(d, s.id, { doneAt: NOW }, NOW);
    expect(columnOf(d)).toBe("concluida");
    d = patchStep(d, "entrega", { doneAt: null }, NOW);
    expect(columnOf(d)).toBe("revisao");
    expect(progressOf(d)).toEqual({ done: 9, total: 10, percent: 90 });
  });
  it("concluída à mão continua concluída ao fazer mais um passo", () => {
    const d = { ...mergeDeliveries([], [sale()])[0]!, startedAt: NOW, deliveredAt: NOW };
    const more = patchStep(d, "contacto", { doneAt: NOW }, NOW);
    expect(more.deliveredAt).toBe(NOW);
    expect(patchStep(more, "contacto", { doneAt: null }, NOW).deliveredAt).toBeNull();
  });
  it("marcar uma sessão põe a mentoria a decorrer e na agenda", () => {
    const d = patchStep(mergeDeliveries([], [sale({ product: "Mentoria" })])[0]!, "sessao-1", { at: "2026-12-29T15:00:00.000Z" }, NOW);
    expect(columnOf(d)).toBe("a_decorrer");
    expect(agenda([d], new Date(NOW))).toMatchObject([{ what: "Sessão 1: Ponto de partida e plano", late: false }]);
    expect(agenda([d], new Date("2026-12-31T12:00:00.000Z"))[0]!.late).toBe(true);
    expect(agenda([d], new Date("2026-12-10T12:00:00.000Z"))).toEqual([]);
  });
});
