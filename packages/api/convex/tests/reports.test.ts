import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/_generated/api";
import type { DataModel, Doc, Id } from "@/_generated/dataModel";
import { mapAnalysisOutput } from "@/report/analysis.report";
import { orchestrateReport } from "@/report/orchestration.report";
import type { AnalysisResult } from "@/reports";
import type { WorkerAnalysisRequest } from "@/worker/client.worker";
import {
  createTest,
  seedArtifact,
  seedFinding,
  seedJob,
  seedMetric,
  seedProject,
  seedReport,
  seedRun,
  seedSeries,
  seedUser,
  type Test,
  type TestUser,
} from "./harness.helper";
import { readFixture } from "./support/fixture.helper";

type EvidenceRef = Doc<"reports">["evidence"][number];

type ReportSeed = {
  t: ReturnType<typeof createTest>;
  owner: TestUser;
  other: TestUser;
  projectId: Id<"projects">;
  otherProjectId: Id<"projects">;
  artifactId: Id<"artifacts">;
  candidateId: Id<"runs">;
  baselineId: Id<"runs">;
  otherRunId: Id<"runs">;
  latencyId: Id<"metrics">;
  baselineLatencyId: Id<"metrics">;
  cpuId: Id<"metrics">;
  otherMetricId: Id<"metrics">;
};

type AgentRequest = {
  context: {
    evidence: unknown[];
    recommendation?: unknown;
    summary: unknown;
    verdict: unknown;
  };
  prompt: string;
};

const AGENT_CONTEXT_LEAK_PATTERN =
  /agent-key|cookie|authorization|user-agent|raw payload/i;

const listRows = async <T extends keyof DataModel & string>(
  t: Test,
  table: T
) => await t.run(async (ctx) => await ctx.db.query(table).collect());

const runEvidence = (id: Id<"runs">, label: string): EvidenceRef => ({
  kind: "run",
  id,
  label,
});

const metricEvidence = (
  id: Id<"metrics">,
  label = "http_req_duration",
  highlight?: EvidenceRef["highlight"]
): EvidenceRef => ({
  kind: "metric",
  id,
  label,
  ...(highlight === undefined ? {} : { highlight }),
});

const reportEvidence = (id: Id<"reports">): EvidenceRef => ({
  kind: "report",
  id,
  label: "Generated report",
});

const seedReportData = async (
  candidateStatus: Doc<"runs">["status"] = "ready",
  baselineStatus: Doc<"runs">["status"] = "ready"
): Promise<ReportSeed> => {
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
  const storageId = await owner.client.run(
    async (ctx) =>
      await ctx.storage.store(
        new Blob(["owners endpoint latency shifted"], {
          type: "application/jsonl",
        })
      )
  );
  const artifactId = await seedArtifact(owner.client, projectId, {
    storageId,
    name: "petclinic.jsonl",
  });
  const candidateId = await seedRun(owner.client, projectId, {
    artifactId,
    name: "candidate owners regression",
    status: candidateStatus,
    startedAt: 1_779_876_000_000,
  });
  const baselineId = await seedRun(owner.client, projectId, {
    artifactId,
    name: "baseline owners healthy",
    status: baselineStatus,
    startedAt: 1_779_875_000_000,
  });
  const otherRunId = await seedRun(other.client, otherProjectId, {
    name: "foreign run",
  });
  const latencyId = await seedMetric(owner.client, projectId, candidateId, {
    name: "http_req_duration",
    kind: "latency",
    labels: {
      endpoint: "/owners",
      method: "GET",
    },
    stats: {
      count: 5,
      p50: 183.5,
      p95: 191.3,
      p99: 205.7,
      mean: 180.1,
    },
  });
  const baselineLatencyId = await seedMetric(
    owner.client,
    projectId,
    baselineId,
    {
      name: "http_req_duration",
      kind: "latency",
      labels: {
        endpoint: "/owners",
        method: "GET",
      },
      stats: {
        count: 5,
        p50: 120.3,
        p95: 122.3,
        p99: 140.2,
        mean: 121.8,
      },
    }
  );
  const cpuId = await seedMetric(owner.client, projectId, candidateId, {
    name: "process_cpu_seconds_total",
    kind: "infra",
    labels: {
      service: "petclinic",
    },
    stats: {
      count: 5,
      mean: 16,
      max: 22.7,
    },
  });
  const otherMetricId = await seedMetric(
    other.client,
    otherProjectId,
    otherRunId,
    {
      name: "http_req_duration",
      kind: "latency",
    }
  );

  for (let index = 0; index < 3; index += 1) {
    await seedSeries(owner.client, projectId, candidateId, latencyId, {
      index,
      points: [{ t: 1_779_876_000_000 + index, v: 180 + index }],
    });
    await seedSeries(owner.client, projectId, baselineId, baselineLatencyId, {
      index,
      points: [{ t: 1_779_875_000_000 + index, v: 120 + index }],
    });
    await seedSeries(owner.client, projectId, candidateId, cpuId, {
      index,
      points: [{ t: 1_779_876_000_000 + index, v: 16 + index }],
    });
  }

  return {
    t,
    owner,
    other,
    projectId,
    otherProjectId,
    artifactId,
    candidateId,
    baselineId,
    otherRunId,
    latencyId,
    baselineLatencyId,
    cpuId,
    otherMetricId,
  };
};

const getAnalysis = (
  seed: ReportSeed,
  reportId: Id<"reports">
): AnalysisResult => ({
  verdict: "failed",
  title: "PetClinic owners latency regression",
  summary: {
    headline: "Candidate p95 latency regressed on the owners endpoint",
    body: "The candidate run is slower than the baseline window, and CPU shifted in the same interval.",
  },
  evidence: [
    runEvidence(seed.candidateId, "Candidate run"),
    runEvidence(seed.baselineId, "Baseline run"),
    metricEvidence(seed.latencyId, "Candidate http_req_duration p95", {
      kind: "time",
      start: 1_779_876_030_000,
      end: 1_779_876_045_000,
    }),
  ],
  recommendation: {
    title: "Inspect owners query loading",
    body: "Review the owners endpoint for an N+1 query before changing infrastructure limits.",
  },
  steps: [
    {
      agent: "lead",
      kind: "stage",
      status: "started",
      title: "Started report generation",
      summary:
        "Preparing candidate and baseline evidence for deterministic analysis.",
      evidence: [
        runEvidence(seed.candidateId, "Candidate run"),
        runEvidence(seed.baselineId, "Baseline run"),
      ],
    },
    {
      agent: "detector",
      kind: "tool",
      status: "succeeded",
      title: "Detected latency regression",
      summary: "The Rust analysis seam returned a failed latency verdict.",
      evidence: [metricEvidence(seed.latencyId, "Candidate latency metric")],
    },
    {
      agent: "correlator",
      kind: "claim",
      status: "succeeded",
      title: "Localized shift to owners path and CPU",
      summary: "Latency and CPU shifted in the same analysis window.",
      evidence: [
        metricEvidence(seed.latencyId, "Owners latency"),
        metricEvidence(seed.cpuId, "PetClinic CPU"),
      ],
    },
    {
      agent: "skeptic",
      kind: "challenge",
      status: "succeeded",
      title: "Reviewed regression evidence",
      summary:
        "The fixture result keeps the verdict as failed with correlation language only.",
      evidence: [reportEvidence(reportId)],
    },
  ],
  findings: [
    {
      metricId: seed.latencyId,
      type: "regression",
      severity: "high",
      title: "Owners endpoint p95 latency regression",
      summary:
        "The candidate run regressed on owners latency relative to the baseline run.",
      evidence: [
        runEvidence(seed.candidateId, "Candidate run"),
        metricEvidence(seed.latencyId, "Candidate p95 latency"),
      ],
      recommendation: {
        title: "Check owners data access",
        body: "Review database access on the owners path for extra queries before increasing capacity.",
      },
    },
    {
      metricId: seed.cpuId,
      type: "correlation",
      severity: "medium",
      title: "CPU moved with the latency window",
      summary:
        "CPU rose in the same window as the latency regression, which localizes the likely bottleneck.",
      evidence: [metricEvidence(seed.cpuId, "Candidate CPU")],
    },
  ],
});

const startReport = async (seed: ReportSeed) =>
  await seed.owner.client.mutation(api.reports.start, {
    projectId: seed.projectId,
    runId: seed.candidateId,
    baselineIds: [seed.baselineId],
  });

const completeReport = async (
  seed: ReportSeed,
  report: { jobId: Id<"jobs">; reportId: Id<"reports"> },
  output: AnalysisResult = getAnalysis(seed, report.reportId)
) =>
  await seed.owner.client.mutation(internal.reports.complete, {
    jobId: report.jobId,
    reportId: report.reportId,
    result: output,
  });

const getWorkerResponse = () =>
  readFixture<{ ok: true; data: unknown }>("worker/analyze-response.json");

const getAnalysisRefs = (
  seed: ReportSeed,
  reportId: Id<"reports">
): Parameters<typeof mapAnalysisOutput>[1] => ({
  baselineIds: [seed.baselineId],
  candidateId: seed.candidateId,
  metrics: [
    {
      id: seed.latencyId,
      kind: "latency",
      labels: {
        endpoint: "/owners",
        method: "GET",
      },
      name: "http_req_duration",
    },
    {
      id: seed.cpuId,
      kind: "infra",
      labels: {
        service: "petclinic",
      },
      name: "process_cpu_seconds_total",
    },
  ],
  reportId,
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("report lifecycle", () => {
  it("starts and reuses an in-flight report for the same candidate and baselines", async () => {
    const seed = await seedReportData();

    const first = await startReport(seed);
    const second = await startReport(seed);
    const reports = await listRows(seed.owner.client, "reports");
    const jobs = await listRows(seed.owner.client, "jobs");

    expect(first).toMatchObject({ reused: false });
    expect(second).toEqual({ ...first, reused: true });
    expect(reports).toHaveLength(1);
    expect(jobs).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
      jobId: first.jobId,
      status: "generating",
      title: "Generating report",
      evidence: [
        runEvidence(seed.candidateId, "Candidate run"),
        runEvidence(seed.baselineId, "Baseline run"),
      ],
    });
  });

  it("does not rerun worker analysis when report generation reuses an in-flight report", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    const seed = await seedReportData();
    const fetchWorker = vi.fn(
      async () =>
        new Response(JSON.stringify(getWorkerResponse()), {
          headers: { "content-type": "application/json" },
          status: 200,
        })
    );
    vi.stubGlobal("fetch", fetchWorker);

    const first = await startReport(seed);
    const second = await seed.owner.client.action(api.reports.generate, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
    });
    const reports = await listRows(seed.owner.client, "reports");
    const jobs = await listRows(seed.owner.client, "jobs");

    expect(second).toEqual({ ...first, reused: true });
    expect(fetchWorker).not.toHaveBeenCalled();
    expect(reports).toHaveLength(1);
    expect(jobs).toHaveLength(1);
  });

  it("rejects missing, non-ready, and cross-project runs before worker analysis", async () => {
    const ready = await seedReportData();
    const processingCandidate = await seedReportData("processing");
    const processingBaseline = await seedReportData("ready", "processing");

    await expect(
      ready.owner.client.mutation(api.reports.start, {
        projectId: ready.projectId,
        runId: ready.candidateId,
        baselineIds: [],
      })
    ).rejects.toThrow("At least one baseline run is required");
    await expect(
      ready.owner.client.action(api.reports.generate, {
        projectId: ready.projectId,
        runId: ready.otherRunId,
        baselineIds: [ready.baselineId],
      })
    ).rejects.toThrow("Candidate run not found");
    await expect(
      ready.owner.client.action(api.reports.generate, {
        projectId: ready.projectId,
        runId: ready.candidateId,
        baselineIds: [ready.otherRunId],
      })
    ).rejects.toThrow("Baseline run not found");
    await expect(
      processingCandidate.owner.client.action(api.reports.generate, {
        projectId: processingCandidate.projectId,
        runId: processingCandidate.candidateId,
        baselineIds: [processingCandidate.baselineId],
      })
    ).rejects.toThrow("Candidate run is not ready");
    await expect(
      processingBaseline.owner.client.action(api.reports.generate, {
        projectId: processingBaseline.projectId,
        runId: processingBaseline.candidateId,
        baselineIds: [processingBaseline.baselineId],
      })
    ).rejects.toThrow("Baseline run is not ready");
  });

  it("generates a ready cited report from stored runs through worker analyze", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    const seed = await seedReportData();
    const fetchWorker = vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as WorkerAnalysisRequest;

      expect(body.candidate).toMatchObject({
        runId: seed.candidateId,
        source: "k6",
        metrics: expect.arrayContaining([
          expect.objectContaining({
            name: "http_req_duration",
            kind: "latency",
          }),
        ]),
        series: expect.arrayContaining([
          expect.objectContaining({ metricIndex: 0, index: 0 }),
        ]),
      });
      expect(body.baselines).toHaveLength(1);
      expect(body.baselines[0]).toMatchObject({
        runId: seed.baselineId,
        metrics: expect.arrayContaining([
          expect.objectContaining({ name: "http_req_duration" }),
        ]),
      });

      return new Response(JSON.stringify(getWorkerResponse()), {
        headers: { "content-type": "application/json" },
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchWorker);

    const result = await seed.owner.client.action(api.reports.generate, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
    });
    const detail = await seed.owner.client.query(api.reports.get, {
      reportId: result.reportId,
    });
    const status = await seed.owner.client.query(api.reports.status, {
      reportId: result.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: result.jobId,
      limit: 10,
    });

    expect(fetchWorker).toHaveBeenCalledWith(
      "http://worker.test/analyze",
      expect.objectContaining({ method: "POST" })
    );
    expect(detail.report).toMatchObject({
      status: "ready",
      verdict: "failed",
      title: "http_req_duration failed",
    });
    expect(detail.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          metricId: seed.latencyId,
          status: "open",
          type: "regression",
        }),
        expect.objectContaining({
          metricId: seed.cpuId,
          type: "correlation",
        }),
      ])
    );
    expect(status).toMatchObject({ status: "ready", jobId: result.jobId });
    expect(trace.steps.map((step) => step.title)).toEqual([
      "Loaded report evidence",
      "Analyzed stored runs",
      "Mapped deterministic output",
      "Skipped report agent narration",
      "Wrote ready report",
    ]);
  });

  it("adds grounded report narration without changing deterministic verdict fields", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    vi.stubEnv("CRUIZE_MASTRA_REPORT_URL", "http://agent.test/orchestrate");
    vi.stubEnv("CRUIZE_MASTRA_REPORT_KEY", "agent-key");
    const seed = await seedReportData();
    const agentBodies: AgentRequest[] = [];
    const fetchBoundary = vi.fn((url: string, init?: RequestInit) => {
      if (url === "http://worker.test/analyze") {
        return new Response(JSON.stringify(getWorkerResponse()), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      }

      agentBodies.push(JSON.parse(String(init?.body)) as AgentRequest);

      return new Response(
        JSON.stringify({
          ok: true,
          data: {
            summary: {
              headline: "Agent reviewed the cited regression",
              body: "Narrative is grounded in the stored latency metric and does not recompute the failed verdict.",
            },
            recommendation: {
              title: "Review owners query path",
              body: "Inspect the owners endpoint query pattern before changing infrastructure limits.",
            },
            challenge: {
              title: "Checked deterministic authority",
              summary:
                "The agent treated Rust output as authoritative and found no unsupported evidence claims.",
            },
          },
        }),
        {
          headers: { "content-type": "application/json" },
          status: 200,
        }
      );
    });
    vi.stubGlobal("fetch", fetchBoundary);

    const result = await seed.owner.client.action(api.reports.generate, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
    });
    const detail = await seed.owner.client.query(api.reports.get, {
      reportId: result.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: result.jobId,
      limit: 10,
    });

    expect(detail.report).toMatchObject({
      status: "ready",
      verdict: "failed",
      summary: {
        headline: "Agent reviewed the cited regression",
      },
      recommendation: {
        title: "Review owners query path",
      },
    });
    expect(detail.report.evidence).toEqual([
      runEvidence(seed.candidateId, "Candidate run"),
      runEvidence(seed.baselineId, "Baseline run"),
      metricEvidence(seed.latencyId),
    ]);
    expect(trace.steps.map((step) => step.title)).toEqual([
      "Loaded report evidence",
      "Analyzed stored runs",
      "Mapped deterministic output",
      "Checked deterministic authority",
      "Wrote ready report",
    ]);
    expect(agentBodies).toHaveLength(1);
    expect(agentBodies[0]?.context.evidence).toHaveLength(3);
    expect(JSON.stringify(agentBodies)).not.toMatch(AGENT_CONTEXT_LEAK_PATTERN);
  });

  it("inserts report challenge before the structural write step when write title changes", async () => {
    vi.stubEnv("CRUIZE_MASTRA_REPORT_URL", "http://agent.test/orchestrate");
    vi.stubEnv("CRUIZE_MASTRA_REPORT_KEY", "agent-key");
    const seed = await seedReportData();
    const started = await startReport(seed);
    const analysis = mapAnalysisOutput(
      getWorkerResponse().data as Parameters<typeof mapAnalysisOutput>[0],
      getAnalysisRefs(seed, started.reportId)
    );
    const steps = analysis.steps.map((step) =>
      step.title === "Wrote ready report"
        ? { ...step, title: "Persisted report rows" }
        : step
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Response(
            JSON.stringify({
              ok: true,
              data: {
                challenge: {
                  title: "Checked deterministic authority",
                  summary: "The agent kept the deterministic write step last.",
                },
              },
            }),
            {
              headers: { "content-type": "application/json" },
              status: 200,
            }
          )
      )
    );
    const result = await orchestrateReport({
      ...analysis,
      steps,
    });

    await seed.owner.client.mutation(internal.reports.complete, {
      jobId: started.jobId,
      reportId: started.reportId,
      result,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: started.jobId,
      limit: 10,
    });

    expect(trace.steps.map((step) => step.title)).toEqual([
      "Loaded report evidence",
      "Analyzed stored runs",
      "Mapped deterministic output",
      "Checked deterministic authority",
      "Persisted report rows",
    ]);
  });

  it("ignores report agent output that attempts to change deterministic fields", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    vi.stubEnv("CRUIZE_MASTRA_REPORT_URL", "http://agent.test/orchestrate");
    vi.stubEnv("CRUIZE_MASTRA_REPORT_KEY", "agent-key");
    const seed = await seedReportData();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "http://worker.test/analyze") {
          return new Response(JSON.stringify(getWorkerResponse()), {
            headers: { "content-type": "application/json" },
            status: 200,
          });
        }

        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              verdict: "passed",
              evidence: [
                {
                  kind: "metric",
                  id: seed.otherMetricId,
                  label: "Cross-project metric",
                },
              ],
              summary: {
                headline: "Agent tried to rewrite the verdict",
                body: "This wording should not be accepted.",
              },
            },
          }),
          {
            headers: { "content-type": "application/json" },
            status: 200,
          }
        );
      })
    );

    const result = await seed.owner.client.action(api.reports.generate, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
    });
    const detail = await seed.owner.client.query(api.reports.get, {
      reportId: result.reportId,
    });

    expect(detail.report).toMatchObject({
      status: "ready",
      verdict: "failed",
      summary: {
        headline: "Candidate regressed against baseline",
      },
    });
    expect(detail.report.evidence).toEqual([
      runEvidence(seed.candidateId, "Candidate run"),
      runEvidence(seed.baselineId, "Baseline run"),
      metricEvidence(seed.latencyId),
    ]);
    expect(JSON.stringify(detail.report)).not.toContain("Cross-project metric");
  });

  it("marks report generation failed when worker analyze fails safely", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    const seed = await seedReportData();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: false,
              error: {
                code: "analysis_error",
                detail: "raw secret Authorization Bearer cookie",
                message: "analysis failed",
              },
            }),
            {
              headers: { "content-type": "application/json" },
              status: 200,
            }
          )
      )
    );

    const result = await seed.owner.client.action(api.reports.generate, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
    });
    const status = await seed.owner.client.query(api.reports.status, {
      reportId: result.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: result.jobId,
      limit: 10,
    });

    expect(status).toMatchObject({
      status: "failed",
      error: {
        code: "analysis_error",
        message: "analysis failed",
      },
    });
    expect(JSON.stringify(status)).not.toContain("Authorization");
    expect(trace.job).toMatchObject({
      status: "failed",
      error: {
        code: "analysis_error",
        message: "analysis failed",
      },
    });
    expect(trace.steps).toEqual([
      expect.objectContaining({
        status: "failed",
        title: "Report generation failed",
      }),
    ]);
  });

  it("completes validated analysis into ready report rows and findings", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);

    const completion = await completeReport(seed, started);
    const detail = await seed.owner.client.query(api.reports.get, {
      reportId: started.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: started.jobId,
      limit: 10,
    });

    expect(completion).toEqual({
      reportId: started.reportId,
      jobId: started.jobId,
      findingIds: detail.findings.map((finding) => finding._id),
      status: "ready",
    });
    expect(detail.report).toMatchObject({
      status: "ready",
      verdict: "failed",
      title: "PetClinic owners latency regression",
    });
    expect(trace.job).toMatchObject({
      status: "done",
      step: "write",
    });
    expect(trace.steps.map((step) => step.order)).toEqual([0, 1, 2, 3]);
    expect(detail.findings.map((finding) => finding.status)).toEqual([
      "open",
      "open",
    ]);
  });

  it("records failed analysis state and strips unsafe error detail", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);

    await seed.owner.client.mutation(internal.reports.fail, {
      jobId: started.jobId,
      reportId: started.reportId,
      error: {
        code: "worker_unavailable",
        message: "Analysis worker is unavailable",
        detail: "raw request contained auth header",
      },
    });
    const status = await seed.owner.client.query(api.reports.status, {
      reportId: started.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: started.jobId,
      limit: 10,
    });

    expect(status).toMatchObject({
      status: "failed",
      error: {
        code: "worker_unavailable",
        message: "Analysis worker is unavailable",
      },
    });
    expect(status.error).not.toHaveProperty("detail");
    expect(trace.job.error).not.toHaveProperty("detail");
    expect(trace.steps[0]).toMatchObject({
      status: "failed",
      title: "Report generation failed",
      evidence: [
        {
          kind: "report",
          id: started.reportId,
          label: "Failed report",
        },
        runEvidence(seed.candidateId, "Candidate run"),
      ],
    });
  });

  it("rejects invalid report evidence and keeps ready snapshots immutable", async () => {
    const seed = await seedReportData();
    const crossProject = await startReport(seed);
    const invalid = {
      ...getAnalysis(seed, crossProject.reportId),
      evidence: [
        {
          kind: "metric",
          id: seed.otherMetricId,
          label: "Cross-project metric",
        },
      ],
    } satisfies AnalysisResult;

    await expect(completeReport(seed, crossProject, invalid)).rejects.toThrow(
      "report metric evidence not found"
    );

    const immutable = await startReport(seed);
    await completeReport(seed, immutable);
    await expect(completeReport(seed, immutable)).rejects.toThrow(
      "Report is immutable"
    );
  });

  it("returns report detail/status and bounded trace only for the owning user", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);
    await completeReport(seed, started);

    const detail = await seed.owner.client.query(api.reports.get, {
      reportId: started.reportId,
    });
    const status = await seed.owner.client.query(api.reports.status, {
      reportId: started.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: started.jobId,
      limit: 2,
    });

    expect(detail.findings).toHaveLength(2);
    expect(status).toMatchObject({ status: "ready", jobId: started.jobId });
    expect(trace.steps.map((step) => step.order)).toEqual([0, 1]);
    await expect(
      seed.other.client.query(api.reports.get, {
        reportId: started.reportId,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      seed.other.client.query(api.jobs.trace, {
        jobId: started.jobId,
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("lists reports by verified project ownership", async () => {
    const seed = await seedReportData();
    const jobId = await seedJob(seed.owner.client, seed.projectId, {
      runId: seed.candidateId,
    });
    const reportId = await seedReport(seed.owner.client, seed.projectId, {
      runId: seed.candidateId,
      baselineIds: [seed.baselineId],
      jobId,
      status: "ready",
      verdict: "failed",
      evidence: [metricEvidence(seed.latencyId)],
    });

    await seedFinding(seed.owner.client, seed.projectId, {
      reportId,
      runId: seed.candidateId,
      metricId: seed.latencyId,
      evidence: [metricEvidence(seed.latencyId)],
    });

    await expect(
      seed.owner.client.query(api.reports.list, { projectId: seed.projectId })
    ).resolves.toEqual([expect.objectContaining({ _id: reportId })]);
    await expect(
      seed.other.client.query(api.reports.list, { projectId: seed.projectId })
    ).rejects.toThrow("Unauthorized");
  });
});
