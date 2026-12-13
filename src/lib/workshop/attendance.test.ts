import { describe, expect, it } from "vitest";
import { isAttendanceEvent, parseAttendancePayload, samePhone } from "./attendance";

describe("parseAttendancePayload", () => {
  it("reads a flat participant", () => {
    const r = parseAttendancePayload({ event: "attendee.joined", email: " Ana@Mail.com ", phone: "+351 912 345 678", name: "Ana" });
    expect(r.event).toBe("attendee.joined");
    expect(r.people).toEqual([{ email: "ana@mail.com", phone: "+351 912 345 678", name: "Ana" }]);
  });
  it("reads nested lead objects", () => {
    const r = parseAttendancePayload({ type: "participou", data: { lead: { email: "x@y.pt", telefone: "912345678" } } });
    expect(r.people[0]?.email).toBe("x@y.pt");
    expect(r.people[0]?.phone).toBe("912345678");
  });
  it("reads lists without duplicates", () => {
    const r = parseAttendancePayload({ participants: [{ email: "a@b.pt" }, { email: "A@b.pt" }, { phone: "+5511999998888" }] });
    expect(r.people).toHaveLength(2);
  });
});

describe("isAttendanceEvent", () => {
  it("ignores registrations and sales", () => {
    expect(isAttendanceEvent("lead.registered")).toBe(false);
    expect(isAttendanceEvent("inscricao")).toBe(false);
    expect(isAttendanceEvent("sale.approved")).toBe(false);
    expect(isAttendanceEvent("attendee_joined")).toBe(true);
    expect(isAttendanceEvent(null)).toBe(true);
  });
});

describe("samePhone", () => {
  it("matches with or without country code", () => {
    expect(samePhone("+351912345678", "912345678")).toBe(true);
    expect(samePhone("00351912345678", "+351 912 345 678")).toBe(true);
    expect(samePhone("+351912345678", "+351912345679")).toBe(false);
  });
});
