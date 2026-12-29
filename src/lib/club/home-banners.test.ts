import { describe, expect, it } from "vitest";
import { greetingFor, isNewMember, isNewReplay, splitReplays } from "./home-banners";

describe("banners do Início", () => {
  it("saúda pela hora de Lisboa, incluindo a meia-noite", () => {
    expect(greetingFor(new Date("2026-12-29T00:30:00Z"))).toBe("Boa noite");
    expect(greetingFor(new Date("2026-12-29T11:00:00Z"))).toBe("Bom dia");
    expect(greetingFor(new Date("2026-07-01T12:30:00Z"))).toBe("Boa tarde");
    expect(greetingFor(new Date("2026-12-29T21:00:00Z"))).toBe("Boa noite");
  });
  it("só destaca uma live que já tem gravação e não a repete na lista", () => {
    const a = { status: "ended", recording_video_uid: null };
    const b = { status: "published", recording_video_uid: null };
    const c = { status: "ended", recording_video_uid: "x" };
    expect(splitReplays([a, b, c])).toEqual({ latest: b, rest: [a, c] });
    expect(splitReplays([a])).toEqual({ latest: null, rest: [a] });
  });
  it("novidades têm prazo", () => {
    const now = Date.parse("2026-12-29T12:00:00Z");
    expect(isNewMember("2026-12-20T12:00:00Z", now)).toBe(true);
    expect(isNewMember("2026-11-20T12:00:00Z", now)).toBe(false);
    expect(isNewMember(null, now)).toBe(false);
    expect(isNewReplay("2026-12-23T20:30:00Z", now)).toBe(true);
    expect(isNewReplay("2026-12-16T20:30:00Z", now)).toBe(false);
  });
});
