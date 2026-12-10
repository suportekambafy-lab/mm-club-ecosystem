import { describe, expect, it } from "vitest";
import { groupAbandoned } from "./recovery-rules";

const now = new Date("2026-11-28T12:00:00Z");
const a = (email: string, at: string, o: Partial<Parameters<typeof groupAbandoned>[0][number]> = {}) => ({ email, name: "Ana", phone: "+351", amount_cents: 19700, created_at: at, status: "pending", title: "Legacy", ...o });

describe("abandoned checkouts", () => {
  it("groups by email and drops people who paid afterwards or are still paying", () => {
    const r = groupAbandoned([
      a("Ana@x.pt ", "2026-11-27T10:00:00Z"),
      a("ana@x.pt", "2026-11-27T11:00:00Z", { amount_cents: 99700, title: "Mentoria" }),
      a("rui@x.pt", "2026-11-26T10:00:00Z"),
      a("new@x.pt", "2026-11-28T11:50:00Z"),
    ], [{ email: "rui@x.pt" }], now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ email: "ana@x.pt", attempts: 2, maxAmountCents: 99700, products: ["Legacy", "Mentoria"], lastAttemptAt: "2026-11-27T11:00:00Z" });
  });

  it("drops anyone who already bought, whatever the date, the link or the email used", () => {
    const r = groupAbandoned([
      a("ana@x.pt", "2026-11-27T10:00:00Z"),
      a("rui@x.pt", "2026-11-27T10:00:00Z", { phone: "+351 912 345 678" }),
      a("eva@x.pt", "2026-11-27T10:00:00Z", { phone: "+55 11 98888-7777" }),
    ], [{ email: " ANA@x.pt" }, { email: "outro@x.pt", phone: "00351912345678" }], now);
    expect(r.map(c => c.email)).toEqual(["eva@x.pt"]);
  });
});
