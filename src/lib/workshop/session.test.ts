import { describe, expect, it } from "vitest";
import {
  lisbonDateTimeToUtc,
  normalizePhone,
  parseWhatsappGroupUrl,
  sessionDayMonth,
  sessionLabel,
  sessionPhase,
  workshopSessionFor,
} from "./session";

describe("workshopSessionFor (Lisboa)", () => {
  it("inverno: até às 18:30 entra hoje", () => {
    // 12/12 18:30 em Lisboa = 18:30 UTC (inverno)
    const s = workshopSessionFor(new Date("2026-12-12T18:30:30Z"));
    expect(s.date).toBe("2026-12-12");
    expect(s.time).toBe("20:30");
    expect(s.startsAt).toBe("2026-12-12T20:30:00.000Z");
  });
  it("inverno: depois das 18:30 passa para amanhã", () => {
    const s = workshopSessionFor(new Date("2026-12-12T18:31:00Z"));
    expect(s.date).toBe("2026-12-13");
    expect(s.startsAt).toBe("2026-12-13T20:30:00.000Z");
  });
  it("verão: corte às 18:30 de Lisboa = 17:30 UTC", () => {
    expect(workshopSessionFor(new Date("2026-07-10T17:29:00Z")).date).toBe("2026-07-10");
    expect(workshopSessionFor(new Date("2026-07-10T17:31:00Z")).date).toBe("2026-07-11");
    expect(workshopSessionFor(new Date("2026-07-10T10:00:00Z")).startsAt).toBe("2026-07-10T19:30:00.000Z");
  });
  it("vira o mês e o ano", () => {
    expect(workshopSessionFor(new Date("2026-12-31T22:00:00Z")).date).toBe("2027-01-01");
  });
  it("madrugada conta para o dia de Lisboa", () => {
    // 23:30 UTC de 12/07 = 00:30 de 13/07 em Lisboa
    expect(workshopSessionFor(new Date("2026-07-12T23:30:00Z")).date).toBe("2026-07-13");
  });
});

describe("rótulos e fases", () => {
  it("formata", () => {
    const now = new Date("2026-12-12T10:00:00Z");
    expect(sessionLabel("2026-12-12", "20:30", now)).toBe("Hoje às 20:30");
    expect(sessionLabel("2026-12-13", "20:30", now)).toBe("Amanhã às 20:30");
    expect(sessionLabel("2026-12-15", "20:30", now)).toBe("Terça-feira, 15/12 às 20:30");
    expect(sessionDayMonth("2026-01-05")).toBe("05/01");
  });
  it("fase", () => {
    const start = lisbonDateTimeToUtc("2026-12-12", "20:30");
    expect(sessionPhase(start, new Date("2026-12-12T20:00:00Z"))).toBe("upcoming");
    expect(sessionPhase(start, new Date("2026-12-12T21:00:00Z"))).toBe("live");
    expect(sessionPhase(start, new Date("2026-12-12T23:00:00Z"))).toBe("ended");
  });
});

describe("telefone e links", () => {
  it("normaliza", () => {
    expect(normalizePhone("+351 912 345 678")).toBe("+351912345678");
    expect(normalizePhone("0055 11 99999-0000")).toBe("+5511999990000");
  });
  it("aceita só links de grupo do WhatsApp", () => {
    expect(parseWhatsappGroupUrl("https://chat.whatsapp.com/AbCdEfGhIj12345?mode=r")).toBe("https://chat.whatsapp.com/AbCdEfGhIj12345");
    expect(parseWhatsappGroupUrl("chat.whatsapp.com/AbCdEfGhIj12345")).toBe("https://chat.whatsapp.com/AbCdEfGhIj12345");
    expect(parseWhatsappGroupUrl("https://evil.com/chat.whatsapp.com/x")).toBeNull();
    expect(parseWhatsappGroupUrl("https://wa.me/351912345678")).toBeNull();
  });
});

import { dateForTag, isSessionTag } from "./session";
describe("tags DD/MM", () => {
  it("valida", () => {
    expect(isSessionTag("14/12")).toBe(true);
    expect(isSessionTag("4/12")).toBe(false);
    expect(isSessionTag("32/01")).toBe(false);
  });
  it("data mais próxima", () => {
    expect(dateForTag("14/12", "2026-12-12")).toBe("2026-12-14");
    expect(dateForTag("02/01", "2026-12-30")).toBe("2027-01-02");
    expect(dateForTag("30/12", "2027-01-02")).toBe("2026-12-30");
  });
});
