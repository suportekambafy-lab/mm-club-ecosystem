import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { classifyAiFailure } from "./ai-budget.server";

describe("classifyAiFailure", () => {
  it("fal: 402 and exhausted balance are no_balance", () => {
    expect(classifyAiFailure("fal", 402, "")).toBe("no_balance");
    expect(classifyAiFailure("fal", 403, '{"detail":"User is locked. Reason: Exhausted balance."}')).toBe("no_balance");
    expect(classifyAiFailure("fal", 401, '{"detail":"No user found for Key ID"}')).toBe("bad_key");
    expect(classifyAiFailure("fal", 400, '{"detail":"video too long"}')).toBeNull();
  });
  it("openai: quota vs bad key vs rate limit", () => {
    expect(classifyAiFailure("openai", 429, '{"error":{"code":"insufficient_quota"}}')).toBe("no_balance");
    expect(classifyAiFailure("openai", 401, '{"error":{"code":"invalid_api_key"}}')).toBe("bad_key");
    expect(classifyAiFailure("openai", 429, '{"error":{"code":"rate_limit_exceeded"}}')).toBeNull();
    expect(classifyAiFailure("openai", 400, '{"error":{"code":"moderation_blocked"}}')).toBeNull();
  });
  it("gemini: billing and key", () => {
    expect(classifyAiFailure("gemini", 429, "Your prepayment credits are depleted")).toBe("no_balance");
    expect(classifyAiFailure("gemini", 400, '{"reason":"API_KEY_INVALID"}')).toBe("bad_key");
    expect(classifyAiFailure("gemini", 429, "RESOURCE_EXHAUSTED: rate limit")).toBeNull();
  });
});
