import { describe, expect, it } from "vitest";
import {
  buildTemplate, classifyError, freeformText, inviteCode, isOptOut, phoneCandidates, planWorkshopMessages, sendDeadline, windowOpen,
} from "./whatsapp-rules";

// Sessão de 20/12/2026 às 20:30 em Lisboa (inverno: UTC+0).
const sessionAt = "2026-12-20T20:30:00.000Z";
const base = { sessionAt, sessionDate: "2026-12-20" };

describe("planWorkshopMessages", () => {
  it("com Grupo VIP não agenda boas-vindas nem lembrete do grupo", () => {
    const plan = planWorkshopMessages({ ...base, createdAt: "2026-12-20T10:00:00.000Z" }, true);
    expect(plan.map((m) => m.kind)).toEqual(["prep_3h", "live", "recovery_d0", "recovery_d1"]);
  });
  it("sem grupo agenda boas-vindas +5 min e lembrete +30 min", () => {
    const plan = planWorkshopMessages({ ...base, createdAt: "2026-12-20T10:00:00.000Z" }, false);
    const at = Object.fromEntries(plan.map((m) => [m.kind, m.scheduledFor]));
    expect(at.welcome).toBe("2026-12-20T10:05:00.000Z");
    expect(at.grupo_lembrete).toBe("2026-12-20T10:30:00.000Z");
    expect(at.prep_3h).toBe("2026-12-20T17:30:00.000Z");
    expect(at.live).toBe("2026-12-20T20:28:00.000Z");
    expect(at.recovery_d0).toBe("2026-12-20T22:30:00.000Z");
    expect(at.recovery_d1).toBe("2026-12-21T13:30:00.000Z");
  });
  it("sem 3h15 de antecedência não há 'faltam 3 horas'", () => {
    const plan = planWorkshopMessages({ ...base, createdAt: "2026-12-20T17:20:00.000Z" }, true);
    expect(plan.some((m) => m.kind === "prep_3h")).toBe(false);
  });
  it("recovery_d1 respeita a hora de verão de Lisboa", () => {
    const plan = planWorkshopMessages({ sessionAt: "2026-07-10T19:30:00.000Z", sessionDate: "2026-07-10", createdAt: "2026-07-10T08:00:00.000Z" }, true);
    expect(plan.find((m) => m.kind === "recovery_d1")?.scheduledFor).toBe("2026-07-11T12:30:00.000Z");
  });
});

describe("envio", () => {
  it("janela aberta só com margem de 1 min", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    expect(windowOpen(null, now)).toBe(false);
    expect(windowOpen("2026-12-20T12:00:30Z", now)).toBe(false);
    expect(windowOpen("2026-12-20T15:00:00Z", now)).toBe(true);
  });
  it("live atrasada mais de 30 min já não sai", () => {
    expect(sendDeadline("live", "2026-12-20T20:28:00Z", sessionAt)).toBe(Date.parse("2026-12-20T21:00:00Z"));
  });
  it("classifica os erros da Meta", () => {
    expect(classifyError(400, 131047)).toBe("fallback_template");
    expect(classifyError(400, 131026)).toBe("invalid_number");
    expect(classifyError(429, 130429)).toBe("retry");
    expect(classifyError(0, null)).toBe("retry");
    expect(classifyError(400, 132001)).toBe("fail");
  });
  it("texto livre da live tem o nome e a sala", () => {
    const t = freeformText("live", { fullName: "ana maria", sessionAt, groupUrl: null });
    expect(t.startsWith("🔴 Ana, começámos!")).toBe(true);
    expect(t).toContain("globalstream.live/w/");
  });
  it("boas-vindas mostra Lisboa e Brasília", () => {
    expect(freeformText("welcome", { fullName: "Rui", sessionAt, groupUrl: null })).toContain("20:30 (Lisboa) / 17:30 (Brasília)");
  });
  it("template do lembrete leva o código do convite no botão", () => {
    const t = buildTemplate("grupo_lembrete", { fullName: "Rui", sessionAt, groupUrl: "https://chat.whatsapp.com/AbCdEfGhIjKlMn" }, { name: "x", lang: "pt_PT", recoveryD1ImageUrl: null });
    expect("error" in t).toBe(false);
    expect(JSON.stringify(t)).toContain("AbCdEfGhIjKlMn");
    expect("error" in buildTemplate("grupo_lembrete", { fullName: "Rui", sessionAt, groupUrl: null }, { name: "x", lang: "pt_PT", recoveryD1ImageUrl: null })).toBe(true);
    expect(inviteCode("https://chat.whatsapp.com/invite/AbCdEfGhIjKlMn")).toBe("AbCdEfGhIjKlMn");
  });
  it("Brasil: número com e sem o 9", () => {
    expect(phoneCandidates("551199998888")).toEqual(["+551199998888", "+5511999998888"]);
    expect(phoneCandidates("351912345678")).toEqual(["+351912345678"]);
  });
  it("SAIR pausa as mensagens", () => {
    expect(isOptOut(" sair ")).toBe(true);
    expect(isOptOut("quero sair cedo")).toBe(false);
  });
});

import { parseSenders, senderFor } from "./whatsapp-rules";
describe("dois números", () => {
  const senders = parseSenders("1220982041103642:+351924172102, 1288728164318453:+351910739639");
  it("lê ids e rótulos", () => {
    expect(senders).toEqual([{ id: "1220982041103642", label: "+351924172102" }, { id: "1288728164318453", label: "+351910739639" }]);
  });
  it("divide perto de 50/50 e é sempre o mesmo para a mesma pessoa", () => {
    const ids = Array.from({ length: 2000 }, () => crypto.randomUUID());
    const a = ids.filter((id) => senderFor(id, senders)?.id === senders[0]!.id).length;
    expect(a).toBeGreaterThan(900);
    expect(a).toBeLessThan(1100);
    expect(senderFor(ids[0]!, senders)).toEqual(senderFor(ids[0]!, senders));
  });
});
