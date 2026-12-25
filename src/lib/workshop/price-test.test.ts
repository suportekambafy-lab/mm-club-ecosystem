import { describe, expect, it } from "vitest";
import { PRICE_TEST_CHECKOUTS, PRICE_TEST_DAYS, testCheckoutFor } from "./price-test";
import { WORKSHOP_SEQ_EMAILS } from "./seq-emails";
import { ownCheckout } from "./seq-tick.server";
import { resolveLinks, type SegmentLinkRow } from "./segments";
import { SMS_MANUAL_PRESETS, manualSmsText } from "./sms-rules";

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
});
