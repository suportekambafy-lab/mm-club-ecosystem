import { describe, expect, it } from "vitest";
import { PRICE_TEST_CHECKOUTS, PRICE_TEST_DAYS, PRICE_TEST_ROOMS, testCheckoutFor } from "./price-test";
import { WORKSHOP_SEQ_EMAILS } from "./seq-emails";
import { ownCheckout, ownLinks } from "./seq-tick.server";
import { parsePriceRoom, resolveLinks, type SegmentLinkRow } from "./segments";
import { WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL } from "./whatsapp-rules";
import { SMS_MANUAL_PRESETS, manualSmsText, smsText } from "./sms-rules";

const W = "https://www.globalstream.live/w/";
const row: SegmentLinkRow = {
  segment: "a", session_tag: "*", room_url: null, replay_url: null, group_url: null, checkout_url: "https://mmclub.pt/pagar/xt5jwutz",
} as SegmentLinkRow;

describe("teste de preços do workshop", () => {
  it("na data do teste toda a gente recebe o link do dia, com ou sem resposta ao orçamento", () => {
    for (const segment of ["a", "b", "c", null] as const) {
      expect(resolveLinks([row], segment, "2026-12-25").checkoutUrl).toBe(PRICE_TEST_CHECKOUTS[149]);
      expect(resolveLinks([row], segment, "2026-12-28").checkoutUrl).toBe(PRICE_TEST_CHECKOUTS[497]);
      expect(resolveLinks([row], segment, "2026-12-31").checkoutUrl).toBe(PRICE_TEST_CHECKOUTS[297]);
    }
  });
  it("fora do teste fica a regra normal", () => {
    expect(testCheckoutFor("2026-12-24")).toBeNull();
    expect(testCheckoutFor("2027-01-08")).toBeNull();
    expect(resolveLinks([row], "a", "2026-12-24").checkoutUrl).toBe(row.checkout_url);
    expect(resolveLinks([row], null, "2027-01-08").checkoutUrl).toBeNull();
  });
  it("cada preço tem três sessões (31/12 e 1/1 não contam)", () => {
    const days = Object.entries(PRICE_TEST_DAYS).filter(([d]) => d !== "2026-12-31" && d !== "2027-01-01");
    for (const p of [149, 197, 297, 497]) expect(days.filter(([, v]) => v === p)).toHaveLength(3);
  });
  it("os emails da oferta e o SMS levam só o link e o preço do dia", () => {
    for (const [price, url] of Object.entries(PRICE_TEST_CHECKOUTS)) {
      for (const n of ["8", "9", "10"]) {
        const html = ownCheckout(WORKSHOP_SEQ_EMAILS[n]!.html, url, Number(price) * 100);
        expect(html).toContain(url);
        expect(html).toContain(`<strong>${price} €</strong>`);
        expect(html).toContain("997 €");
        if (price !== "297") expect(html).not.toMatch(/297 €|4q9e2a65/);
      }
      const sms = manualSmsText(SMS_MANUAL_PRESETS[2].text, "Ana", undefined, url);
      expect(sms).toContain(url);
      expect(sms).not.toContain("m8syez5b");
    }
  });
  it("cada dia leva a sala e a gravação do seu preço, para toda a gente", () => {
    const room = (p: number) => `https://www.globalstream.live/w/sala-${p}`;
    const rows: SegmentLinkRow[] = [
      { segment: "a", session_tag: "*", room_url: "https://www.globalstream.live/w/sala-c", replay_url: "https://www.globalstream.live/w/replay-c", group_url: null },
      ...[149, 197, 497].map((p) => ({ segment: "price" as const, session_tag: String(p), room_url: room(p), group_url: null })),
    ];
    for (const segment of ["a", "b", "c", null] as const) {
      const r = resolveLinks(rows, segment, "2026-12-25");
      expect(r).toMatchObject({ roomUrl: room(149), replayUrl: `${room(149)}?replay=1` });
      expect(resolveLinks(rows, segment, "2026-12-28").roomUrl).toBe(room(497));
      for (const n of ["4", "5", "6", "7"]) {
        const html = ownLinks(WORKSHOP_SEQ_EMAILS[n]!.html, r);
        expect(html).toContain("sala-149");
        expect(html).not.toContain("novo-webinar-7d3as");
      }
    }
    // Sem sala guardada para esse preço, vale a do código; fora do teste, a regra normal.
    expect(resolveLinks(rows, null, "2026-12-27").roomUrl).toBe(PRICE_TEST_ROOMS[297]);
    expect(resolveLinks([], null, "2026-12-25")).toMatchObject({ roomUrl: `${W}workshop-marca-milionaria-1fa28`, replayUrl: `${W}workshop-marca-milionaria-1fa28?replay=1` });
    expect(resolveLinks([], null, "2026-12-24").replayUrl).toBe(WORKSHOP_REPLAY_URL);
    expect(resolveLinks(rows, null, "2026-12-24").roomUrl).toBe(WORKSHOP_ROOM_URL);
    expect(resolveLinks(rows, "a", "2026-12-24").roomUrl).toContain("sala-c");
  });
  it("o SMS da live de cada preço leva a sala desse dia e cabe numa mensagem", () => {
    for (const day of ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"]) {
      const { roomUrl } = resolveLinks([], "b", day);
      const sms = smsText("live", { fullName: "Maria Antonieta", sessionAt: `${day}T20:30:00.000Z`, groupUrl: null, roomUrl }) as string;
      expect(sms).toContain(roomUrl);
      expect(sms.length).toBeLessThanOrEqual(160);
    }
  });
  it("limpa o link da sala colado", () => {
    const ok = "https://www.globalstream.live/w/novo-webinar-x1";
    for (const v of [ok, ` ${ok}/ `, `${ok}?teste=1&replay=1`, "www.globalstream.live/w/novo-webinar-x1"]) expect(parsePriceRoom(v)).toBe(ok);
    for (const v of ["", "sala 149", "https://mmclub.pt/pagar/wk149mm7", "https://www.globalstream.live/admin/x", "https://globalstream.live.evil.pt/w/x"]) expect(parsePriceRoom(v)).toBeNull();
  });
});
