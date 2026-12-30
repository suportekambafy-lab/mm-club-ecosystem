import { describe, expect, it } from "vitest";
import { supportPushCopy, supportPushRecipients } from "./support-push";

const agent = (user_id: string, is_available: boolean, active = true) => ({
  user_id,
  active,
  is_available,
  last_seen_at: null,
});

describe("supportPushRecipients", () => {
  it("mensagem numa conversa assumida vai só para o atendente dessa conversa", () => {
    expect(
      supportPushRecipients({ kind: "agent_message", threadId: "t", agentId: "a1" }, [agent("a1", true), agent("a2", true)], ["admin"]),
    ).toEqual(["a1"]);
  });

  it("fila vai só para quem está de turno", () => {
    expect(
      supportPushRecipients({ kind: "queued", threadId: "t" }, [agent("a1", true), agent("a2", false), agent("a3", true, false)], ["admin"]),
    ).toEqual(["a1"]);
  });

  it("sem ninguém de turno, a fila não avisa, mas um pedido de pessoa avisa toda a equipa", () => {
    const agents = [agent("a1", false), agent("a2", false, false)];
    expect(supportPushRecipients({ kind: "queue_message", threadId: "t" }, agents, ["admin"])).toEqual([]);
    expect(supportPushRecipients({ kind: "escalated", threadId: "t" }, agents, ["admin", "a1"])).toEqual(["a1", "admin"]);
  });
});

describe("supportPushCopy", () => {
  it("encurta mensagens longas", () => {
    const c = supportPushCopy({ kind: "queued", threadId: "t" }, "Ana", "x".repeat(300));
    expect(c.body.length).toBeLessThan(130);
    expect(c.href).toBe("/atendimento?v=fila");
  });
});
