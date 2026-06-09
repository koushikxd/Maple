import { v } from "convex/values";
import { internalMutation } from "@/_generated/server";

/**
 * Idempotent dev seed. Creates a demo project (and one ready run with a couple
 * of metrics) so a freshly booted local stack is not empty.
 *
 * This is dev-only scaffolding invoked from the Docker init job via
 * `convex run seed:demo`. It bypasses auth on purpose: it inserts rows directly
 * rather than going through the `requireUser`-gated public mutations, because a
 * containerized boot has no logged-in user. The project is owned by a synthetic
 * `SEED_USER_ID`, so it is readable by id (the chat page scopes Q&A to
 * `CRUIZE_DEMO_PROJECT_ID`) but will NOT appear in a real signed-in user's
 * project list. Sign up and create your own project to see the full flow.
 */

const SEED_USER_ID = "seed-user";
const DEMO_SLUG = "demo";

export const demo = internalMutation({
  args: {},
  returns: v.id("projects"),
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("projects")
      .withIndex("by_userId_slug", (q) =>
        q.eq("userId", SEED_USER_ID).eq("slug", DEMO_SLUG)
      )
      .unique();

    if (existing) {
      return existing._id;
    }

    const now = Date.now();

    const projectId = await ctx.db.insert("projects", {
      userId: SEED_USER_ID,
      name: "Demo Project",
      slug: DEMO_SLUG,
      updatedAt: now,
    });

    const startedAt = now - 60_000;

    const runId = await ctx.db.insert("runs", {
      projectId,
      source: "k6",
      name: "Baseline load test",
      status: "ready",
      startedAt,
      endedAt: now,
      summary: {
        durationMs: 60_000,
        requestCount: 12_000,
        errorRate: 0.004,
        p95: 182,
      },
      updatedAt: now,
    });

    await ctx.db.insert("metrics", {
      projectId,
      runId,
      name: "http_req_duration",
      kind: "latency",
      unit: "ms",
      labels: { endpoint: "/api/checkout", method: "POST" },
      stats: { count: 12_000, p50: 94, p95: 182, p99: 274, mean: 108 },
    });

    await ctx.db.insert("metrics", {
      projectId,
      runId,
      name: "http_reqs",
      kind: "throughput",
      unit: "req/s",
      labels: { endpoint: "/api/checkout", method: "POST" },
      stats: { count: 12_000, rate: 200 },
    });

    return projectId;
  },
});
