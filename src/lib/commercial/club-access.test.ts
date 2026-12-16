import { describe, expect, it } from "vitest";
import { accessExpiry } from "./club-access.server";

describe("fim do acesso dado à mão", () => {
  it("0 meses é acesso sem fim", () => { expect(accessExpiry(0)).toBeNull(); });
  it("soma meses de calendário", () => {
    expect(accessExpiry(1, new Date("2026-12-16T10:00:00.000Z"))).toBe("2027-01-16T10:00:00.000Z");
    expect(accessExpiry(12, new Date("2026-12-16T10:00:00.000Z"))).toBe("2027-12-16T10:00:00.000Z");
  });
  it("no fim do mês fica no último dia, como na base de dados", () => {
    expect(accessExpiry(1, new Date("2027-01-31T08:30:00.000Z"))).toBe("2027-02-28T08:30:00.000Z");
    expect(accessExpiry(3, new Date("2026-11-30T08:30:00.000Z"))).toBe("2027-02-28T08:30:00.000Z");
  });
});
