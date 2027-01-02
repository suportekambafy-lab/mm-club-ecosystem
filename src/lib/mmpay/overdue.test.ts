import { describe, expect, it } from "vitest";
import { nextOverdueEmail, overdueBlockSince, type OverdueCandidate } from "./overdue";

const now = new Date("2027-01-02T09:45:00Z");
const sub: OverdueCandidate = { status: "active", next_charge_at: "2026-12-26T15:41:27Z", last_charge_at: "2026-11-26T15:41:27Z", billing_interval: "month", billing_interval_count: 1, charges_count: 1, total_cycles: 2, viva_initial_order_code: "111" };
const fail = ["2026-12-16T16:06:40Z"];

describe("bloqueio por prestação em atraso", () => {
  it("bloqueia ao 7.º dia de calendário com o cartão recusado", () => expect(overdueBlockSince(sub, fail, now)).toBe(sub.next_charge_at));
  it("não bloqueia ao 6.º dia", () => expect(overdueBlockSince({ ...sub, next_charge_at: "2026-12-27T00:30:00Z" }, fail, now)).toBeNull());
  it("não bloqueia se o cartão nunca foi recusado", () => expect(overdueBlockSince(sub, [], now)).toBeNull());
  it("não bloqueia quem está em dia, pagou tudo, foi cancelado ou paga por fora", () => {
    expect(overdueBlockSince({ ...sub, next_charge_at: "2027-01-25T12:00:00Z" }, fail, now)).toBeNull();
    expect(overdueBlockSince({ ...sub, charges_count: 2 }, fail, now)).toBeNull();
    expect(overdueBlockSince({ ...sub, status: "cancelled" }, fail, now)).toBeNull();
    expect(overdueBlockSince({ ...sub, viva_initial_order_code: "manual-1" }, fail, now)).toBeNull();
  });
  it("em atraso sem nova tentativa marcada: conta desde o vencimento, não desde uma recusa antecipada", () => {
    const late = { ...sub, status: "past_due", next_charge_at: null };
    expect(overdueBlockSince(late, fail, now)).toBe("2026-12-26T15:41:27.000Z");
    expect(overdueBlockSince({ ...late, last_charge_at: "2026-11-30T10:00:00Z" }, fail, now)).toBeNull();
  });
});

describe("emails de prestação em atraso", () => {
  it("segue o calendário: 3 e 6 avisam, 7 bloqueia, 10, 14, 21 e 30 lembram, e depois para", () => {
    const sent: { kind: any; daysLate: number }[] = [];
    const log: string[] = [];
    for (let d = -2; d <= 60; d++) for (let hour = 0; hour < 3; hour++) {
      const kind = nextOverdueEmail(d, sent);
      if (kind) { sent.push({ kind, daysLate: d }); log.push(`${d}:${kind}`); }
    }
    expect(log).toEqual(["3:warning", "6:warning", "7:blocked", "10:reminder", "14:reminder", "21:reminder", "30:reminder"]);
  });
  it("apanhado tarde recebe só o aviso de bloqueio nesse dia", () => {
    expect(nextOverdueEmail(12, [])).toBe("blocked");
    expect(nextOverdueEmail(13, [{ kind: "blocked", daysLate: 12 }])).toBeNull();
    expect(nextOverdueEmail(14, [{ kind: "blocked", daysLate: 12 }])).toBe("reminder");
  });
});
