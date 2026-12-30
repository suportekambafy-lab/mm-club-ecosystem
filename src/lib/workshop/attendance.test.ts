import { describe, expect, it } from "vitest";
import { attendedLive, isAttendanceEvent, isOfferText, parseAttendancePayload, samePhone } from "./attendance";
import { SMS_MANUAL_PRESETS } from "./sms-rules";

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

describe("vagas só para quem participou", () => {
  const s = "2026-12-23T20:30:00.000Z";
  it("conta quem esteve na live da sua sessão", () => {
    expect(attendedLive("2026-12-23T20:31:00.000Z", s)).toBe(true);
    expect(attendedLive("2026-12-23T19:45:00.000Z", s)).toBe(true);
  });
  it("não conta quem faltou, quem só viu a gravação nem outra sessão", () => {
    expect(attendedLive(null, s)).toBe(false);
    expect(attendedLive(undefined, s)).toBe(false);
    expect(attendedLive("2026-12-24T09:00:00.000Z", s)).toBe(false);
    expect(attendedLive("2026-12-22T20:40:00.000Z", s)).toBe(false);
  });
  it("reconhece os textos com vagas ou pagamento", () => {
    for (const p of SMS_MANUAL_PRESETS) expect(isOfferText(p.text)).toBe(p.id === "vagas");
    expect(isOfferText("Olha: https://mmclub.pt/pagar/abc")).toBe(true);
  });
});
