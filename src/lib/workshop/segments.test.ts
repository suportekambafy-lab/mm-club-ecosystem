import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { hasSegmentGroups, parseRoomUrl, resolveLinks, segmentOf, type SegmentLinkRow } from "./segments";
import { SMS_MANUAL_PRESETS, manualSmsText, smsText } from "./sms-rules";
import { ownLinks } from "./seq-tick.server";
import { WORKSHOP_SEQ_EMAILS } from "./seq-emails";
import { WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL, buildTemplate } from "./whatsapp-rules";

const room = "https://www.globalstream.live/w/sala-avancada";
const dayRoom = "https://zoom.us/j/123";
const group = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv";
const rows: SegmentLinkRow[] = [
  { segment: "c", session_tag: "*", room_url: room, group_url: group },
  { segment: "c", session_tag: "24/12", room_url: dayRoom, group_url: null },
];
const sessionAt = "2026-12-23T20:30:00.000Z";

describe("grupos de investimento", () => {
  it("cada resposta vai para o seu grupo", () => {
    expect(["nada", "ate_300", "300_1000", "1000_3000", "mais_3000", null, "x"].map(segmentOf)).toEqual(["a", "a", "b", "c", "c", null, null]);
  });
  it("data específica ganha a todas as sessões; sem links fica o normal", () => {
    expect(resolveLinks(rows, "c", "2026-12-23")).toEqual({ roomUrl: room, replayUrl: `${room}?teste=1&replay=1`, groupUrl: group });
    expect(resolveLinks(rows, "c", "2026-12-24")).toEqual({ roomUrl: dayRoom, replayUrl: `${room}?teste=1&replay=1`, groupUrl: group });
    const normal = { roomUrl: WORKSHOP_ROOM_URL, replayUrl: WORKSHOP_REPLAY_URL, groupUrl: null };
    expect(resolveLinks(rows, "a", "2026-12-23")).toEqual(normal);
    expect(resolveLinks(rows, null, "2026-12-23")).toEqual(normal);
  });
  it("o replay escrito ganha ao da sala, mesmo com a sala normal", () => {
    const own = "https://www.globalstream.live/w/replay-inicial";
    const r = resolveLinks([{ segment: "a", session_tag: "*", room_url: null, replay_url: own, group_url: null }], "a", "2026-12-23");
    expect(r).toEqual({ roomUrl: WORKSHOP_ROOM_URL, replayUrl: own, groupUrl: null });
    const html = ownLinks(WORKSHOP_SEQ_EMAILS["7"]!.html, r);
    expect(html).toContain("replay-inicial");
    expect(html).not.toContain("replay=1");
    expect(ownLinks(WORKSHOP_SEQ_EMAILS["5"]!.html, r)).toBe(WORKSHOP_SEQ_EMAILS["5"]!.html);
    const max = `https://x.pt/${"a".repeat(107)}`;
    const sms = smsText("recovery_d0", { fullName: "Ana", sessionAt, groupUrl: null, replayUrl: max }) as string;
    expect(sms).toContain(max);
    expect(sms.length).toBeLessThanOrEqual(160);
  });
  it("só espera pela resposta quando há grupos próprios", () => {
    expect(hasSegmentGroups(rows, "2026-12-23")).toBe(true);
    expect(hasSegmentGroups([{ ...rows[0]!, group_url: null }], "2026-12-23")).toBe(false);
  });
  it("valida o link da live", () => {
    expect(parseRoomUrl(` ${room} `)).toBe(room);
    expect(parseRoomUrl("http://x.pt")).toBeNull();
    expect(parseRoomUrl(`https://x.pt/${"a".repeat(100)}`)).toBeNull();
  });
});

describe("links nas mensagens", () => {
  it("SMS com a sala, a gravação e o grupo próprios, sem cortar o link", () => {
    const long = `https://www.globalstream.live/w/${"a".repeat(68)}`;
    const c = { fullName: "Ana", sessionAt, groupUrl: group, groupSegment: "c" as const, roomUrl: long, replayUrl: `${long}?teste=1&replay=1` };
    expect(long.length).toBe(100);
    expect(smsText("live", c)).toContain(long);
    expect(smsText("recovery_d0", c)).toContain(`${long}?teste=1&replay=1`);
    expect(smsText("welcome", c)).toContain("https://mmclub.pt/api/public/g/2312c");
    for (const k of ["live", "recovery_d0", "welcome"] as const) expect((smsText(k, c) as string).length).toBeLessThanOrEqual(160);
    const m = manualSmsText(SMS_MANUAL_PRESETS[1].text, "Ana", long);
    expect(m).toContain(long);
    expect(m).not.toContain(WORKSHOP_ROOM_URL);
  });
  it("emails trocam sala e gravação; sem links próprios ficam iguais", () => {
    for (const t of Object.values(WORKSHOP_SEQ_EMAILS)) {
      expect(ownLinks(t.html, resolveLinks(rows, "a", "2026-12-23"))).toBe(t.html);
      const own = ownLinks(t.html, resolveLinks(rows, "c", "2026-12-23"));
      expect(own).not.toContain("novo-webinar-7d3as");
      expect(own.split("sala-avancada").length).toBe(t.html.split("novo-webinar-7d3as").length);
    }
    expect(ownLinks(WORKSHOP_SEQ_EMAILS["7"]!.html, resolveLinks(rows, "c", "2026-12-23"))).toContain("sala-avancada?teste=1&amp;replay=1");
  });
  it("WhatsApp não manda o template com a sala errada", () => {
    expect(buildTemplate("live", { fullName: "Ana", sessionAt, groupUrl: null, roomUrl: room }, { name: "x", lang: "pt_PT", recoveryD1ImageUrl: null })).toHaveProperty("error");
  });
});
