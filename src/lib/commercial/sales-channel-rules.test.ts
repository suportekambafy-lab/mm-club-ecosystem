import { describe, expect, it } from "vitest";
import {
  LEAD_REF_PATTERN,
  generateLeadRef,
  leadPaymentUrl,
  summarizeByChannel,
} from "./sales-channel-rules";

describe("sales channel rules", () => {
  it("generates refs that match the accepted pattern", () => {
    for (let i = 0; i < 50; i++) expect(generateLeadRef()).toMatch(LEAD_REF_PATTERN);
    expect(generateLeadRef((n) => new Uint8Array(n))).toBe("AAAAAAAAAA");
  });

  it("builds the lead payment url", () => {
    expect(leadPaymentUrl("https://x.pt/", "AB12CD34", "abcdefghjk")).toBe(
      "https://x.pt/pagar/AB12CD34?ref=abcdefghjk",
    );
  });

  it("separates direct and closer sales without counting twice", () => {
    const r = summarizeByChannel(
      [
        { amount_cents: 19700, sale_channel: "direta", seller_id: null },
        { amount_cents: 99700, sale_channel: "closer", seller_id: "ana" },
        { amount_cents: 49700, sale_channel: "closer", seller_id: "rui" },
      ],
      [{ sale_amount_cents: 99700, sale_closed_by: "ana" }],
    );
    expect(r.direct).toEqual({ count: 1, cents: 19700 });
    expect(r.closer.count).toBe(3);
    expect(r.closer.cents).toBe(99700 + 49700 + 99700);
    expect(r.closer.viaLink).toEqual({ count: 2, cents: 149400 });
    expect(r.closer.manual).toEqual({ count: 1, cents: 99700 });
    expect(r.sellers).toEqual([
      { id: "ana", count: 2, cents: 199400 },
      { id: "rui", count: 1, cents: 49700 },
    ]);
  });

  it("treats payments without a channel as direct", () => {
    const r = summarizeByChannel([{ amount_cents: 100, sale_channel: null, seller_id: null }], []);
    expect(r.direct.count).toBe(1);
    expect(r.sellers).toEqual([]);
  });

  it("keeps support sales apart, with the AI ones counted on their own", () => {
    const r = summarizeByChannel(
      [
        { amount_cents: 19700, sale_channel: "direta", seller_id: null },
        { amount_cents: 99700, sale_channel: "suporte", seller_id: "ana" },
        { amount_cents: 4700, sale_channel: "suporte", seller_id: null },
        { amount_cents: 49700, sale_channel: "closer", seller_id: "rui" },
      ],
      [],
    );
    expect(r.direct).toEqual({ count: 1, cents: 19700 });
    expect(r.closer.count).toBe(1);
    expect(r.support.count).toBe(2);
    expect(r.support.cents).toBe(104400);
    expect(r.support.ai).toEqual({ count: 1, cents: 4700 });
    expect(r.support.agents).toEqual([{ id: "ana", count: 1, cents: 99700 }]);
    expect(r.sellers).toEqual([{ id: "rui", count: 1, cents: 49700 }]);
  });
});
