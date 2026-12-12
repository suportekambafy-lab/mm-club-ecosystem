import { describe, expect, it } from "vitest";
import { HTTP_STATUS, bearerFrom, clientIpFrom, hasActiveAccess, normalizeVoiceEmail, tokenMatches, voiceBody } from "./voice-access-rules";

describe("agente de voz: reenviar acesso", () => {
  it("normaliza o email (trim + minúsculas) e recusa inválidos", () => {
    expect(normalizeVoiceEmail("  Aluno@Exemplo.COM ")).toBe("aluno@exemplo.com");
    expect(normalizeVoiceEmail("")).toBeNull();
    expect(normalizeVoiceEmail(undefined)).toBeNull();
    expect(normalizeVoiceEmail("sem-arroba.com")).toBeNull();
    expect(normalizeVoiceEmail("a b@x.com")).toBeNull();
    expect(normalizeVoiceEmail(123)).toBeNull();
  });
  it("só aceita o token certo, e nunca sem token configurado", () => {
    const t = "x".repeat(32);
    expect(tokenMatches(bearerFrom(`Bearer ${t}`), t)).toBe(true);
    expect(tokenMatches(bearerFrom(`bearer ${t}`), t)).toBe(true);
    expect(tokenMatches(bearerFrom(`Bearer ${t}y`), t)).toBe(false);
    expect(tokenMatches(bearerFrom(null), t)).toBe(false);
    expect(tokenMatches(bearerFrom(`Bearer ${t}`), undefined)).toBe(false);
    expect(tokenMatches("short", "short")).toBe(false);
  });
  it("acesso ativo = concessão sem fim ou com fim no futuro", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(hasActiveAccess([{ expires_at: null }], now)).toBe(true);
    expect(hasActiveAccess([{ expires_at: "2027-01-01T00:00:00Z" }], now)).toBe(true);
    expect(hasActiveAccess([{ expires_at: "2026-12-01T00:00:00Z" }], now)).toBe(false);
    expect(hasActiveAccess([], now)).toBe(false);
  });
  it("respostas só com ok e status", () => {
    expect(voiceBody("reenviado")).toEqual({ ok: true, status: "reenviado" });
    expect(voiceBody("nao_encontrado")).toEqual({ ok: false, status: "nao_encontrado" });
    expect([HTTP_STATUS.nao_autorizado, HTTP_STATUS.email_invalido, HTTP_STATUS.limite, HTTP_STATUS.erro]).toEqual([401, 400, 429, 500]);
  });
  it("IP pelo primeiro x-forwarded-for", () => {
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
  });
});
