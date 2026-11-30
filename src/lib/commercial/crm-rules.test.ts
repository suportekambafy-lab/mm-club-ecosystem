import { describe, expect, it } from "vitest";
import { bucketByDay, deltaPercent, leadFunnel, previousRange } from "./dashboard-rules";
import { idleDays, initials, matchesView, nextAction, pipelineStage, type PipelineLead } from "./pipeline-rules";
import { buildLeadTimeline } from "./lead-timeline";

const now = Date.parse("2026-11-29T12:00:00Z");
const lead = (o: Partial<PipelineLead> = {}): PipelineLead => ({ id: "1", nome: "Ana Ribeiro", status: "novo", created_at: "2026-11-29T10:00:00Z", ...o });
const proposal = { amountCents: 70000, title: "Mentoria", createdAt: "2026-11-28T10:00:00Z" };

describe("pipeline", () => {
  it("uses the lead status as the column and flags unpaid links in the next action", () => {
    expect(pipelineStage(lead({ status: "em_contato" }))).toBe("em_contato");
    expect(pipelineStage(lead({ status: "incompleto" }))).toBeNull();
    expect(nextAction(lead({ status: "em_contato", updated_at: "2026-11-29T11:00:00Z" }), proposal, now)).toEqual({ label: "Link enviado · aguarda pagamento", late: false });
    expect(nextAction(lead({ status: "em_contato", created_at: "2026-11-25T10:00:00Z" }), proposal, now).late).toBe(true);
    expect(nextAction(lead({ status: "call_marcada", call_scheduled_at: "2026-11-30T10:00:00Z" }), proposal, now).label).toMatch(/^Call/);
  });

  it("flags leads without contact as late after a day", () => {
    expect(nextAction(lead(), null, now)).toEqual({ label: "Fazer o primeiro contacto", late: false });
    expect(nextAction(lead({ created_at: "2026-11-26T10:00:00Z" }), null, now)).toEqual({ label: "Sem contacto há 3 dias", late: true });
    expect(idleDays(lead({ created_at: "2026-11-20T10:00:00Z", last_contact_at: "2026-11-28T11:00:00Z" }), now)).toBe(1);
    expect(nextAction(lead({ status: "call_marcada", call_scheduled_at: "2026-11-29T09:00:00Z" }), null, now).late).toBe(true);
  });

  it("filters saved views", () => {
    expect(matchesView("meus", lead({ responsavel_id: "me" }), "me")).toBe(true);
    expect(matchesView("perfil_a", lead({ classificacao: "A" }), "me")).toBe(true);
    expect(matchesView("perfil_a", lead({ classificacao: "A", contact_outcome: "atendeu" }), "me")).toBe(false);
    expect(matchesView("parados", lead({ created_at: "2026-11-20T10:00:00Z" }), "me", null, now)).toBe(true);
    expect(initials("Pedro  Lukas Silva")).toBe("PS");
    expect(initials("")).toBe("MM");
  });
});

describe("dashboard", () => {
  it("buckets revenue per Lisbon day and compares with the previous range", () => {
    const days = bucketByDay([{ at: "2026-11-02T23:30:00Z", cents: 100 }, { at: "2026-11-03T08:00:00Z", cents: 50 }], "2026-11-01T00:00:00Z", "2026-11-04T00:00:00Z");
    expect(days.map(d => d.day)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(days[1].cents).toBe(100);
    expect(days[2].cents).toBe(50);
    expect(days.map(d => d.n)).toEqual([0, 1, 1]);
    expect(previousRange({ fromIso: "2026-11-10T00:00:00.000Z", toIso: "2026-11-20T00:00:00.000Z" })).toEqual({ fromIso: "2026-10-31T00:00:00.000Z", toIso: "2026-11-10T00:00:00.000Z" });
    expect(deltaPercent(120, 100)).toBe(20);
    expect(deltaPercent(5, 0)).toBeNull();
  });

  it("counts the funnel by how far each lead got", () => {
    const f = leadFunnel([{ status: "novo" }, { status: "incompleto" }, { status: "em_contato" }, { status: "call_marcada", call_booked_at: "x" }, { status: "fechou" }]);
    expect(f.map(s => s.n)).toEqual([4, 3, 2, 1, 1]);
  });
});

describe("timeline", () => {
  it("orders events newest first", () => {
    const t = buildLeadTimeline({ created_at: "2026-11-26T10:00:00Z", classificacao: "A", status: "fechou", sale_closed_at: "2026-11-28T10:00:00Z", sale_amount_cents: 70000, last_contact_at: "2026-11-27T10:00:00Z", contact_outcome: "atendeu" }, [{ body: "Quer começar já", created_at: "2026-11-27T12:00:00Z", author: "Lysa" }]);
    expect(t.map(e => e.kind)).toEqual(["fecho", "nota", "contacto", "aplicacao"]);
    expect(t[3].title).toBe("Aplicação recebida · Perfil A");
  });
});

describe("checkout presence", () => {
  it("drops visitors idle for 5 minutes", async () => {
    const { isActivePresence } = await import("@/lib/mmpay/checkout-live");
    const t = Date.parse("2026-11-29T22:00:00Z");
    expect(isActivePresence({ since: "2026-11-29T21:30:00Z", active: "2026-11-29T21:57:00Z" }, t)).toBe(true);
    expect(isActivePresence({ since: "2026-11-29T21:30:00Z", active: "2026-11-29T21:54:59Z" }, t)).toBe(false);
    expect(isActivePresence({ since: "2026-11-29T21:58:00Z" }, t)).toBe(true);
    expect(isActivePresence({ since: "bad" }, t)).toBe(false);
    // Página esquecida aberta há mais de 1 hora: não conta, mesmo com atividade recente.
    expect(isActivePresence({ since: "2026-11-29T12:00:00Z", active: "2026-11-29T21:58:00Z" }, t)).toBe(false);
  });
});

describe("checkout visitors (Shopify-style 5 minutes)", () => {
  it("keeps people who left for 5 minutes and counts earlier stages", async () => {
    const { mergeVisitors, stageCounts, visitorVisible } = await import("@/lib/mmpay/checkout-live");
    const t0 = Date.parse("2026-11-29T22:00:00Z");
    const base = { code: "x", title: "Mentoria", method: "card", amountCents: 100, currency: "eur", since: "2026-11-29T22:00:00Z", active: "2026-11-29T22:00:00Z" };
    let v = mergeVisitors({}, { a: [{ ...base, stage: "viewing" as const }] }, t0);
    v = mergeVisitors(v, { a: [{ ...base, stage: "filling" as const, active: "2026-11-29T22:01:00Z" }] }, t0 + 60_000);
    expect(stageCounts(Object.values(v), t0 + 60_000)).toEqual({ viewing: 1, filling: 1, paying: 0 });
    // fecha o separador às 22:02
    v = mergeVisitors(v, {}, t0 + 120_000);
    expect(visitorVisible(v.a, t0 + 120_000 + 4 * 60_000)).toBe(true);
    expect(stageCounts(Object.values(v), t0 + 120_000 + 4 * 60_000)).toEqual({ viewing: 0, filling: 1, paying: 0 });
    expect(visitorVisible(v.a, t0 + 120_000 + 5 * 60_000)).toBe(false);
    expect(Object.keys(mergeVisitors(v, {}, t0 + 120_000 + 5 * 60_000))).toEqual([]);
  });
});
