import { describe, expect, it } from "vitest";
import { canClaimPayment, defaultPeople, installmentPlan, isRecovery, leadOfManualCode, manualLeadCode, nameSearchPatterns, parseEuros, pickLead, saleDateIso, type LeadCandidate, canMoveSaleDate } from "./register-sale-rules";

const lead = (over: Partial<LeadCandidate>): LeadCandidate => ({ id: "l1", nome: "João Pedro", email: "joao@exemplo.test", whatsapp: "+351 910 000 001", status: "call_marcada", created_at: "2026-12-01T10:00:00Z", ...over });

describe("registar venda: reconhecer o lead do Kanban", () => {
  it("pelo email, mesmo com o nome diferente", () => {
    expect(pickLead({ name: "J. P. Silva", email: "JOAO@exemplo.test ", phone: null }, [lead({})])).toMatchObject({ by: "email", lead: { id: "l1" } });
  });
  it("pelo telefone, com ou sem indicativo", () => {
    expect(pickLead({ name: null, email: null, phone: "910000001" }, [lead({})])).toMatchObject({ by: "phone", lead: { id: "l1" } });
  });
  it("pelo nome sem acentos, e quando um nome está dentro do outro", () => {
    expect(pickLead({ name: "joao  pedro", email: null, phone: null }, [lead({})]).lead?.id).toBe("l1");
    expect(pickLead({ name: "João Pedro da Silva", email: null, phone: null }, [lead({})]).lead?.id).toBe("l1");
    expect(pickLead({ name: "João Pedro", email: null, phone: null }, [lead({ nome: "João Pedro dos Santos" })]).lead?.id).toBe("l1");
  });
  it("um nome só com uma palavra não chega", () => {
    expect(pickLead({ name: "João", email: null, phone: null }, [lead({ nome: "João" })])).toEqual({ lead: null, by: null, ambiguous: 0 });
  });
  it("dois leads com o mesmo nome: não mexe em nenhum", () => {
    const r = pickLead({ name: "João Pedro", email: null, phone: null }, [lead({}), lead({ id: "l2", email: "outro@exemplo.test", whatsapp: null })]);
    expect(r).toEqual({ lead: null, by: null, ambiguous: 2 });
  });
  it("o nome igual ganha ao nome parecido", () => {
    expect(pickLead({ name: "João Pedro", email: null, phone: null }, [lead({}), lead({ id: "l2", nome: "João Pedro Almeida", email: null, whatsapp: null })]).lead?.id).toBe("l1");
  });
  it("ignora leads já fechados e candidaturas incompletas; prefere o lead em aberto ao perdido", () => {
    expect(pickLead({ name: "João Pedro", email: "joao@exemplo.test", phone: null }, [lead({ status: "fechou" }), lead({ id: "l3", status: "incompleto" })]).lead).toBeNull();
    expect(pickLead({ name: null, email: "joao@exemplo.test", phone: null }, [lead({ status: "perdido", created_at: "2026-12-10T10:00:00Z" }), lead({ id: "l2", status: "novo" })]).lead?.id).toBe("l2");
  });
  it("procura candidatos pelo nome com as vogais abertas", () => {
    expect(nameSearchPatterns("João Pedro da Silva")).toEqual({ first: "%j___%", others: ["%p_dr_%", "%s_lv_%"] });
    expect(nameSearchPatterns("João")).toBeNull();
  });
  it("um nome contido no outro só conta com o mesmo primeiro nome", () => {
    expect(pickLead({ name: "João Pedro Silva", email: null, phone: null }, [lead({ nome: "Pedro Silva" })]).lead).toBeNull();
  });
});

describe("registar venda: quem fica escolhido e o valor", () => {
  it("closer e suporte registam em seu nome; o SDR entra como SDR; o acesso total escolhe", () => {
    expect(defaultPeople({ id: "u", closer: true, sdr: false, support: false, full: false })).toEqual({ closerId: "u", sdrId: "" });
    expect(defaultPeople({ id: "u", closer: false, sdr: false, support: true, full: false })).toEqual({ closerId: "u", sdrId: "" });
    expect(defaultPeople({ id: "u", closer: false, sdr: true, support: false, full: false })).toEqual({ closerId: "", sdrId: "u" });
    expect(defaultPeople({ id: "u", closer: true, sdr: false, support: false, full: true })).toEqual({ closerId: "", sdrId: "" });
  });
  it("lê valores em euros", () => {
    expect(parseEuros("497")).toBe(49700);
    expect(parseEuros("1 234,50 €")).toBe(123450);
    expect(parseEuros("1.234,5")).toBe(123450);
    expect(parseEuros("65.67")).toBe(6567);
    expect(parseEuros("0")).toBeNull();
    expect(parseEuros("abc")).toBeNull();
  });
});

describe("registar venda: parcelado, recuperação e data", () => {
  it("divide o total em prestações iguais", () => {
    expect(installmentPlan(50000, 2)).toEqual({ perCents: 25000, totalCents: 50000 });
    expect(installmentPlan(49700, 1)).toEqual({ perCents: 49700, totalCents: 49700 });
    expect(installmentPlan(100000, 3)).toEqual({ perCents: 33333, totalCents: 99999 });
  });
  it("o código da assinatura leva ao lead da venda", () => {
    expect(leadOfManualCode(manualLeadCode("abc"))).toBe("abc");
    expect(leadOfManualCode("manual-123")).toBeNull();
    expect(leadOfManualCode(null)).toBeNull();
  });
  it("venda de quem é só suporte é recuperação", () => {
    const staff = [{ id: "d", kind: "suporte" as const }, { id: "c", kind: "closer" as const }, { id: "j", kind: "sdr" as const }];
    expect(isRecovery(staff, "d")).toBe(true);
    expect(isRecovery(staff, "c")).toBe(false);
    expect(isRecovery(staff, null)).toBe(false);
  });
  it("a data da venda é um dia válido, de 2024 até hoje", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    expect(saleDateIso("2026-12-16", now)).toBe("2026-12-16T12:00:00.000Z");
    expect(saleDateIso("2026-11-03", now)).toBe("2026-11-03T12:00:00.000Z");
    expect(saleDateIso("2026-12-25", now)).toBeNull();
    expect(saleDateIso("2023-05-01", now)).toBeNull();
    expect(saleDateIso("2026-02-30", now)).toBeNull();
  });
});

describe("registar pagamento MMpay: só com contacto antes da compra", () => {
  const pay = { paid_at: "2026-12-16T22:00:00Z" };
  it("venda direta sem lead nem recuperação não se pode pôr no Comercial", () => {
    expect(canClaimPayment(["daniel"], pay, [], [])).toBe(false);
  });
  it("o lead do cliente é da pessoa (responsável ou quem marcou a call)", () => {
    expect(canClaimPayment(["ana"], pay, [{ responsavel_id: "ana", call_scheduled_by: null }], [])).toBe(true);
    expect(canClaimPayment(["ana"], pay, [{ responsavel_id: "rui", call_scheduled_by: "ana" }], [])).toBe(true);
    expect(canClaimPayment(["ana"], pay, [{ responsavel_id: "rui", call_scheduled_by: "rui" }], [])).toBe(false);
  });
  it("recuperação com resposta até 30 dias antes do pagamento", () => {
    expect(canClaimPayment(["daniel"], pay, [], [{ outcome: "interessado", contacted_by: "daniel", contacted_at: "2026-12-16T10:00:00Z" }])).toBe(true);
    expect(canClaimPayment(["daniel"], pay, [], [{ outcome: "nao_atendeu", contacted_by: "daniel", contacted_at: "2026-12-16T10:00:00Z" }])).toBe(false);
    expect(canClaimPayment(["daniel"], pay, [], [{ outcome: "interessado", contacted_by: "daniel", contacted_at: "2026-12-16T23:00:00Z" }])).toBe(false);
    expect(canClaimPayment(["daniel"], pay, [], [{ outcome: "interessado", contacted_by: "outro", contacted_at: "2026-12-16T10:00:00Z" }])).toBe(false);
  });
});

describe("canMoveSaleDate", () => {
  it("deixa acertar a data para um mês depois do pagamento", () => {
    expect(canMoveSaleDate("2026-11-30T19:38:00.000Z", "2026-12-01")).toBe(true);
    expect(canMoveSaleDate("2026-11-30T19:38:00.000Z", "2026-12-10")).toBe(true);
  });
  it("não deixa pôr a venda no mês do pagamento nem antes", () => {
    expect(canMoveSaleDate("2026-11-30T19:38:00.000Z", "2026-11-30")).toBe(false);
    expect(canMoveSaleDate("2026-11-30T19:38:00.000Z", "2026-10-15")).toBe(false);
  });
  it("usa o mês de Lisboa do pagamento e recusa dados inválidos", () => {
    // 30/11 às 23:30 UTC ainda é novembro em Lisboa (UTC+0 no inverno).
    expect(canMoveSaleDate("2026-11-30T23:30:00.000Z", "2026-12-01")).toBe(true);
    expect(canMoveSaleDate(null, "2026-12-01")).toBe(false);
    expect(canMoveSaleDate("2026-11-30T19:38:00.000Z", "1/12/2026")).toBe(false);
  });
});

