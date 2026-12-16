import { describe, expect, it } from "vitest";
import { DEFAULT_CALL_FILTERS, callTotals, filterCalls, lastHeldSession, recentSessions, type WorkshopCall } from "./workshop-calls-rules";

const row = (over: Partial<WorkshopCall>): WorkshopCall => ({ id: "1", name: "Ana Teste", email: "ana@exemplo.test", phone: "+351 910 000 001", sessionDate: "2026-12-14", sessionTime: "20:30", goal: null, createdAt: "2026-12-14T10:00:00Z", attendedAt: null, paid: false, ...over });
const rows = [
  row({ id: "a", attendedAt: "2026-12-14T20:40:00Z" }),
  row({ id: "b", name: "Bruno Só Inscrito", email: "bruno@exemplo.test", phone: "+351 910 000 002" }),
  row({ id: "c", name: "Carla Pagou", email: "carla@exemplo.test", phone: "+351 910 000 003", attendedAt: "2026-12-14T20:41:00Z", paid: true }),
];

describe("lista de chamadas do workshop", () => {
  it("por omissão mostra quem participou e ainda não pagou", () => {
    expect(filterCalls(rows, DEFAULT_CALL_FILTERS).map(r => r.id)).toEqual(["a"]);
  });
  it("os filtros alargam a lista", () => {
    expect(filterCalls(rows, { ...DEFAULT_CALL_FILTERS, attended: "all" }).map(r => r.id)).toEqual(["a", "b"]);
    expect(filterCalls(rows, { ...DEFAULT_CALL_FILTERS, attended: "all", paid: "all" })).toHaveLength(3);
    expect(filterCalls(rows, { ...DEFAULT_CALL_FILTERS, paid: "yes" }).map(r => r.id)).toEqual(["c"]);
  });
  it("procura por nome sem acentos, email ou telefone", () => {
    const all = { ...DEFAULT_CALL_FILTERS, attended: "all" as const, paid: "all" as const };
    expect(filterCalls(rows, { ...all, q: "so inscrito" }).map(r => r.id)).toEqual(["b"]);
    expect(filterCalls(rows, { ...all, q: "carla@" }).map(r => r.id)).toEqual(["c"]);
    expect(filterCalls(rows, { ...all, q: "910 000 002" }).map(r => r.id)).toEqual(["b"]);
  });
  it("conta inscritos, presenças, pagos e por ligar", () => {
    expect(callTotals(rows)).toEqual({ total: 3, attended: 2, paid: 1, toCall: 1 });
  });
  it("a última sessão realizada é a de hoje só depois das 20:30 de Lisboa", () => {
    expect(lastHeldSession(new Date("2026-12-16T09:50:00Z"))).toBe("2026-12-15");
    expect(lastHeldSession(new Date("2026-12-16T20:31:00Z"))).toBe("2026-12-16");
    expect(recentSessions(new Date("2026-12-16T09:50:00Z"), 3)).toEqual(["2026-12-15", "2026-12-14", "2026-12-13"]);
    // No verão Lisboa está 1 hora à frente de UTC: 19:31 UTC já são 20:31 em Lisboa.
    expect(lastHeldSession(new Date("2026-07-01T19:31:00Z"))).toBe("2026-07-01");
    expect(lastHeldSession(new Date("2026-07-01T19:00:00Z"))).toBe("2026-06-30");
  });
});
