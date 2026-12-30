import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { WORKSHOP_SEGMENTS, parseCheckoutUrl, parseRoomUrl, resolveLinks, roomOf, segmentOf, welcomeAt, type SegmentLinkRow } from "./segments";
import { SMS_MANUAL_PRESETS, manualSmsText, smsText } from "./sms-rules";
import { ownCheckout, ownLinks } from "./seq-tick.server";
import { WORKSHOP_SEQ_EMAILS } from "./seq-emails";
import { WORKSHOP_CHECKOUT_URL, WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL, buildTemplate } from "./whatsapp-rules";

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
    // Sem resposta = links normais = Sala A (id interno "c").
    expect(["nada", "300_1000", "mais_3000", null, undefined].map(roomOf)).toEqual(["a", "b", "c", "c", "c"]);
  });
  it("data específica ganha a todas as sessões; sem links fica o normal", () => {
    expect(resolveLinks(rows, "c", "2026-12-23")).toEqual({ roomUrl: room, replayUrl: `${room}?teste=1&replay=1`, groupUrl: group, checkoutUrl: null });
    expect(resolveLinks(rows, "c", "2026-12-24")).toEqual({ roomUrl: dayRoom, replayUrl: `${room}?teste=1&replay=1`, groupUrl: group, checkoutUrl: null });
    const normal = { roomUrl: WORKSHOP_ROOM_URL, replayUrl: WORKSHOP_REPLAY_URL, groupUrl: null, checkoutUrl: null };
    expect(resolveLinks(rows, "a", "2026-12-23")).toEqual(normal);
    expect(resolveLinks(rows, null, "2026-12-23")).toEqual(normal);
  });
  it("o replay escrito ganha ao da sala, mesmo com a sala normal", () => {
    const own = "https://www.globalstream.live/w/replay-inicial";
    const r = resolveLinks([{ segment: "a", session_tag: "*", room_url: null, replay_url: own, group_url: null }], "a", "2026-12-23");
    expect(r).toEqual({ roomUrl: WORKSHOP_ROOM_URL, replayUrl: own, groupUrl: null, checkoutUrl: null });
    const html = ownLinks(WORKSHOP_SEQ_EMAILS["7"]!.html, r);
    expect(html).toContain("replay-inicial");
    expect(html).not.toContain("replay=1");
    expect(ownLinks(WORKSHOP_SEQ_EMAILS["5"]!.html, r)).toBe(WORKSHOP_SEQ_EMAILS["5"]!.html);
    const max = `https://x.pt/${"a".repeat(107)}`;
    const sms = smsText("recovery_d0", { fullName: "Ana", sessionAt, groupUrl: null, replayUrl: max }) as string;
    expect(sms).toContain(max);
    expect(sms.length).toBeLessThanOrEqual(160);
  });
  it("boas-vindas: logo com resposta, 5 min depois sem resposta", () => {
    const at = (answered: boolean) => new Date(welcomeAt("2026-12-23T13:00:00Z", answered)).toISOString();
    expect(at(true)).toBe("2026-12-23T13:00:00.000Z");
    expect(at(false)).toBe("2026-12-23T13:05:00.000Z");
  });
  it("valida o link da live", () => {
    expect(parseRoomUrl(` ${room} `)).toBe(room);
    expect(parseRoomUrl("http://x.pt")).toBeNull();
    expect(parseRoomUrl(`https://x.pt/${"a".repeat(100)}`)).toBeNull();
  });
});

describe("salas", () => {
  it("Sala A = maior orçamento, C = menor, sem mexer nos ids guardados", () => {
    const room = (i: string) => WORKSHOP_SEGMENTS.find((s) => s.id === segmentOf(i))?.label;
    expect(["mais_3000", "1000_3000", "300_1000", "ate_300", "nada"].map(room)).toEqual(["Sala A", "Sala A", "Sala B", "Sala C", "Sala C"]);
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
  it("link de pagamento do orçamento no SMS e nos emails de vagas abertas, com o preço desse link", () => {
    const pay = "https://mmclub.pt/pagar/abcd2345";
    const own = resolveLinks([{ segment: "b", session_tag: "*", room_url: null, checkout_url: pay, group_url: null }], "b", "2026-12-23");
    expect(own.checkoutUrl).toBe(pay);
    const vagas = manualSmsText(SMS_MANUAL_PRESETS[2].text, "Ana", own.roomUrl, own.checkoutUrl);
    expect(vagas).toContain(pay);
    expect(vagas).not.toContain("m8syez5b");
    expect(manualSmsText(SMS_MANUAL_PRESETS[2].text, "Ana")).toContain("m8syez5b");
    for (const k of ["recovery_d0", "recovery_d1"] as const) {
      const t = smsText(k, { fullName: "Ana", sessionAt, groupUrl: null, checkoutUrl: pay }) as string;
      expect(t).toContain(pay);
      expect(t.length).toBeLessThanOrEqual(160);
    }
    for (const n of ["8", "9", "10"]) {
      const html = WORKSHOP_SEQ_EMAILS[n]!.html;
      expect(html).toContain(WORKSHOP_CHECKOUT_URL);
      expect(ownCheckout(html, null, undefined)).toBe(html);
      const cheap = ownCheckout(html, pay, 14_700);
      expect(cheap).not.toContain("4q9e2a65");
      expect(cheap.split("abcd2345").length).toBe(html.split("4q9e2a65").length);
      expect(cheap).toContain("<strong>147 €</strong>");
      expect(cheap).toContain("997 €");
      expect(cheap).not.toContain("297 €");
      const dear = ownCheckout(html, pay, 150_000);
      expect(dear).not.toMatch(/997 €|297 €/);
      expect(ownCheckout(html, pay, undefined)).not.toMatch(/997 €|297 €/);
    }
  });
  it("só aceita links de pagamento do MMpay e limpa o que vem a mais", () => {
    expect(parseCheckoutUrl(" https://www.mmclub.pt/pagar/4q9e2a65?ref=x ")).toBe("https://mmclub.pt/pagar/4q9e2a65");
    for (const bad of ["https://buy.stripe.com/abc", "http://mmclub.pt/pagar/4q9e2a65", "https://mmclub.pt/pagar/", "https://mmclub.pt.x.com/pagar/4q9e2a65"]) expect(parseCheckoutUrl(bad)).toBeNull();
  });
  it("WhatsApp não manda o template com a sala errada", () => {
    expect(buildTemplate("live", { fullName: "Ana", sessionAt, groupUrl: null, roomUrl: room }, { name: "x", lang: "pt_PT", recoveryD1ImageUrl: null })).toHaveProperty("error");
  });
});
