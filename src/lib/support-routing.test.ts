import { describe, expect, it } from "vitest";
import {
  AI_FALLBACK_SECONDS,
  isAgentOnline,
  routeMemberMessage,
  shouldAiCoverQueue,
  STALE_QUEUE_SECONDS,
  type AgentPresence,
  type SupportThreadState,
} from "./support-routing";

const NOW = Date.parse("2026-11-28T15:00:00Z");
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();

const agent = (id: string, over: Partial<AgentPresence> = {}): AgentPresence => ({
  user_id: id,
  active: true,
  is_available: true,
  last_seen_at: ago(10),
  ...over,
});

const thread = (over: Partial<SupportThreadState> = {}): SupportThreadState => ({
  status: "bot",
  assigned_agent_id: null,
  queued_at: null,
  ai_fallback_at: null,
  ...over,
});

describe("isAgentOnline", () => {
  it("needs active, available and a recent heartbeat", () => {
    expect(isAgentOnline(agent("a"), NOW)).toBe(true);
    expect(isAgentOnline(agent("a", { is_available: false }), NOW)).toBe(false);
    expect(isAgentOnline(agent("a", { active: false }), NOW)).toBe(false);
    expect(isAgentOnline(agent("a", { last_seen_at: ago(600) }), NOW)).toBe(false);
  });
});

describe("routeMemberMessage", () => {
  it("lets the AI answer when nobody is available", () => {
    expect(routeMemberMessage(null, [], NOW)).toEqual({ kind: "ai", keepQueued: false });
    expect(routeMemberMessage(thread(), [agent("a", { is_available: false })], NOW).kind).toBe(
      "ai",
    );
  });

  it("queues a new conversation and announces it when an agent is available", () => {
    expect(routeMemberMessage(thread(), [agent("a")], NOW)).toEqual({
      kind: "queue",
      announce: true,
      resetQueue: true,
    });
  });

  it("does not announce twice while still waiting", () => {
    const t = thread({ status: "queued", queued_at: ago(30) });
    expect(routeMemberMessage(t, [agent("a")], NOW)).toEqual({
      kind: "queue",
      announce: false,
      resetQueue: false,
    });
  });

  it("keeps the AI answering once it covered the queue", () => {
    const t = thread({ status: "queued", queued_at: ago(200), ai_fallback_at: ago(100) });
    expect(routeMemberMessage(t, [agent("a")], NOW)).toEqual({ kind: "ai", keepQueued: true });
  });

  it("treats an old queue entry as a new request", () => {
    const t = thread({
      status: "queued",
      queued_at: ago(STALE_QUEUE_SECONDS + 60),
      ai_fallback_at: ago(STALE_QUEUE_SECONDS),
    });
    expect(routeMemberMessage(t, [agent("a")], NOW)).toEqual({
      kind: "queue",
      announce: true,
      resetQueue: true,
    });
  });

  it("stays with the assigned agent while they are online", () => {
    const t = thread({ status: "active", assigned_agent_id: "a" });
    expect(routeMemberMessage(t, [agent("a")], NOW)).toEqual({ kind: "agent" });
  });

  it("stays with the assigned agent while the portal is open, even if marked unavailable", () => {
    const t = thread({ status: "active", assigned_agent_id: "a" });
    expect(routeMemberMessage(t, [agent("a", { is_available: false })], NOW)).toEqual({
      kind: "agent",
    });
  });

  it("goes back to the queue when the assigned agent left but others are online", () => {
    const t = thread({ status: "active", assigned_agent_id: "a" });
    const r = routeMemberMessage(t, [agent("a", { last_seen_at: ago(600) }), agent("b")], NOW);
    expect(r).toEqual({ kind: "queue", announce: true, resetQueue: true });
  });

  it("falls back to the AI, keeping it queued, when the assigned agent left and nobody else is online", () => {
    const t = thread({ status: "active", assigned_agent_id: "a" });
    expect(routeMemberMessage(t, [agent("a", { last_seen_at: ago(600) })], NOW)).toEqual({
      kind: "ai",
      keepQueued: true,
    });
  });

  it("reopens a closed conversation like a new one", () => {
    expect(routeMemberMessage(thread({ status: "closed" }), [agent("a")], NOW).kind).toBe("queue");
  });
});

describe("shouldAiCoverQueue", () => {
  const queued = thread({ status: "queued", queued_at: ago(AI_FALLBACK_SECONDS + 1) });
  it("covers after the wait when the member is waiting for an answer", () => {
    expect(shouldAiCoverQueue(queued, "user", NOW)).toBe(true);
  });
  it("waits before the deadline", () => {
    expect(shouldAiCoverQueue(thread({ status: "queued", queued_at: ago(10) }), "user", NOW)).toBe(
      false,
    );
  });
  it("never covers an assigned or already covered conversation, or one already answered", () => {
    expect(shouldAiCoverQueue({ ...queued, assigned_agent_id: "a" }, "user", NOW)).toBe(false);
    expect(shouldAiCoverQueue({ ...queued, ai_fallback_at: ago(5) }, "user", NOW)).toBe(false);
    expect(shouldAiCoverQueue(queued, "agent", NOW)).toBe(false);
    expect(shouldAiCoverQueue(queued, "system", NOW)).toBe(false);
  });
});
