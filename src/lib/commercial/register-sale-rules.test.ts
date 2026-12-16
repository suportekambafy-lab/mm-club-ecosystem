import { describe, expect, it } from "vitest";
import { defaultPeople, nameSearchPatterns, parseEuros, pickLead, type LeadCandidate } from "./register-sale-rules";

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
