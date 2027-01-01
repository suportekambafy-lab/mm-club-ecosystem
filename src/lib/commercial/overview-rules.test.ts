import { describe, expect, it } from "vitest";
import { againstAverage, periodDays, callCounts, closerRows, contactCounts, dayByDay, forPerson, funnel, money, sdrRows, workedDays, type OvData } from "./overview-rules";

const NOW = Date.parse("2026-12-22T20:00:00.000Z");
const call = (id: string, at: string, outcome: string | null, closerId: string | null, sdrId: string | null, status = "call_marcada") => ({ id, name: id, at, outcome, closerId, sdrId, status });
const data: OvData = {
  calls: [
    call("a", "2026-12-01T15:00:00.000Z", "realizada", "c1", "s1"),
    call("b", "2026-12-01T16:00:00.000Z", "faltou", "c1", "s1"),
    call("c", "2026-12-09T16:00:00.000Z", null, "c1", "s2", "fechou"),
    call("d", "2026-12-10T16:00:00.000Z", null, "c2", "s2"),
    call("e", "2026-12-28T16:00:00.000Z", null, "c2", "s1"),
    call("f", "2026-12-15T16:00:00.000Z", "remarcada", "c2", null),
  ],
  leads: [
    { id: "a", createdAt: "2026-12-01T10:00:00.000Z", sdrId: "s1", closerId: "c1", hasCall: true, grade: "A" },
    { id: "x", createdAt: "2026-12-02T10:00:00.000Z", sdrId: null, closerId: null, hasCall: false, grade: "C" },
  ],
  contacts: [
    { actorId: "s1", leadId: "a", at: "2026-12-01T09:00:00.000Z", outcome: "contactei" },
    { actorId: "s1", leadId: "a", at: "2026-12-01T09:30:00.000Z", outcome: "atendeu" },
    { actorId: "s1", leadId: "b", at: "2026-12-01T10:00:00.000Z", outcome: "nao_atendeu" },
    { actorId: "s2", leadId: "c", at: "2026-12-08T10:00:00.000Z", outcome: "atendeu" },
  ],
  sales: [
    { at: "2026-12-09T17:00:00.000Z", grossCents: 99700, cents: 16800, firstCents: 16800, closerId: "c1", sdrId: "s2" },
    { at: "2026-12-01T18:00:00.000Z", grossCents: 49700, cents: 49700, firstCents: 49700, closerId: "c1", sdrId: "s1" },
  ],
  installments: [{ at: "2026-12-16T12:00:00.000Z", cents: 33233, closerId: "c2", sdrId: null }],
};

describe("callCounts", () => {
  it("as agendadas são a soma dos cinco resultados, e uma venda conta como realizada", () => {
    const c = callCounts(data.calls, NOW);
    expect(c).toEqual({ booked: 6, held: 2, noShow: 1, rescheduled: 1, pending: 1, upcoming: 1 });
    expect(c.held + c.noShow + c.rescheduled + c.pending + c.upcoming).toBe(c.booked);
  });
});

describe("contactCounts", () => {
  it("conta leads (não registos) nas conversas e respostas, e registos nas ligações", () => {
    expect(contactCounts(data.contacts)).toEqual({ talks: 3, answered: 2, phoneCalls: 3, phoneAnswered: 2 });
  });
});

describe("money", () => {
  it("bruto é o contratado; líquido é a entrada das vendas mais as prestações pagas no período", () => {
    expect(money(data)).toEqual({ sales: 2, grossCents: 149400, cashCents: 16800 + 49700 + 33233, ticketCents: 74700, signals: 1, signalsCents: 16800 });
    // Cobrança de uma assinatura sem fim definido: soma no bruto, sem mexer no ticket médio nem nas vendas.
    const later = { ...data, installments: data.installments.map(i => ({ ...i, renewal: true })) };
    expect(money(later)).toMatchObject({ sales: 2, grossCents: 149400 + 33233, cashCents: 16800 + 49700 + 33233, ticketCents: 74700 });
    expect(dayByDay(later, NOW).reduce((t, w) => t + w.total.grossCents, 0)).toBe(149400 + 33233);
  });
});

describe("funnel", () => {
  it("dá a taxa de cada passo em relação ao anterior", () => {
    const f = funnel(data, NOW);
    expect(f.map(s => s.n)).toEqual([2, 3, 2, 6, 2, 2]);
    expect(f[1].rate).toBeNull();
    expect(f[2].rate).toBeCloseTo(2 / 3);
    expect(f[4].rate).toBeCloseTo(2 / 6);
    expect(f[5].rate).toBe(1);
  });
});

describe("closerRows", () => {
  it("o total das linhas bate com os cartões", () => {
    const rows = closerRows(data, 10, NOW);
    expect(rows.map(r => r.id)).toEqual(["c1", "c2"]);
    expect(rows[0]).toMatchObject({ booked: 3, held: 2, noShow: 1, sales: 2, grossCents: 149400, cashCents: 66500, perDay: 0.2 });
    expect(rows[0].showRate).toBeCloseTo(2 / 3);
    expect(rows[1]).toMatchObject({ booked: 3, held: 0, pending: 1, upcoming: 1, rescheduled: 1, sales: 0, cashCents: 33233 });
    const m = money(data);
    expect(rows.reduce((t, r) => t + r.grossCents, 0)).toBe(m.grossCents);
    expect(rows.reduce((t, r) => t + r.cashCents, 0)).toBe(m.cashCents);
  });
  it("vendas sem closer aparecem numa linha própria, para o total bater", () => {
    const rows = closerRows({ ...data, calls: [], installments: [], sales: [{ ...data.sales[0], closerId: null }] }, 5, NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: null, sales: 1, grossCents: 99700 });
  });
});

describe("sdrRows", () => {
  it("junta contactos, calls marcadas e vendas de cada SDR", () => {
    const rows = sdrRows(data, NOW);
    expect(rows.map(r => r.id)).toEqual(["s1", "s2", null]);
    expect(rows[0]).toMatchObject({ talks: 2, phoneCalls: 2, booked: 3, held: 1, noShow: 1, sales: 1, grossCents: 49700 });
    expect(rows[0].answerRate).toBe(0.5);
    expect(rows[0].noShowRate).toBe(0.5);
    expect(rows[1]).toMatchObject({ talks: 1, booked: 2, held: 1, sales: 1 });
    expect(rows[2]).toMatchObject({ id: null, booked: 1, talks: 0 });
  });
});

describe("forPerson", () => {
  it("fica só com o que é da pessoa, como closer ou como SDR", () => {
    const d = forPerson(data, "s2");
    expect(d.calls.map(c => c.id)).toEqual(["c", "d"]);
    expect(d.sales).toHaveLength(1);
    expect(d.contacts).toHaveLength(1);
    expect(forPerson(data, null)).toBe(data);
  });
});

describe("dayByDay", () => {
  it("agrupa por semana do mês, do mais recente para o mais antigo, com totais", () => {
    const weeks = dayByDay(data, NOW);
    expect(weeks.map(w => w.label)).toEqual(["Semana 4 · 22–28 dez", "Semana 3 · 15–21 dez", "Semana 2 · 8–14 dez", "Semana 1 · 1–7 dez"]);
    expect(weeks[3].days).toHaveLength(1);
    expect(weeks[3].days[0]).toMatchObject({ day: "2026-12-01", label: "Terça, 01/12", booked: 2, held: 1, noShow: 1, sales: 1, grossCents: 49700, cashCents: 49700 });
    expect(weeks[2].total).toMatchObject({ booked: 2, held: 1, sales: 1, grossCents: 99700, cashCents: 16800 });
    expect(weeks[1].total).toMatchObject({ booked: 1, rescheduled: 1, cashCents: 33233 });
    const all = weeks.reduce((t, w) => t + w.total.cashCents, 0);
    expect(all).toBe(money(data).cashCents);
  });
  it("a última semana de um mês de 31 dias vai de 29 a 31", () => {
    const weeks = dayByDay({ ...data, sales: [], installments: [], calls: [call("z", "2026-12-30T15:00:00.000Z", null, null, null)] }, NOW);
    expect(weeks[0].label).toBe("Semana 5 · 29–31 dez");
  });
});

describe("workedDays", () => {
  it("conta de segunda a sábado e só até agora", () => {
    // 1 a 22 de dezembro de 2026 às 20h: 22 dias, menos os domingos 6, 13 e 20.
    expect(workedDays("2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", NOW)).toBe(19);
  });
});

describe("againstAverage", () => {
  it("marca acima e abaixo da média e ignora quem não tem valor", () => {
    expect(againstAverage([10, 2, null, 6])).toEqual(["up", "down", null, null]);
    expect(againstAverage([5, null])).toEqual([null, null]);
  });
});

describe("periodDays", () => {
  const now = new Date("2026-12-22T20:00:00.000Z"); // terça-feira
  it("a semana e o mês vão até ao fim, para incluir as calls por acontecer", () => {
    expect(periodDays("today", "", "", now)).toEqual({ from: "2026-12-22", to: "2026-12-22" });
    expect(periodDays("week", "", "", now)).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(periodDays("lastWeek", "", "", now)).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(periodDays("month", "", "", now)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodDays("lastMonth", "", "", now)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodDays("30", "", "", now)).toEqual({ from: "2026-11-23", to: "2026-12-22" });
  });
  it("o personalizado precisa das duas datas, pela ordem certa", () => {
    expect(periodDays("custom", "2026-12-05", "2026-12-10", now)).toEqual({ from: "2026-12-05", to: "2026-12-10" });
    expect(periodDays("custom", "2026-12-10", "2026-12-05", now)).toBeNull();
    expect(periodDays("custom", "", "2026-12-05", now)).toBeNull();
  });
  it("janeiro: o mês passado é dezembro do ano anterior", () => {
    expect(periodDays("lastMonth", "", "", new Date("2027-01-10T12:00:00.000Z"))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

