import { describe, expect, it } from "vitest";
import { visibleLeadsFor } from "./lead-visibility";

const leads = [
  { id: "free", responsavel_id: null },
  { id: "mine", responsavel_id: "closer1", call_booked_at: "2026-12-14T10:00:00Z", sale_closed_by: "closer1", sale_amount_cents: 70000, sale_commission_cents: 7000, call_scheduled_by: "sdr1", sdr_commission_cents: 1000 },
  { id: "other", responsavel_id: "closer2", sale_closed_by: "closer2", sale_amount_cents: 50000, sale_commission_cents: 5000, call_scheduled_by: "sdr2", sdr_commission_cents: 900 },
];

describe("visibleLeadsFor", () => {
  it("super admin vê tudo", () => {
    expect(visibleLeadsFor(leads, { userId: "x", roles: ["admin"], superAdmin: true }).leads).toHaveLength(3);
  });
  it("closer só vê os seus e sem a comissão do SDR", () => {
    const r = visibleLeadsFor(leads, { userId: "closer1", roles: ["closer"], superAdmin: false });
    expect(r.closerOnly).toBe(true);
    expect(r.leads.map(l => l.id)).toEqual(["mine"]);
    expect(r.leads[0].sale_commission_cents).toBe(7000);
    expect(r.leads[0].sdr_commission_cents).toBeNull();
  });
  it("SDR vê leads livres e os que marcou, sem a comissão do closer", () => {
    const r = visibleLeadsFor(leads, { userId: "sdr1", roles: ["sdr"], superAdmin: false });
    expect(r.leads.map(l => l.id)).toEqual(["free", "mine"]);
    expect(r.leads[1].sdr_commission_cents).toBe(1000);
    expect(r.leads[1].sale_commission_cents).toBeNull();
  });
  it("outro admin vê como closer", () => {
    expect(visibleLeadsFor(leads, { userId: "adm", roles: ["admin"], superAdmin: false }).leads).toHaveLength(0);
  });
  it("closer não vê leads dele sem call marcada", () => {
    const extra = [...leads, { id: "manual", responsavel_id: "closer1" }];
    expect(visibleLeadsFor(extra, { userId: "closer1", roles: ["closer"], superAdmin: false }).leads.map(l => l.id)).toEqual(["mine"]);
  });
});
