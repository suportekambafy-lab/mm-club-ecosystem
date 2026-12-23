import { describe, expect, it } from "vitest";
import { NO_FILTERS, filterWorkshopRows, matchPayments, periodRange, type WorkshopListRow } from "./list-rules";

const row = (o: Partial<WorkshopListRow>): WorkshopListRow => ({
  id: "1", full_name: "João Silva", email: "joao@x.pt", phone: "+351912345678", session_date: "2026-12-23", session_time: "20:30",
  goal: null, utm_source: null, utm_campaign: null, created_at: "2026-12-23T10:00:00Z", attended_at: null, investment: null, paid_at: null, ...o,
});

describe("periodRange", () => {
  it("calcula os períodos pela data de Lisboa", () => {
    expect(periodRange("ontem", "2027-01-01", "")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
    expect(periodRange("7dias", "2026-12-23", "")).toEqual({ from: "2026-12-17", to: "2026-12-23" });
    expect(periodRange("mes", "2027-02-10", "")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(periodRange("dia", "2026-12-23", "2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-14" });
    expect(periodRange("todas", "2026-12-23", "")).toEqual({ from: null, to: null });
  });
});

describe("filterWorkshopRows", () => {
  const rows = [
    row({ id: "a", investment: "mais_3000", attended_at: "2026-12-23T20:40:00Z", utm_source: "Instagram" }),
    row({ id: "b", full_name: "Ana Dias", email: "ana@x.pt", phone: "+5511987654321", investment: "nada", paid_at: "2026-12-23T22:00:00Z" }),
    row({ id: "c", full_name: "Rui Costa", email: "rui2@x.pt", phone: "+351960000000" }),
  ];
  const ids = (f: Partial<typeof NO_FILTERS>) => filterWorkshopRows(rows, { ...NO_FILTERS, ...f }).map((r) => r.id);
  it("junta os filtros", () => {
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ room: "c" })).toEqual(["a", "c"]);
    expect(ids({ room: "c", answered: "yes" })).toEqual(["a"]);
    expect(ids({ attended: "no", paid: "no" })).toEqual(["c"]);
    expect(ids({ source: "instagram" })).toEqual(["a"]);
    expect(ids({ source: "" })).toEqual(["b", "c"]);
  });
  it("procura por nome sem acentos, email e telefone", () => {
    expect(ids({ search: "joao s" })).toEqual(["a"]);
    expect(ids({ search: "912 345" })).toEqual(["a"]);
    expect(ids({ search: "rui2" })).toEqual(["c"]);
    expect(ids({ search: "+" })).toEqual([]);
  });
});

describe("matchPayments", () => {
  it("só conta pagamentos depois da inscrição, por email ou telefone", () => {
    const rows = [row({ id: "a" }), row({ id: "b", email: "b@x.pt", phone: "+351960000000" })];
    const m = matchPayments(rows, [
      { email: "JOAO@x.pt", phone: null, paid_at: "2026-12-20T10:00:00Z", created_at: "2026-12-20T10:00:00Z" },
      { email: "outro@x.pt", phone: "912345678", paid_at: "2026-12-23T22:00:00+00:00", created_at: "2026-12-23T21:59:00Z" },
    ]);
    expect([...m]).toEqual([["a", "2026-12-23T22:00:00+00:00"]]);
  });
});
