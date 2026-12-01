/**
 * Job queue worker.
 * Every consumer runs here: isolated, retried with exponential backoff,
 * and idempotent. A failing consumer never rolls back a payment.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { ConsumerName } from "@/lib/billing/consumers";
import { creditsConsumer } from "./handlers/credits.server";
import { emailConsumer } from "./handlers/email.server";
import { entitlementsConsumer } from "./handlers/entitlements.server";
import { notificationsConsumer } from "./handlers/notifications.server";
import { recoveryConsumer } from "./handlers/recovery.server";
import { timelineConsumer } from "./handlers/timeline.server";
import type { JobPayload, JobRow } from "./types";
import { globalstreamConsumer } from "./handlers/globalstream.server";
import { crmConsumer } from "./handlers/crm.server";

const HANDLERS: Record<ConsumerName, (p: JobPayload) => Promise<void>> = {
  entitlements: entitlementsConsumer,
  credits: creditsConsumer,
  timeline: timelineConsumer,
  email: emailConsumer,
  notifications: notificationsConsumer,
  recovery: recoveryConsumer,
  globalstream: globalstreamConsumer,
  crm: crmConsumer,
};

const BACKOFF_SECONDS = [10, 60, 300, 1800, 7200];

export type DrainResult = { processed: number; failed: number };

/** Claims and runs up to `limit` due jobs. Safe to call concurrently. */
export async function drainQueue(
  limit = 25,
  opts: { consumers?: readonly ConsumerName[]; jobIds?: readonly string[] } = {},
): Promise<DrainResult> {
  // Test deployments (e.g. a copy of production data) must never run real jobs.
  // A caller may still drain an explicit list of consumers (sale notifications)
  // without touching anything else in the queue.
  if (process.env.QUEUE_DISABLED === "1" && !opts.consumers?.length) {
    console.warn("[queue] QUEUE_DISABLED=1, not draining");
    return { processed: 0, failed: 0 };
  }
  const nowIso = new Date().toISOString();

  let query = supabaseAdmin
    .from("job_queue")
    .select("id, consumer, job_type, payload, attempts, max_attempts")
    .eq("status", "pending")
    .lte("run_after", nowIso);
  if (opts.consumers?.length) query = query.in("consumer", [...opts.consumers]);
  if (opts.jobIds) query = query.in("id", [...opts.jobIds]);
  const { data: candidates } = await query.order("run_after").limit(limit);

  let processed = 0;
  let failed = 0;

  for (const raw of (candidates ?? []) as unknown as JobRow[]) {
    // Optimistic lock: only one worker wins the transition to `processing`.
    const { data: claimed } = await supabaseAdmin
      .from("job_queue")
      .update({
        status: "running",
        locked_at: new Date().toISOString(),
        attempts: raw.attempts + 1,
      })
      .eq("id", raw.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    if (opts.consumers?.length && !opts.consumers.includes(raw.consumer as ConsumerName)) continue;
    const handler = HANDLERS[raw.consumer as ConsumerName];
    try {
      if (!handler) throw new Error(`Unknown consumer: ${raw.consumer}`);
      await handler(raw.payload ?? {});
      await supabaseAdmin
        .from("job_queue")
        .update({
          status: "done",
          completed_at: new Date().toISOString(),
          locked_at: null,
          last_error: null,
        })
        .eq("id", raw.id);
      processed += 1;
    } catch (err) {
      failed += 1;
      const attempts = raw.attempts + 1;
      const exhausted = attempts >= raw.max_attempts;
      const delay =
        BACKOFF_SECONDS[Math.min(attempts - 1, BACKOFF_SECONDS.length - 1)];
      await supabaseAdmin
        .from("job_queue")
        .update({
          status: exhausted ? "failed" : "pending",
          locked_at: null,
          run_after: new Date(Date.now() + delay * 1000).toISOString(),
          last_error: err instanceof Error ? err.message : String(err),
        })
        .eq("id", raw.id);
      console.error(`[queue] ${raw.consumer}/${raw.job_type} failed`, err);
    }
  }

  return { processed, failed };
}

/** Re-queues stuck jobs whose worker died mid-flight. */
export async function requeueStaleJobs(olderThanMinutes = 10): Promise<number> {
  const cutoff = new Date(
    Date.now() - olderThanMinutes * 60_000,
  ).toISOString();
  const { data } = await supabaseAdmin
    .from("job_queue")
    .update({ status: "pending", locked_at: null })
    .eq("status", "running")
    .lt("locked_at", cutoff)
    .select("id");
  return data?.length ?? 0;
}
