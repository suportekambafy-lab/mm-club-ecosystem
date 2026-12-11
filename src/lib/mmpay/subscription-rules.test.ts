import { describe, expect, it } from "vitest";
import { splitInstallments } from "./subscription-rules";
import * as manualRules from "./subscription-rules";

describe("splitInstallments", () => {
  it("divide 1 997 € em 2 prestações iguais", () => {
    expect(splitInstallments(199_700, 2)).toEqual([99_850, 99_850]);
  });

  it("distribui os cêntimos que sobram pelas primeiras prestações", () => {
    expect(splitInstallments(10_000, 3)).toEqual([3_334, 3_333, 3_333]);
  });

  it("a soma das prestações é sempre o total exato", () => {
    for (const [total, n] of [[199_700, 2], [10_000, 3], [49_701, 7], [100, 3]] as const) {
      const parts = splitInstallments(total, n);
      expect(parts).toHaveLength(n);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("nunca gera prestações negativas nem zero quando o total cobre o mínimo", () => {
    const parts = splitInstallments(600, 6);
    expect(parts.every((p) => p >= 100)).toBe(true);
  });
});

import { firstThenSplit as _fts, installmentAmounts as _ia, isValidSchedule as _ivs } from "./subscription-rules";
import { describe as _d, it as _it, expect as _e } from "vitest";
_d("prestações personalizadas", () => {
  _it("1.º valor diferente: 1997 € com 500 € hoje → resto dividido em 2", () => {
    _e(_fts(199700, 3, 50000)).toEqual([50000, 74850, 74850]);
  });
  _it("valor de cada mês é usado quando soma o total", () => {
    _e(_ia(100000, 3, [20000, 30000, 50000])).toEqual([20000, 30000, 50000]);
  });
  _it("plano que não soma o total é rejeitado e volta a partes iguais", () => {
    _e(_ivs([20000, 30000], 100000, 2)).toBe(false);
    _e(_ia(100000, 2, [20000, 30000])).toEqual([50000, 50000]);
  });
  _it("prestação abaixo de 1 € é inválida", () => {
    _e(_ivs([99950, 50], 100000, 2)).toBe(false);
  });
});

describe("assinaturas adicionadas à mão", () => {
  const start = new Date("2026-10-07T12:00:00.000Z");
  const now = new Date("2026-12-11T13:00:00.000Z");
  const base = { startedAt: start, interval: "month" as const, intervalCount: 1, amountCents: 35000, now };

  it("reconhece o prefixo manual", () => {
    expect(manualRules.isManualSubscription("manual-123")).toBe(true);
    expect(manualRules.isManualSubscription("7391028817263544")).toBe(false);
    expect(manualRules.isManualSubscription(null)).toBe(false);
  });

  it("data de cada prestação conta a partir do início, sem perder o dia do mês", () => {
    const d31 = new Date("2026-01-31T12:00:00.000Z");
    expect(manualRules.cycleDueDate(d31, "month", 1, 1).toISOString()).toBe("2026-01-31T12:00:00.000Z");
    expect(manualRules.cycleDueDate(d31, "month", 1, 2).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(manualRules.cycleDueDate(d31, "month", 1, 3).toISOString()).toBe("2026-03-31T12:00:00.000Z");
  });

  it("todas pagas: nasce concluída, com cada prestação datada no seu mês", () => {
    const plan = manualRules.manualSubscriptionPlan({ ...base, totalCycles: 2, paidCycles: 2 });
    expect(plan.status).toBe("completed");
    expect(plan.paidDates.map(d => d.toISOString().slice(0, 10))).toEqual(["2026-10-07", "2026-11-07"]);
    expect(plan.nextChargeAt).toBeNull();
    expect(plan.leftCents).toBe(0);
    expect(plan.totalAmountCents).toBe(70000);
  });

  it("prestação seguinte ainda por vencer: ativa, com a data certa", () => {
    const plan = manualRules.manualSubscriptionPlan({ ...base, totalCycles: 4, paidCycles: 3 });
    expect(plan.status).toBe("active");
    expect(plan.nextChargeAt?.toISOString().slice(0, 10)).toBe("2027-01-07");
    expect(plan.leftCents).toBe(35000);
  });

  it("prestação seguinte já vencida: nasce em atraso e sem data de cobrança automática", () => {
    const plan = manualRules.manualSubscriptionPlan({ ...base, totalCycles: 3, paidCycles: 1 });
    expect(plan.status).toBe("past_due");
    expect(plan.nextChargeAt).toBeNull();
    expect(plan.nextDueAt?.toISOString().slice(0, 10)).toBe("2026-11-07");
    expect(plan.leftCents).toBe(70000);
  });

  it("paga adiantada: a data do pagamento nunca fica no futuro", () => {
    const plan = manualRules.manualSubscriptionPlan({ ...base, totalCycles: 6, paidCycles: 5 });
    expect(plan.paidDates[4].toISOString()).toBe(now.toISOString());
    expect(plan.status).toBe("active");
  });

  it("sem fim definido e nunca paga mais do que o total", () => {
    expect(manualRules.manualSubscriptionPlan({ ...base, totalCycles: null, paidCycles: 2 }).totalAmountCents).toBeNull();
    expect(manualRules.manualSubscriptionPlan({ ...base, totalCycles: 2, paidCycles: 9 }).paidDates).toHaveLength(2);
  });
});

describe("tempo até à próxima cobrança", () => {
  const now = new Date("2026-12-11T13:55:00.000Z");
  it("conta dias de calendário em Lisboa", () => {
    expect(manualRules.daysUntil("2026-12-23T19:38:00.000Z", now)).toBe(12);
    expect(manualRules.daysUntil("2026-12-11T23:30:00.000Z", now)).toBe(0);
    expect(manualRules.daysUntil("2026-12-08T09:00:00.000Z", now)).toBe(-3);
  });
  it("escreve-o como se diz", () => {
    expect(manualRules.dueInLabel("2026-12-11T20:00:00.000Z", now)).toBe("hoje");
    expect(manualRules.dueInLabel("2026-12-12T08:00:00.000Z", now)).toBe("amanhã");
    expect(manualRules.dueInLabel("2026-12-23T19:38:00.000Z", now)).toBe("em 12 dias");
    expect(manualRules.dueInLabel("2026-12-10T08:00:00.000Z", now)).toBe("ontem");
    expect(manualRules.dueInLabel("2026-12-08T09:00:00.000Z", now)).toBe("há 3 dias");
  });
});

