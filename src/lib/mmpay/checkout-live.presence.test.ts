import { describe, expect, it } from "vitest";
import { Presence } from "@supabase/phoenix";
import PresenceAdapter from "@supabase/realtime-js/dist/main/phoenix/presenceAdapter.js";
import { mergeVisitors, stageCounts, visitorVisible, type CheckoutPresence, type CheckoutVisitor } from "./checkout-live";

// Reproduz a sequência real de mensagens de presença do Supabase (entrar, mudar de etapa, sair).
describe("Live View com mensagens de presença reais", () => {
  it("mantém etapas anteriores e quem saiu durante 5 minutos", () => {
    const P = Presence as unknown as { syncDiff: (s: object, d: object, onJoin: (k: string) => void, onLeave: (k: string) => void) => object };
    const A = PresenceAdapter as unknown as { transformState: (s: object) => Record<string, CheckoutPresence[]> };
    let raw: object = {};
    let v: Record<string, CheckoutVisitor> = {};
    let clock = Date.parse("2026-11-29T22:00:00Z");
    const meta = (stage: string, ref: string) => ({ code: "c", title: "Mentoria", method: "card", amountCents: 70000, currency: "eur", since: "2026-11-29T22:00:00Z", active: new Date(clock).toISOString(), stage, phx_ref: ref });
    const apply = (diff: object) => {
      const cb = () => { v = mergeVisitors(v, A.transformState(raw), clock); };
      raw = P.syncDiff(raw, diff, cb, cb);
      v = mergeVisitors(v, A.transformState(raw), clock); // sync
    };
    apply({ joins: { k1: { metas: [meta("viewing", "1")] } }, leaves: {} });
    clock += 60_000;
    apply({ joins: { k1: { metas: [meta("filling", "2")] } }, leaves: { k1: { metas: [meta("viewing", "1")] } } });
    expect(stageCounts(Object.values(v), clock)).toEqual({ viewing: 1, filling: 1, paying: 0 });
    clock += 30_000;
    apply({ joins: { k1: { metas: [meta("paying", "3")] } }, leaves: { k1: { metas: [meta("filling", "2")] } } });
    expect(stageCounts(Object.values(v), clock)).toEqual({ viewing: 1, filling: 1, paying: 1 });
    // vai para a Viva: o separador sai do site
    clock += 5_000;
    apply({ joins: {}, leaves: { k1: { metas: [meta("paying", "3")] } } });
    expect(stageCounts(Object.values(v), clock)).toEqual({ viewing: 1, filling: 1, paying: 1 });
    expect(visitorVisible(v.k1, clock + 4 * 60_000)).toBe(true);
    expect(visitorVisible(v.k1, clock + 5 * 60_000)).toBe(false);
  });
});

describe("página esquecida aberta", () => {
  it("deixa de aparecer ao fim de 1 hora no checkout, mesmo com atividade", async () => {
    const { mergeVisitors, visitorVisible, stageCounts } = await import("./checkout-live");
    const now = Date.parse("2026-11-30T10:00:00Z");
    const p = { code: "x", title: "MM Club Pro", stage: "viewing" as const, method: "card", amountCents: 100, currency: "EUR", since: "2026-11-30T00:00:00Z", active: "2026-11-30T09:59:00Z" };
    const v = mergeVisitors({}, { k: [p] }, now);
    expect(visitorVisible(v.k, now)).toBe(false);
    expect(stageCounts(Object.values(v), now).viewing).toBe(0);
    // Quando sai, não fica 5 minutos como "Saiu há".
    expect(mergeVisitors(v, {}, now + 1000)).toEqual({});
  });
});
