import { describe, expect, it } from "vitest";
import { classifySmsError, parseSmsKinds, planSmsMessages, parseBatchIds, parseInvalidIndexes, smsPhone, smsSegments, smsText, toGsm7 } from "./sms-rules";
import { WA_KINDS } from "./whatsapp-rules";

const sessionAt = "2026-12-20T20:30:00.000Z";
const group = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv";

describe("texto do SMS", () => {
  it("tira acentos que o SMS normal não tem, mantém é/à", () => {
    expect(toGsm7("Olá João, já começámos às 20:30 🚀")).toBe("Ola Joao, ja comecamos as 20:30");
  });
  it("conta as partes", () => {
    expect(smsSegments("a".repeat(160))).toBe(1);
    expect(smsSegments("a".repeat(161))).toBe(2);
    expect(smsSegments("€".repeat(80))).toBe(1);
    expect(smsSegments("ã".repeat(71))).toBe(2);
  });
  it("todos os textos ficam no alfabeto do SMS normal e em 160 caracteres, mesmo com nome comprido", () => {
    for (const name of ["maria joão", "Maximilianoooooooo Silva", ""]) {
      for (const k of WA_KINDS) {
        const t = smsText(k, { fullName: name, sessionAt, groupUrl: group });
        expect(typeof t).toBe("string");
        expect(toGsm7(t as string)).toBe(t);
        expect((t as string).length).toBeLessThanOrEqual(160);
        expect(smsSegments(t as string)).toBe(1);
        expect(/^[\x20-\x7e\n]*$/.test(t as string)).toBe(true);
      }
    }
  });
  it("live leva o nome e a sala", () => {
    const t = smsText("live", { fullName: "ana", sessionAt, groupUrl: null }) as string;
    expect(t).toContain("Ana, estamos AO VIVO");
    expect(t).toContain("globalstream.live/w/");
  });
  it("lembrete do grupo sem link fica por enviar", () => {
    expect(smsText("grupo_lembrete", { fullName: "Rui", sessionAt, groupUrl: null })).toEqual({ error: "Sem link do Grupo VIP para esta sessão" });
  });
  it("boas-vindas com hora de Lisboa e Brasília", () => {
    expect(smsText("welcome", { fullName: "Rui", sessionAt, groupUrl: null })).toContain("dia 20/12 as 20:30 (Lisboa)");
  });
});

describe("IntegraX", () => {
  it("telefone E.164 sem +", () => {
    expect(smsPhone("+351 912 345 678")).toBe("351912345678");
    expect(smsPhone("0055 11 99999 0001")).toBe("5511999990001");
    expect(smsPhone("912")).toBeNull();
  });
  it("lê os ids do lote em várias formas", () => {
    expect(parseBatchIds({ data: [{ messageId: "a" }, { messageId: "b" }] }, 2)).toEqual(["a", "b"]);
    expect(parseBatchIds({ messages: [{ id: 1 }] }, 2)).toEqual(["1", null]);
    expect(parseBatchIds(["x", "y"], 2)).toEqual(["x", "y"]);
    expect(parseBatchIds({ success: true }, 1)).toEqual([null]);
  });
  it("posições recusadas", () => {
    expect(parseInvalidIndexes({ invalid_indexes: [0, 3] })).toEqual([0, 3]);
    expect(parseInvalidIndexes({ invalid_indexes: [{ index: 2 }] })).toEqual([2]);
  });
  it("erros temporários voltam a tentar", () => {
    expect(classifySmsError(0)).toBe("retry");
    expect(classifySmsError(503)).toBe("retry");
    expect(classifySmsError(400)).toBe("fail");
  });
});

describe("agenda dos SMS", () => {
  it("só boas-vindas, logo na inscrição, mesmo com Grupo VIP", () => {
    const plan = planSmsMessages({ sessionAt, sessionDate: "2026-12-20", createdAt: "2026-12-20T10:00:00.000Z" }, true, parseSmsKinds("welcome"));
    expect(plan).toEqual([{ kind: "welcome", scheduledFor: "2026-12-20T10:00:00.000Z" }]);
  });
  it("vazio = todos os tipos", () => {
    expect(parseSmsKinds("").size).toBe(6);
  });
});

describe("link do grupo", () => {
  it("usa o link curto do mmclub.pt (sem chat.whatsapp.com) e cabe em 160", () => {
    const t = smsText("welcome", { fullName: "Ana", sessionAt, groupUrl: "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv?mode=ems_copy_t" }) as string;
    expect(t).toMatch(/https:\/\/mmclub\.pt\/api\/public\/g\/\d{4}$/);
    expect(t).not.toContain("whatsapp.com");
    expect(t.length).toBeLessThanOrEqual(160);
  });
});
