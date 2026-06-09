import { describe, expect, it } from "vitest";
import type { Id } from "@/_generated/dataModel";
import { assembleFromAnalysis, assembleFromWorkers } from "@/report/pack";
import type { AnalysisResult } from "@/report/validators.report";
import {
  createTest,
  seedMetric,
  seedProject,
  seedRun,
  seedUser,
} from "./harness.helper";

const MAX_REFS = 8;

const getAnalysis = (
  runId: Id<"runs">,
  metricId: Id<"metrics">
): AnalysisResult => ({
  verdict: "failed",
  title: "Latency regression",
  summary: {
    headline: "Candidate regressed",
    body: "Candidate p99 moved beyond the baseline.",
  },
  evidence: [
    {
      kind: "run",
      id: runId,
      label: "Candidate run",
    },
    {
      kind: "metric",
      id: metricId,
      label: "Candidate p99",
    },
  ],
  steps: [],
  findings: [],
});

describe("assembleFromWorkers", () => {
  it("builds one EvidencePack from multiple worker results within budget", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId, {
      name: "candidate owners regression",
      startedAt: 1_779_876_000_000,
    });
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "http_req_duration",
      kind: "latency",
      stats: {
        count: 5,
        p99: 180,
      },
    });

    const pack = await owner.client.run(
      async (ctx) =>
        await assembleFromWorkers(ctx, [
          {
            domain: "history",
            evidence: [
              {
                kind: "run",
                id: runId,
                label: "Candidate run",
                relevance: 20,
              },
            ],
          },
          {
            domain: "metrics",
            evidence: [
              {
                kind: "metric",
                id: metricId,
                label: "Candidate p99",
                relevance: 30,
              },
            ],
          },
        ])
    );

    expect(pack).toMatchObject({
      verdict: "inconclusive",
      summary: {
        headline: "Project Q&A evidence",
      },
      budget: {
        maxRefs: MAX_REFS,
      },
    });
    expect(pack.evidence.map((ref) => ref.quote)).toEqual([
      "p99 = 180ms",
      "run candidate owners regression started 2026-05-27T10:00:00.000Z",
    ]);
  });

  it("preserves every worker ref exactly at budget", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runIds = await Promise.all(
      Array.from(
        { length: MAX_REFS },
        async (_, index) =>
          await seedRun(owner.client, projectId, {
            name: `candidate ${index}`,
            startedAt: 1_779_876_000_000 + index,
          })
      )
    );

    const pack = await owner.client.run(
      async (ctx) =>
        await assembleFromWorkers(ctx, [
          {
            domain: "history",
            evidence: runIds.map((id, index) => ({
              kind: "run" as const,
              id,
              label: `Run ${index}`,
              relevance: MAX_REFS - index,
            })),
          },
        ])
    );

    expect(pack.evidence.map((ref) => ref.label)).toEqual(
      Array.from({ length: MAX_REFS }, (_, index) => `Run ${index}`)
    );
  });

  it("drops the lowest-ranked worker ref one over budget", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runIds = await Promise.all(
      Array.from(
        { length: MAX_REFS + 1 },
        async (_, index) =>
          await seedRun(owner.client, projectId, {
            name: `candidate ${index}`,
            startedAt: 1_779_876_000_000 + index,
          })
      )
    );

    const pack = await owner.client.run(
      async (ctx) =>
        await assembleFromWorkers(ctx, [
          {
            domain: "history",
            evidence: runIds.map((id, index) => ({
              kind: "run" as const,
              id,
              label: `Run ${index}`,
              relevance: index === 0 ? 1 : 100 - index,
            })),
          },
        ])
    );

    expect(pack.evidence.map((ref) => ref.label)).not.toContain("Run 0");
    expect(pack.evidence).toHaveLength(MAX_REFS);
  });

  it("renders numeric worker quotes deterministically with exact unit and precision", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId);
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "http_req_duration",
      kind: "latency",
      stats: {
        count: 5,
        p95: 160.456,
      },
    });
    const results = [
      {
        domain: "metrics" as const,
        evidence: [
          {
            kind: "metric" as const,
            id: metricId,
            label: "Candidate p95",
            relevance: 1,
          },
        ],
      },
    ];

    const first = await owner.client.run(
      async (ctx) => await assembleFromWorkers(ctx, results)
    );
    const second = await owner.client.run(
      async (ctx) => await assembleFromWorkers(ctx, results)
    );

    expect(first.evidence[0]?.quote).toBe("p95 = 160.46ms");
    expect(second.evidence[0]?.quote).toBe(first.evidence[0]?.quote);
  });

  it("fails closed when worker evidence cannot be materialized", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId);
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "request_count",
      kind: "throughput",
      stats: {
        count: 5,
        rate: 0,
      },
    });

    await owner.client.run(async (ctx) => {
      await ctx.db.patch(metricId, {
        stats: {
          count: 5,
          rate: Number.NaN,
        },
      });
    });

    await expect(
      owner.client.run(
        async (ctx) =>
          await assembleFromWorkers(ctx, [
            {
              domain: "metrics",
              evidence: [
                {
                  kind: "metric",
                  id: metricId,
                  label: "Request rate",
                  relevance: 1,
                },
              ],
            },
          ])
      )
    ).rejects.toThrow("Evidence source cannot be materialized");
  });
});

describe("assembleFromAnalysis", () => {
  it("materializes quotes for analysis evidence from source rows", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId, {
      name: "candidate owners regression",
      startedAt: 1_779_876_000_000,
    });
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "http_req_duration",
      kind: "latency",
      stats: {
        count: 5,
        p50: 120,
        p95: 160,
        p99: 180,
        mean: 140,
      },
    });

    const pack = await owner.client.run(
      async (ctx) =>
        await assembleFromAnalysis(ctx, getAnalysis(runId, metricId))
    );

    expect(pack.evidence.map((ref) => ref.quote)).toEqual([
      "run candidate owners regression started 2026-05-27T10:00:00.000Z",
      "p50 = 120ms, p95 = 160ms, p99 = 180ms, mean = 140ms",
    ]);
  });

  it("renders numeric quotes deterministically with exact unit and precision", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId);
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "http_req_duration",
      kind: "latency",
      stats: {
        count: 5,
        p95: 160.456,
      },
    });

    const first = await owner.client.run(
      async (ctx) =>
        await assembleFromAnalysis(ctx, getAnalysis(runId, metricId))
    );
    const second = await owner.client.run(
      async (ctx) =>
        await assembleFromAnalysis(ctx, getAnalysis(runId, metricId))
    );

    expect(first.evidence[1]?.quote).toBe("p95 = 160.46ms");
    expect(second.evidence[1]?.quote).toBe(first.evidence[1]?.quote);
  });

  it("preserves refs at budget and drops the final ref one over budget", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runIds = await Promise.all(
      Array.from(
        { length: MAX_REFS + 1 },
        async (_, index) =>
          await seedRun(owner.client, projectId, {
            name: `candidate ${index}`,
            startedAt: 1_779_876_000_000 + index,
          })
      )
    );
    const atBudget = {
      ...getAnalysis(runIds[0] as Id<"runs">, "metric-1" as Id<"metrics">),
      evidence: runIds.slice(0, MAX_REFS).map((id, index) => ({
        kind: "run" as const,
        id,
        label: `Run ${index}`,
      })),
    } satisfies AnalysisResult;
    const overBudget = {
      ...atBudget,
      evidence: runIds.map((id, index) => ({
        kind: "run" as const,
        id,
        label: `Run ${index}`,
      })),
    } satisfies AnalysisResult;

    const atBudgetPack = await owner.client.run(
      async (ctx) => await assembleFromAnalysis(ctx, atBudget)
    );
    const overBudgetPack = await owner.client.run(
      async (ctx) => await assembleFromAnalysis(ctx, overBudget)
    );

    expect(atBudgetPack.evidence.map((ref) => ref.label)).toEqual(
      atBudget.evidence.map((ref) => ref.label)
    );
    expect(overBudgetPack.evidence.map((ref) => ref.label)).toEqual(
      overBudget.evidence.slice(0, MAX_REFS).map((ref) => ref.label)
    );
  });

  it("fails closed when a source value cannot be materialized", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId);
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "request_count",
      kind: "throughput",
      stats: {
        count: 5,
        rate: 0,
      },
    });

    await owner.client.run(async (ctx) => {
      await ctx.db.patch(metricId, {
        stats: {
          count: 5,
          rate: Number.NaN,
        },
      });
    });

    await expect(
      owner.client.run(
        async (ctx) =>
          await assembleFromAnalysis(ctx, getAnalysis(runId, metricId))
      )
    ).rejects.toThrow("Evidence source cannot be materialized");
  });

  it("redacts metric labels before they enter the evidence pack", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const projectId = await seedProject(owner.client, owner.user._id);
    const runId = await seedRun(owner.client, projectId);
    const metricId = await seedMetric(owner.client, projectId, runId, {
      name: "http_req_duration",
      kind: "latency",
      labels: {
        endpoint: "/owners",
        method: "GET",
        extra: {
          pod: "petclinic-7f9",
          region: "us-east",
        },
      },
      stats: {
        count: 5,
        p99: 180,
      },
    });

    const pack = await owner.client.run(
      async (ctx) =>
        await assembleFromAnalysis(ctx, getAnalysis(runId, metricId))
    );

    expect(pack.evidence[1]).toMatchObject({
      labels: {
        endpoint: "/owners",
        method: "GET",
      },
    });
    expect(JSON.stringify(pack)).not.toContain("petclinic-7f9");
    expect(JSON.stringify(pack)).not.toContain("us-east");
  });
});
