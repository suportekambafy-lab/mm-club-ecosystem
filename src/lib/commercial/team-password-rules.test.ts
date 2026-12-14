import { describe, expect, it } from "vitest";
import { teamPasswordProblem } from "./team-password-rules";

describe("teamPasswordProblem", () => {
  it("aceita 8 caracteres ou mais", () => {
    expect(teamPasswordProblem("abcd1234")).toBeNull();
    expect(teamPasswordProblem("Kp7m-Xr4b-Tq9z")).toBeNull();
    expect(teamPasswordProblem("uma frase com espaços")).toBeNull();
  });
  it("recusa menos de 8", () => {
    expect(teamPasswordProblem("abc123")).toMatch(/pelo menos 8/);
    expect(teamPasswordProblem("")).toMatch(/pelo menos 8/);
  });
  it("recusa espaços no início ou no fim", () => {
    expect(teamPasswordProblem(" abcd1234")).toMatch(/espaços/);
    expect(teamPasswordProblem("abcd1234 ")).toMatch(/espaços/);
  });
  it("recusa mais de 72 bytes (limite do Supabase)", () => {
    expect(teamPasswordProblem("a".repeat(72))).toBeNull();
    expect(teamPasswordProblem("a".repeat(73))).toMatch(/comprida/);
    expect(teamPasswordProblem("ç".repeat(37))).toMatch(/comprida/);
  });
});
