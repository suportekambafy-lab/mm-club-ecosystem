import { describe, expect, it } from "vitest";
import { matchesStudent, studyState } from "./progress-search";

const ana = {
  name: "Aná Silva",
  email: "Ana.Silva@x.pt",
  phones: ["+351 912 345 678"],
  courses: [],
};

describe("matchesStudent", () => {
  it("encontra por email, nome sem acentos e telefone", () => {
    for (const q of ["ana.silva@X.pt ", "ana silva", "912345678", "+351912345678", ""]) {
      expect(matchesStudent(ana, q)).toBe(true);
    }
  });
  it("não encontra outra pessoa", () => {
    expect(matchesStudent(ana, "rui@x.pt")).toBe(false);
    expect(matchesStudent(ana, "933333333")).toBe(false);
  });
});

describe("studyState", () => {
  it("distingue quem viu, quem só entrou, quem nunca entrou e quem não tem conta", () => {
    const base = { totalStarted: 0, lastSignInAt: null, hasAccount: true };
    expect(studyState({ ...base, totalStarted: 1 })).toBe("watched");
    expect(studyState({ ...base, lastSignInAt: "2027-01-01T00:00:00Z" })).toBe("opened");
    expect(studyState(base)).toBe("never_signed_in");
    expect(studyState({ ...base, hasAccount: false })).toBe("no_account");
  });
});
