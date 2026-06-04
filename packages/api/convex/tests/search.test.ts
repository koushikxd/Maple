import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/_generated/api";
import type { Doc, Id } from "@/_generated/dataModel";
import {
  createTest,
  seedArtifact,
  seedConnection,
  seedExtract,
  seedFinding,
  seedJob,
  seedMetric,
  seedProject,
  seedReport,
  seedRun,
  seedSeries,
  seedStep,
  seedUser,
  type Test,
  type TestUser,
} from "./harness.helper";
import { withPrometheusServer } from "./support/prometheus.helper";

type EvidenceRef = Doc<"reports">["evidence"][number];

type SearchSeed = {
  t: ReturnType<typeof createTest>;
  owner: TestUser;
  other: TestUser;
  projectId: Id<"projects">;
  otherProjectId: Id<"projects">;
  artifactId: Id<"artifacts">;
  otherArtifactId: Id<"artifacts">;
  runId: Id<"runs">;
  otherRunId: Id<"runs">;
  metricId: Id<"metrics">;
  otherMetricId: Id<"metrics">;
  reportId: Id<"reports">;
  jobId: Id<"jobs">;
  connectionId: Id<"connections">;
};

const SECRET_LEAK_PATTERN =
  /prom-token-secret|Cookie|User-Agent|ECONNREFUSED|127\.0\.0\.1/;

const seedSearch = async (): Promise<SearchSeed> => {
  const t = createTest();
  const owner = await seedUser(t);
  const other = await seedUser(t, { email: "other@example.test" });
  const projectId = await seedProject(owner.client, owner.user._id, {
    name: "PetClinic",
    slug: "petclinic",
  });
  const otherProjectId = await seedProject(other.client, other.user._id, {
    name: "Other",
    slug: "other",
  });
  const connectionId = await seedConnection(owner.client, projectId);
  const artifactId = await seedArtifact(owner.client, projectId, {
    name: "petclinic-k6.jsonl",
  });
  const otherArtifactId = await seedArtifact(other.client, otherProjectId, {
    name: "other-k6.jsonl",
  });
  const runId = await seedRun(owner.client, projectId, {
    artifactId,
    name: "candidate owners regression",
    startedAt: 1_779_876_000_000,
  });
  const baselineId = await seedRun(owner.client, projectId, {
    artifactId,
    name: "baseline owners healthy",
    startedAt: 1_779_875_000_000,
  });
  const otherRunId = await seedRun(other.client, otherProjectId, {
    artifactId: otherArtifactId,
    name: "foreign run",
    startedAt: 1_779_876_000_000,
  });
  const metricId = await seedMetric(owner.client, projectId, runId, {
    name: "http_req_duration",
    kind: "latency",
    labels: {
      endpoint: "/owners",
      method: "GET",
    },
  });
  await seedMetric(owner.client, projectId, runId, {
    name: "http_reqs",
    kind: "throughput",
    labels: {
      endpoint: "/owners",
    },
  });
  await seedMetric(owner.client, projectId, runId, {
    name: "process_cpu_seconds_total",
    kind: "infra",
    labels: {
      service: "petclinic",
    },
  });
  const otherMetricId = await seedMetric(
    other.client,
    otherProjectId,
    otherRunId,
    {
      name: "http_req_duration",
      kind: "latency",
      labels: {
        endpoint: "/owners",
      },
    }
  );

  for (let index = 0; index < 30; index += 1) {
    await seedSeries(owner.client, projectId, runId, metricId, {
      index,
      points: [{ t: 1_779_876_000_000 + index, v: 100 + index }],
    });
  }

  for (let index = 0; index < 24; index += 1) {
    await seedExtract(owner.client, projectId, artifactId, {
      text: `owners endpoint latency shifted at sample ${index}`,
      lineStart: 40 + index,
      lineEnd: 40 + index,
      index,
    });
  }

  await seedExtract(other.client, otherProjectId, otherArtifactId, {
    text: "owners endpoint latency shifted in another project",
    lineStart: 1,
    lineEnd: 1,
    index: 0,
  });

  const jobId = await seedJob(owner.client, projectId, {
    runId,
    step: "write",
  });
  const reportId = await seedReport(owner.client, projectId, {
    runId,
    baselineIds: [baselineId],
    jobId,
    verdict: "failed",
    evidence: [metricEvidence(metricId)],
  });
  await seedFinding(owner.client, projectId, {
    reportId,
    runId,
    metricId,
    evidence: [metricEvidence(metricId)],
  });
  await seedFinding(owner.client, projectId, {
    reportId,
    runId,
    metricId,
    status: "resolved",
    title: "Resolved older warning",
    evidence: [metricEvidence(metricId)],
  });
  for (let order = 0; order < 60; order += 1) {
    await seedStep(owner.client, projectId, {
      jobId,
      order,
      title: `Trace step ${order}`,
      evidence: [metricEvidence(metricId)],
    });
  }

  return {
    t,
    owner,
    other,
    projectId,
    otherProjectId,
    artifactId,
    otherArtifactId,
    runId,
    otherRunId,
    metricId,
    otherMetricId,
    reportId,
    jobId,
    connectionId,
  };
};

const metricEvidence = (id: Id<"metrics">): EvidenceRef => ({
  kind: "metric",
  id,
  label: "http_req_duration /owners",
});

const seedPrometheusSecret = async (
  client: Test,
  connectionId: Id<"connections">
) => {
  vi.stubEnv("CRUIZE_SECRET_KEY", "test-secret-key-with-at-least-32-bytes");

  await client.action(api.secrets.set, {
    connectionId,
    credential: {
      method: "bearer",
      token: "prom-token-secret",
    },
  });
};

const ids = <T extends { _id: string }>(items: T[]) =>
  items.map((item) => item._id);

const getEvidence = (value: unknown): EvidenceRef[] => {
  if (Array.isArray(value)) {
    return value.flatMap((item) => getEvidence(item));
  }

  if (!value || typeof value !== "object") {
    return [];
  }

  const record = value as Record<string, unknown>;
  const evidence = record.evidence;
  const nested = Object.values(record).flatMap((item) => getEvidence(item));

  if (isEvidence(record)) {
    return [record, ...nested];
  }

  if (Array.isArray(evidence)) {
    return [...evidence.filter(isEvidence), ...nested];
  }

  if (isEvidence(evidence)) {
    return [evidence, ...nested];
  }

  return nested;
};

const isEvidence = (value: unknown): value is EvidenceRef => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as Record<string, unknown>;

  return (
    typeof record.kind === "string" &&
    typeof record.id === "string" &&
    typeof record.label === "string" &&
    record.label.length > 0
  );
};

const getEvidenceError = (value: unknown) => {
  const evidence = getEvidence(value);

  if (evidence.length === 0) {
    return "Expected at least one evidence reference";
  }

  for (const item of evidence) {
    if (item.label.length === 0) {
      return "Expected evidence labels to be non-empty";
    }
  }

  return null;
};

const assertEvidence = (value: unknown) => {
  const error = getEvidenceError(value);

  if (error) {
    throw new Error(error);
  }
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("search behavior", () => {
  it("keeps search children scoped to the verified project", async () => {
    const seed = await seedSearch();

    const runs = await seed.owner.client.query(api.search.listRuns, {
      projectId: seed.projectId,
      limit: 99,
    });
    const metrics = await seed.owner.client.query(api.search.searchMetrics, {
      projectId: seed.projectId,
      text: "owners",
      limit: 99,
    });
    const extracts = await seed.owner.client.query(api.search.searchExtracts, {
      projectId: seed.projectId,
      text: "owners latency",
      limit: 99,
    });
    const artifact = await seed.owner.client.query(api.search.readArtifact, {
      projectId: seed.projectId,
      artifactId: seed.artifactId,
      startIndex: 3,
      limit: 99,
    });
    const series = await seed.owner.client.query(api.search.readSeries, {
      projectId: seed.projectId,
      metricId: seed.metricId,
      startIndex: 5,
      limit: 99,
    });
    const steps = await seed.owner.client.query(api.search.readSteps, {
      projectId: seed.projectId,
      jobId: seed.jobId,
      startOrder: 4,
      limit: 99,
    });

    expect(runs).toHaveLength(2);
    expect(ids(runs.map((item) => item.run))).not.toContain(seed.otherRunId);
    expect(metrics).toHaveLength(2);
    expect(ids(metrics.map((item) => item.metric))).not.toContain(
      seed.otherMetricId
    );
    expect(extracts).toHaveLength(10);
    expect(
      extracts.every((item) => item.extract.projectId === seed.projectId)
    ).toBe(true);
    expect(artifact.extracts).toHaveLength(20);
    expect(artifact.extracts[0]?.extract.index).toBe(3);
    expect(series.chunks).toHaveLength(20);
    expect(series.chunks[0]?.index).toBe(5);
    expect(steps.steps).toHaveLength(50);
    expect(steps.steps[0]?.step.order).toBe(4);

    await expect(
      seed.owner.client.query(api.search.getRun, {
        projectId: seed.projectId,
        runId: seed.otherRunId,
      })
    ).rejects.toThrow("Run not found");
    await expect(
      seed.owner.client.query(api.search.readSeries, {
        projectId: seed.projectId,
        metricId: seed.otherMetricId,
      })
    ).rejects.toThrow("Metric not found");
    await expect(
      seed.owner.client.query(api.search.readArtifact, {
        projectId: seed.projectId,
        artifactId: seed.otherArtifactId,
      })
    ).rejects.toThrow("Artifact not found");

    assertEvidence(runs);
    assertEvidence(metrics);
    assertEvidence(extracts);
    assertEvidence(artifact);
    assertEvidence(series);
    assertEvidence(steps);
  });

  it("keeps assistant answers stateless and evidence-cited", async () => {
    const seed = await seedSearch();

    const blank = await seed.owner.client.action(api.assistant.ask, {
      projectId: seed.projectId,
      question: "   ",
    });
    const answer = await seed.owner.client.action(api.assistant.ask, {
      projectId: seed.projectId,
      question: "Why did owners p95 latency regress?",
    });
    const writes = await seed.t.run(async (ctx) => {
      const jobs = await ctx.db.query("jobs").collect();
      const steps = await ctx.db.query("steps").collect();

      return { jobs, steps };
    });

    expect(blank).toEqual({
      answer: "Ask a project evidence question.",
      citations: [],
    });
    expect(answer.answer).toContain("stored project evidence");
    expect(answer.answer).toContain("no chat state was persisted");
    expect(answer.citations.length).toBeGreaterThan(0);
    expect(writes.jobs).toHaveLength(1);
    expect(writes.steps).toHaveLength(60);
    assertEvidence(answer.citations);
  });

  it("triggers Prometheus only for provider questions and reports provider failures safely", async () => {
    const seed = await seedSearch();
    const fetch = vi.fn(
      () =>
        new Response(
          JSON.stringify({
            status: "success",
            data: {
              resultType: "matrix",
              result: [],
            },
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("CRUIZE_PROMETHEUS_ALLOWED_HOSTS", "metrics.example.test");

    const stored = await seed.owner.client.action(api.assistant.ask, {
      projectId: seed.projectId,
      question: "Why did owners p95 latency regress?",
    });
    const live = await seed.owner.client.action(api.assistant.ask, {
      projectId: seed.projectId,
      question: "Check live Prometheus CPU for owners",
    });

    expect(stored.answer).not.toContain("prometheus provider status");
    expect(live.answer).toContain("prometheus provider status");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("fetches bounded Prometheus data with decrypted credentials and cited evidence", async () => {
    await withPrometheusServer(
      (_req, res) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {
                    __name__: "http_requests_total",
                    job: "petclinic",
                  },
                  values: [
                    [1_779_876_000, "10"],
                    [1_779_876_060, "20"],
                  ],
                },
              ],
            },
          })
        );
      },
      async (endpoint, requests) => {
        const seed = await seedSearch();
        await seed.t.run(async (ctx) => {
          await ctx.db.patch(seed.connectionId, {
            config: {
              kind: "prometheus",
              endpoint,
            },
          });
        });
        vi.stubEnv("CRUIZE_PROMETHEUS_ALLOWED_HOSTS", "127.0.0.1");
        await seedPrometheusSecret(seed.owner.client, seed.connectionId);

        const result = await seed.owner.client.action(
          api.search.queryPrometheus,
          {
            projectId: seed.projectId,
            connectionId: seed.connectionId,
            query: "rate(http_requests_total[5m])",
            start: 1_779_876_000_000,
            end: 1_779_876_060_000,
          }
        );

        expect(result).toEqual({
          provider: "prometheus",
          status: "ready",
          reason: "Fetched 1 Prometheus series.",
          evidence: [
            {
              kind: "connection",
              id: seed.connectionId,
              label: "http_requests_total job=petclinic",
              highlight: {
                kind: "time",
                start: 1_779_876_000_000,
                end: 1_779_876_060_000,
              },
            },
          ],
        });
        expect(requests).toEqual([
          {
            authorization: "Bearer prom-token-secret",
            pathname: "/api/v1/query_range",
            query: "rate(http_requests_total[5m])",
            start: "1779876000",
            end: "1779876060",
            step: "15s",
          },
        ]);
      }
    );
  });

  it("returns safe Prometheus provider errors for negative cases", async () => {
    const cases = [
      {
        name: "network error",
        env: "metrics.example.test",
        setup: async (seed: SearchSeed) => {
          await seedPrometheusSecret(seed.owner.client, seed.connectionId);
          vi.stubGlobal(
            "fetch",
            vi.fn(() => {
              throw new Error(
                "connect ECONNREFUSED 127.0.0.1 prom-token-secret Cookie=session User-Agent=test"
              );
            })
          );
        },
        reason: "Prometheus request failed.",
      },
      {
        name: "disallowed endpoint",
        env: "prometheus.internal",
        setup: async (seed: SearchSeed) => {
          await seedPrometheusSecret(seed.owner.client, seed.connectionId);
          await seed.t.run(async (ctx) => {
            await ctx.db.patch(seed.connectionId, {
              config: {
                kind: "prometheus",
                endpoint: "http://127.0.0.1:9090",
              },
            });
          });
          vi.stubGlobal(
            "fetch",
            vi.fn(() => new Response("{}"))
          );
        },
        reason: "Prometheus endpoint is not allowed.",
        fetches: 0,
      },
      {
        name: "redirect response",
        env: "metrics.example.test",
        setup: async (seed: SearchSeed) => {
          await seedPrometheusSecret(seed.owner.client, seed.connectionId);
          vi.stubGlobal(
            "fetch",
            vi.fn(() => Response.redirect("http://169.254.169.254/latest", 302))
          );
        },
        reason: "Prometheus request failed.",
      },
      {
        name: "oversized response",
        env: "metrics.example.test",
        setup: async (seed: SearchSeed) => {
          await seedPrometheusSecret(seed.owner.client, seed.connectionId);
          vi.stubGlobal(
            "fetch",
            vi.fn(
              () =>
                new Response("x".repeat(256 * 1024 + 1), {
                  headers: { "content-type": "application/json" },
                  status: 200,
                })
            )
          );
        },
        reason: "Prometheus response is too large.",
      },
      {
        name: "malformed response",
        env: "metrics.example.test",
        setup: async (seed: SearchSeed) => {
          await seedPrometheusSecret(seed.owner.client, seed.connectionId);
          vi.stubGlobal(
            "fetch",
            vi.fn(
              () =>
                new Response(
                  JSON.stringify({
                    status: "success",
                    data: {
                      resultType: "vector",
                      result: [],
                    },
                  }),
                  {
                    headers: { "content-type": "application/json" },
                    status: 200,
                  }
                )
            )
          );
        },
        reason: "Prometheus response is invalid.",
      },
    ] as const;

    for (const item of cases) {
      const seed = await seedSearch();
      vi.stubEnv("CRUIZE_PROMETHEUS_ALLOWED_HOSTS", item.env);
      await item.setup(seed);

      const result = await seed.owner.client.action(
        api.search.queryPrometheus,
        {
          projectId: seed.projectId,
          connectionId: seed.connectionId,
          query: "up",
          start: 1_779_876_000_000,
          end: 1_779_876_060_000,
        }
      );

      expect(result, item.name).toEqual({
        provider: "prometheus",
        status: "error",
        reason: item.reason,
        evidence: [],
      });
      expect(JSON.stringify(result), item.name).not.toMatch(
        SECRET_LEAK_PATTERN
      );

      if ("fetches" in item) {
        expect(fetch, item.name).toHaveBeenCalledTimes(item.fetches);
      }

      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("accepts a full allowed Prometheus window without tripping the point cap", async () => {
    const values = Array.from({ length: 241 }, (_, index) => [
      1_779_876_000 + index * 15,
      String(index),
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                resultType: "matrix",
                result: [
                  {
                    metric: {
                      __name__: "http_requests_total",
                    },
                    values,
                  },
                ],
              },
            }),
            {
              headers: { "content-type": "application/json" },
              status: 200,
            }
          )
      )
    );
    vi.stubEnv("CRUIZE_PROMETHEUS_ALLOWED_HOSTS", "metrics.example.test");
    const seed = await seedSearch();
    await seedPrometheusSecret(seed.owner.client, seed.connectionId);

    const result = await seed.owner.client.action(api.search.queryPrometheus, {
      projectId: seed.projectId,
      connectionId: seed.connectionId,
      query: "up",
      start: 1_779_876_000_000,
      end: 1_779_879_600_000,
    });

    expect(result).toMatchObject({
      provider: "prometheus",
      status: "ready",
      reason: "Fetched 1 Prometheus series.",
    });
  });

  it("rejects unauthorized search and provider access", async () => {
    const seed = await seedSearch();

    await expect(
      seed.other.client.query(api.search.listRuns, {
        projectId: seed.projectId,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      seed.other.client.action(api.search.queryPrometheus, {
        projectId: seed.projectId,
        query: "up",
      })
    ).rejects.toThrow("Unauthorized");
  });
});
