import { describe, expect, it } from "vitest";
import {
  REPLAY_ALL_PER_HOUR, REPLAY_PER_EMAIL_PER_DAY, REPLAY_SUBJECT, bearerFrom, buildReplayEmail, cleanName, maskEmail,
  normalizeVoiceEmail, replayBody, replayDecision, replayUrlFrom, replayUrlProblem, tokenMatches,
} from "./voice-replay-rules";

describe("Jade: enviar replay do workshop", () => {
  it("usa o mesmo token e a mesma validação de email do reenviar-acesso", () => {
    const t = "y".repeat(40);
    expect(tokenMatches(bearerFrom(`Bearer ${t}`), t)).toBe(true);
    expect(tokenMatches(bearerFrom("Bearer errado-errado-errado"), t)).toBe(false);
    expect(tokenMatches(bearerFrom(null), t)).toBe(false);
    expect(tokenMatches(bearerFrom(`Bearer ${t}`), undefined)).toBe(false);
    expect(normalizeVoiceEmail("  SabilaSampaio@Gmail.com ")).toBe("sabilasampaio@gmail.com");
    expect(normalizeVoiceEmail("sabila arroba gmail")).toBeNull();
  });

  it("mascara o email nos registos", () => {
    expect(maskEmail("sabilasampaio@gmail.com")).toBe("s***o@gmail.com");
    expect(maskEmail("ab@x.pt")).toBe("a***@x.pt");
    expect(maskEmail(null)).toBe("-");
    expect(maskEmail("semarroba")).toBe("***");
    expect(maskEmail("sabilasampaio@gmail.com")).not.toContain("sabilasampaio");
  });

  it("o link do replay vem da variável e tem de ser https", () => {
    expect(replayUrlFrom(undefined)).toBeNull();
    expect(replayUrlFrom("   ")).toBeNull();
    expect(replayUrlFrom("não é um link")).toBeNull();
    expect(replayUrlFrom("ftp://exemplo.com/x")).toBeNull();
    expect(replayUrlFrom(" https://mmclub.pt/replay ")).toBe("https://mmclub.pt/replay");
    expect(replayUrlFrom("http://exemplo.com/replay")).toBe("http://exemplo.com/replay");
    expect(replayUrlFrom("www.youtube.com/watch?v=abc")).toBe("https://www.youtube.com/watch?v=abc");
    expect(replayUrlFrom('"https://mmclub.pt/replay"')).toBe("https://mmclub.pt/replay");
    expect(replayUrlProblem(undefined)).toBe("em_falta");
    expect(replayUrlProblem("abc")).toBe("invalido");
    expect(replayUrlProblem("mmclub.pt/replay")).toBeNull();
  });

  it("limpa o nome", () => {
    expect(cleanName("  Sabila  ")).toBe("Sabila");
    expect(cleanName("<b>Ana</b>")).toBe("b Ana /b");
    expect(cleanName(undefined)).toBe("");
    expect(cleanName("x".repeat(100))).toHaveLength(60);
  });

  it("limites: 60 pedidos/hora, 3 envios/email/dia, nada repetido em 5 minutos", () => {
    const now = Date.parse("2026-12-14T15:00:00Z");
    const base = { requestsLastHour: 0, sentToEmailLastDay: 0, lastSentAt: null };
    expect(replayDecision(base, now)).toBe("enviar");
    expect(replayDecision({ ...base, requestsLastHour: REPLAY_ALL_PER_HOUR }, now)).toBe("limite");
    expect(replayDecision({ ...base, requestsLastHour: REPLAY_ALL_PER_HOUR - 1 }, now)).toBe("enviar");
    expect(replayDecision({ ...base, sentToEmailLastDay: REPLAY_PER_EMAIL_PER_DAY, lastSentAt: now - 60 * 60 * 1000 }, now)).toBe("limite");
    expect(replayDecision({ ...base, sentToEmailLastDay: 2, lastSentAt: now - 6 * 60 * 1000 }, now)).toBe("enviar");
    expect(replayDecision({ ...base, sentToEmailLastDay: 1, lastSentAt: now - 4 * 60 * 1000 }, now)).toBe("ja_enviado");
  });

  it("respostas só com estado (e detalhe quando o replay não está configurado)", () => {
    expect(replayBody("enviado")).toEqual({ estado: "enviado" });
    expect(replayBody("erro", "replay_nao_configurado")).toEqual({ estado: "erro", detalhe: "replay_nao_configurado" });
  });

  it("email com assunto, nome, link, botão e texto alternativo", () => {
    const url = "https://mmclub.pt/replay?a=1&b=2";
    const e = buildReplayEmail("Sabila", url);
    expect(e.subject).toBe("Sabila, aqui está a gravação do workshop Marca Milionária");
    expect(buildReplayEmail("", url).subject).toBe(REPLAY_SUBJECT);
    expect(e.text).toContain("Tal como falámos ao telefone");
    expect(e.text).toContain("só fica disponível durante alguns dias");
    expect(e.text).toContain("Olá Sabila,");
    expect(e.text).toContain(url);
    expect(e.text).toContain("Equipa MM Club");
    expect(e.html).toContain('href="https://mmclub.pt/replay?a=1&amp;b=2"');
    expect(e.html).toContain("Ver a gravação agora");
    expect(buildReplayEmail("", url).text.startsWith("Olá,")).toBe(true);
  });
});
