import { describe, expect, it } from "vitest";
import { isRestrictedCloser, statusChangeProblem, CLOSER_ONLY_MESSAGE, CALL_OUTCOME_FIRST_MESSAGE } from "./closer-rules";

const team = { restrictedCloser: false };
const closer = { restrictedCloser: true };

describe("isRestrictedCloser", () => {
  it("só o closer sem outros cargos", () => {
    expect(isRestrictedCloser(["closer"], false)).toBe(true);
    expect(isRestrictedCloser(["closer", "admin"], false)).toBe(false);
    expect(isRestrictedCloser(["sdr"], false)).toBe(false);
    expect(isRestrictedCloser(["closer"], true)).toBe(false);
  });
});

describe("statusChangeProblem", () => {
  it("não deixa sair de Call marcada sem resultado da call", () => {
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: null }, "em_contato", team)).toBe(CALL_OUTCOME_FIRST_MESSAGE);
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: null }, "perdido", team)).toBe(CALL_OUTCOME_FIRST_MESSAGE);
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: null }, "novo", team)).toBe(CALL_OUTCOME_FIRST_MESSAGE);
  });
  it("deixa fechar a venda, remarcar e sair depois do resultado", () => {
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: null }, "fechou", team)).toBeNull();
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: null }, "call_marcada", team)).toBeNull();
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: "faltou" }, "em_contato", team)).toBeNull();
  });
  it("closer só fecha a venda", () => {
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: "faltou" }, "perdido", closer)).toBe(CLOSER_ONLY_MESSAGE);
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: "realizada" }, "em_contato", closer)).toBe(CLOSER_ONLY_MESSAGE);
    expect(statusChangeProblem({ status: "call_marcada", call_outcome: null }, "fechou", closer)).toBeNull();
  });
  it("outros estados continuam livres para a equipa", () => {
    expect(statusChangeProblem({ status: "novo" }, "em_contato", team)).toBeNull();
    expect(statusChangeProblem({ status: "em_contato" }, "perdido", team)).toBeNull();
  });
});
