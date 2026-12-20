import { describe, expect, it } from "vitest";
import { boardStage, leadSource, nextAction, timeAgo, type PipelineLead } from "./pipeline-rules";
import * as pipelineExtra from "./pipeline-rules";

const lead = (patch: Partial<PipelineLead>): PipelineLead => ({ id: "1", status: "novo", created_at: "2026-12-11T08:00:00.000Z", ...patch });
const link = { amountCents: 49700, title: "MM Club", createdAt: "2026-12-10T10:00:00.000Z" };
const paid = { amountCents: 35000, paidAt: "2026-12-07T16:40:00.000Z", commercial: true };

describe("pipeline board", () => {
  it("keeps the recorded stage for new, contacted and booked leads", () => {
    expect(boardStage(lead({}))).toBe("novo");
    expect(boardStage(lead({ status: "em_contato" }))).toBe("em_contato");
    expect(boardStage(lead({ status: "call_marcada", call_scheduled_at: "2026-12-12T14:00:00.000Z" }))).toBe("call_marcada");
    expect(boardStage(lead({ status: "call_marcada", call_outcome: "remarcada" }))).toBe("call_marcada");
    expect(boardStage(lead({ status: "incompleto" }))).toBeNull();
  });

  it("splits booked calls by their result", () => {
    expect(boardStage(lead({ status: "call_marcada", call_outcome: "realizada" }))).toBe("call_realizada");
    expect(boardStage(lead({ status: "call_marcada", call_outcome: "faltou" }))).toBe("no_show");
  });

  it("shows a sent, unpaid link as follow-up after contact or a held call", () => {
    expect(boardStage(lead({ status: "em_contato" }), link)).toBe("follow_up");
    expect(boardStage(lead({ status: "call_marcada", call_outcome: "realizada" }), link)).toBe("follow_up");
    // Call ainda por acontecer: continua em Call marcada.
    expect(boardStage(lead({ status: "call_marcada", call_scheduled_at: "2026-12-12T14:00:00.000Z" }), link)).toBe("call_marcada");
  });

  it("moves an open lead that already paid to Sinal, and closed or lost leads to their own columns", () => {
    expect(boardStage(lead({ status: "call_marcada", call_outcome: "realizada" }), link, paid)).toBe("sinal");
    expect(boardStage(lead({ status: "em_contato" }), null, paid)).toBe("sinal");
    // Compra direta (lives, link genérico): o lead fica na coluna onde estava.
    expect(boardStage(lead({ status: "em_contato" }), null, { ...paid, commercial: false })).toBe("em_contato");
    expect(boardStage(lead({ status: "fechou" }), link, paid)).toBe("venda");
    expect(boardStage(lead({ status: "perdido" }), null, paid)).toBe("perdido");
  });

  it("says how long ago in minutes, hours and days", () => {
    const now = Date.parse("2026-12-11T12:00:00.000Z");
    expect(timeAgo("2026-12-11T11:59:40.000Z", now)).toBe("agora");
    expect(timeAgo("2026-12-11T11:30:00.000Z", now)).toBe("30 min");
    expect(timeAgo("2026-12-11T08:00:00.000Z", now)).toBe("4 h");
    expect(timeAgo("2026-12-10T11:00:00.000Z", now)).toBe("1 dia");
    expect(timeAgo("2026-12-03T12:00:00.000Z", now)).toBe("8 dias");
    expect(timeAgo("2026-10-01T12:00:00.000Z", now)).toBe("mais de 30 d");
  });

  it("asks for the right next step after a call result", () => {
    const now = Date.parse("2026-12-11T12:00:00.000Z");
    expect(nextAction(lead({ status: "call_marcada", call_outcome: "faltou", call_scheduled_at: "2026-12-10T14:00:00.000Z", updated_at: "2026-12-10T15:00:00.000Z" }), null, now)).toEqual({ label: "Faltou à call · remarcar", late: true });
    expect(nextAction(lead({ status: "call_marcada", call_outcome: "realizada", call_scheduled_at: "2026-12-10T14:00:00.000Z", updated_at: "2026-12-11T10:00:00.000Z" }), null, now).late).toBe(false);
  });
});

describe("perdidos no Kanban", () => {
  const now = Date.parse("2026-12-11T16:00:00.000Z");
  it("sai do quadro ao fim de 5 dias sem alterações", () => {
    expect(pipelineExtra.lostLongAgo({ status: "perdido", updated_at: "2026-12-05T10:00:00.000Z" }, now)).toBe(true);
    expect(pipelineExtra.lostLongAgo({ status: "perdido", updated_at: "2026-12-08T10:00:00.000Z" }, now)).toBe(false);
  });
  it("só se aplica a perdidos", () => {
    expect(pipelineExtra.lostLongAgo({ status: "em_contato", updated_at: "2026-11-01T10:00:00.000Z" }, now)).toBe(false);
  });
});


describe("leadSource para leads registados à mão", () => {
  const base = { id: "1", status: "novo", created_at: "2026-12-20T10:00:00Z" };
  it("mostra a origem escolhida", () => {
    expect(leadSource({ ...base, utm_source: "manual", utm_medium: "instagram" })).toBe("Manual · Instagram (DM)");
    expect(leadSource({ ...base, utm_source: "manual", utm_medium: "indicacao" })).toBe("Manual · Indicação");
  });
  it("leads manuais antigos sem origem continuam 'Criado pela equipa'", () => {
    expect(leadSource({ ...base, utm_source: "manual" })).toBe("Criado pela equipa");
  });
  it("leads do formulário não mudam", () => {
    expect(leadSource({ ...base, utm_source: "ig", utm_medium: "instagram" })).toBe("Aplicação · Instagram");
  });
});
