import { makeFunctionReference } from "convex/server";
import { getConvexSize } from "convex/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/_generated/api";
import type { DataModel, Doc, Id } from "@/_generated/dataModel";
import type { AnalysisResult } from "@/report/validators.report";
import {
  createTest,
  getDoc,
  seedArtifact,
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
import { readFixture } from "./support/fixture.helper";

type EvidenceRef = Doc<"reports">["evidence"][number];
type AlertArgs = {
  projectId: Id<"projects">;
  reportId: Id<"reports">;
  jobId: Id<"jobs">;
};

const sendReportAlert = makeFunctionReference<
  "action",
  AlertArgs,
  { status: "sent" | "skipped" | "failed"; reason?: string }
>("alert/send:report");

type ReportSeed = {
  t: ReturnType<typeof createTest>;
  owner: TestUser;
  other: TestUser;
  projectId: Id<"projects">;
  otherProjectId: Id<"projects">;
  artifactId: Id<"artifacts">;
  candidateId: Id<"runs">;
  baselineId: Id<"runs">;
  baselineIds: Id<"runs">[];
  otherRunId: Id<"runs">;
  latencyId: Id<"metrics">;
  baselineLatencyId: Id<"metrics">;
  cpuId: Id<"metrics">;
  otherMetricId: Id<"metrics">;
};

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
  const baselines = await Promise.all(
    [0, 1, 2].map(async (offset) => {
      const runId = await seedRun(owner.client, projectId, {
        artifactId,
        name: `baseline owners healthy ${offset}`,
        status: baselineStatus,
        startedAt: 1_779_875_000_000 - offset * 1000,
      });
      const metricId = await seedMetric(owner.client, projectId, runId, {
        name: "http_req_duration",
        kind: "latency",
        labels: { endpoint: "/owners", method: "GET" },
        stats: {
          count: 5,
          p50: 120.3 + offset,
          p95: 122.3 + offset,
          p99: 140.2 + offset,
          mean: 121.8 + offset,
        },
      });

      for (let index = 0; index < 3; index += 1) {
        await seedSeries(owner.client, projectId, runId, metricId, {
          index,
          points: [{ t: 1_779_875_000_000 + index, v: 120 + index + offset }],
        });
      }

      return { runId, metricId };
    })
  );
  const baselineIds = baselines.map((baseline) => baseline.runId);
  const baselineId = baselines[0].runId;
  const baselineLatencyId = baselines[0].metricId;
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
    baselineIds,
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
      analysis: {
        meaning: "The owners latency signal is worth checking before release.",
        next: "Inspect the cited owners latency metric window first.",
        caveat: "This localizes the signal, it does not prove the root cause.",
        citations: [metricEvidence(seed.latencyId, "Candidate p95 latency")],
        generatedAt: 42,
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
    baselineIds: seed.baselineIds,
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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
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
      baselineIds: seed.baselineIds,
      jobId: first.jobId,
      status: "generating",
      title: "Generating report",
      evidence: [
        runEvidence(seed.candidateId, "Candidate run"),
        ...seed.baselineIds.map((id) => runEvidence(id, "Baseline run")),
      ],
    });
  });

  it("does not rerun worker analysis when report generation reuses an in-flight report", async () => {
    vi.stubEnv("MAPLE_WORKER_URL", "http://worker.test");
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
      baselineIds: seed.baselineIds,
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
    ).rejects.toThrow("At least 1 baseline runs are required");
    await expect(
      ready.owner.client.mutation(api.reports.start, {
        projectId: ready.projectId,
        runId: ready.candidateId,
        baselineIds: Array.from({ length: 9 }, () => ready.baselineId),
      })
    ).rejects.toThrow("At most 8 baseline runs are allowed");
    await expect(
      ready.owner.client.action(api.reports.generate, {
        projectId: ready.projectId,
        runId: ready.otherRunId,
        baselineIds: ready.baselineIds,
      })
    ).rejects.toThrow("Candidate run not found");
    await expect(
      ready.owner.client.action(api.reports.generate, {
        projectId: ready.projectId,
        runId: ready.candidateId,
        baselineIds: [ready.otherRunId, ...ready.baselineIds.slice(0, 2)],
      })
    ).rejects.toThrow("Baseline run not found");
    await expect(
      processingCandidate.owner.client.action(api.reports.generate, {
        projectId: processingCandidate.projectId,
        runId: processingCandidate.candidateId,
        baselineIds: processingCandidate.baselineIds,
      })
    ).rejects.toThrow("Candidate run is not ready");
    await expect(
      processingBaseline.owner.client.action(api.reports.generate, {
        projectId: processingBaseline.projectId,
        runId: processingBaseline.candidateId,
        baselineIds: processingBaseline.baselineIds,
      })
    ).rejects.toThrow("Baseline run is not ready");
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
    expect(detail.findings[0]?.analysis).toMatchObject({
      meaning: "The owners latency signal is worth checking before release.",
      next: "Inspect the cited owners latency metric window first.",
      caveat: "This localizes the signal, it does not prove the root cause.",
      citations: [metricEvidence(seed.latencyId, "Candidate p95 latency")],
    });
  });

  it("keeps the loadAnalysis step return (refs only) under the 800 KiB step cap", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);

    const refs = await seed.owner.client.query(internal.reports.loadAnalysis, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: seed.baselineIds,
      reportId: started.reportId,
    });
    const full = await seed.owner.client.query(internal.reports.loadRequest, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: seed.baselineIds,
      reportId: started.reportId,
    });

    expect(getConvexSize(refs)).toBeLessThan(800 * 1024);
    expect(refs.metrics.length).toBeGreaterThan(0);
    expect(full.request.baselines).toHaveLength(3);
    expect(full.request.candidate.series.length).toBeGreaterThan(0);
  });

  it("yields a non-inconclusive verdict when the worker analyzes 3 baselines", async () => {
    vi.stubEnv("MAPLE_WORKER_URL", "http://worker.test");
    const seed = await seedReportData();
    const started = await startReport(seed);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(getWorkerResponse()), {
            headers: { "content-type": "application/json" },
            status: 200,
          })
      )
    );

    const analyzed = await seed.owner.client.action(internal.reports.analyze, {
      projectId: seed.projectId,
      runId: seed.candidateId,
      baselineIds: seed.baselineIds,
      reportId: started.reportId,
    });

    expect(analyzed.ok).toBe(true);
    if (analyzed.ok) {
      expect(analyzed.result.verdict).not.toBe("inconclusive");
    }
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

  it("deletes a terminal report with its findings, job, and steps", async () => {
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
    const findingId = await seedFinding(seed.owner.client, seed.projectId, {
      reportId,
      runId: seed.candidateId,
      metricId: seed.latencyId,
      evidence: [metricEvidence(seed.latencyId)],
    });
    const stepId = await seedStep(seed.owner.client, seed.projectId, {
      jobId,
      evidence: [reportEvidence(reportId)],
    });

    await expect(
      seed.owner.client.mutation(api.reports.deleteReport, { reportId })
    ).resolves.toEqual({ reportId });
    await expect(getDoc(seed.owner.client, reportId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, findingId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, stepId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, jobId)).resolves.toBeNull();
  });

  it("rejects report delete for other users and active generation", async () => {
    const seed = await seedReportData();
    const ready = await startReport(seed);
    await completeReport(seed, ready);
    const generating = await startReport(seed);

    await expect(
      seed.other.client.mutation(api.reports.deleteReport, {
        reportId: ready.reportId,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      seed.owner.client.mutation(api.reports.deleteReport, {
        reportId: generating.reportId,
      })
    ).rejects.toThrow(
      "Analysis is still generating. Wait for it to finish before deleting."
    );
  });

  it("sends owner email alerts for failed reports", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MAPLE_EMAIL_FROM", "Maple <alerts@example.test>");
    vi.stubEnv("MAPLE_EMAIL_BASE_URL", "http://localhost:3000");
    vi.stubEnv("MAPLE_RESEND_BASE_URL", "https://resend.test");
    const seed = await seedReportData();
    const started = await startReport(seed);
    await completeReport(seed, started);
    const send = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: "email_test" }), {
          headers: { "content-type": "application/json" },
          status: 200,
        })
    );
    vi.stubGlobal("fetch", send);

    const result = await seed.owner.client.action(sendReportAlert, {
      projectId: seed.projectId,
      reportId: started.reportId,
      jobId: started.jobId,
    });
    const call = send.mock.calls[0] as unknown as
      | [string, { body?: BodyInit; method?: string }]
      | undefined;
    const request = JSON.parse(String(call?.[1].body)) as {
      from: string;
      to: string;
      subject: string;
      text: string;
    };
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: started.jobId,
      limit: 10,
    });

    expect(result).toEqual({ status: "sent" });
    expect(send).toHaveBeenCalledWith(
      "https://resend.test/emails",
      expect.objectContaining({ method: "POST" })
    );
    expect(request.to).toBe("owner@example.test");
    expect(request.subject).toContain("PetClinic");
    expect(request.text).toContain("Verdict: failed");
    expect(request.text).toContain("http://localhost:3000/reports/");
    expect(trace.steps.at(-1)).toMatchObject({
      title: "Sent owner email alert",
      status: "succeeded",
    });
  });

  it("skips owner email alerts when no trigger matches", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MAPLE_EMAIL_FROM", "Maple <alerts@example.test>");
    const seed = await seedReportData();
    const started = await startReport(seed);
    await completeReport(seed, started, {
      ...getAnalysis(seed, started.reportId),
      verdict: "passed",
      findings: [
        {
          metricId: seed.cpuId,
          type: "correlation",
          severity: "medium",
          title: "CPU moved with the latency window",
          summary: "CPU rose in the same window as the latency sample.",
          evidence: [metricEvidence(seed.cpuId, "Candidate CPU")],
        },
      ],
    });
    const send = vi.fn();
    vi.stubGlobal("fetch", send);

    const result = await seed.owner.client.action(sendReportAlert, {
      projectId: seed.projectId,
      reportId: started.reportId,
      jobId: started.jobId,
    });

    expect(result).toEqual({
      status: "skipped",
      reason: "no_alert_trigger",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("skips owner email alerts when provider env is missing", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);
    await completeReport(seed, started);
    const send = vi.fn();
    vi.stubGlobal("fetch", send);

    const result = await seed.owner.client.action(sendReportAlert, {
      projectId: seed.projectId,
      reportId: started.reportId,
      jobId: started.jobId,
    });

    expect(result).toEqual({
      status: "skipped",
      reason: "email_not_configured",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps ready reports when email sending fails", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("MAPLE_EMAIL_FROM", "Maple <alerts@example.test>");
    vi.stubEnv("MAPLE_RESEND_BASE_URL", "https://resend.test");
    const seed = await seedReportData();
    const started = await startReport(seed);
    await completeReport(seed, started);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              name: "application_error",
              message: "provider unavailable",
              statusCode: 503,
            }),
            {
              headers: { "content-type": "application/json" },
              status: 503,
            }
          )
      )
    );

    const result = await seed.owner.client.action(sendReportAlert, {
      projectId: seed.projectId,
      reportId: started.reportId,
      jobId: started.jobId,
    });
    const status = await seed.owner.client.query(api.reports.status, {
      reportId: started.reportId,
    });

    expect(result).toEqual({
      status: "failed",
      reason: "provider unavailable",
    });
    expect(status.status).toBe("ready");
  });

  it("fails the report and job when the workflow terminates non-success, and does not reuse it", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);

    await seed.owner.client.mutation(internal.reports.failFromWorkflow, {
      workflowId: "wf_test",
      context: { reportId: started.reportId, jobId: started.jobId },
      result: { kind: "failed", error: "Function returned too large a value" },
    });

    const status = await seed.owner.client.query(api.reports.status, {
      reportId: started.reportId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: started.jobId,
      limit: 10,
    });

    expect(status.status).toBe("failed");
    expect(status.error?.message).toBe("Report workflow failed");
    expect(trace.job.status).toBe("failed");
    expect(trace.job.error?.message).toBe("Report workflow failed");

    const retry = await startReport(seed);
    expect(retry.reportId).not.toBe(started.reportId);
    expect(retry.reused).toBe(false);
  });

  it("stores a fixed safe message when the workflow is canceled", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);

    await seed.owner.client.mutation(internal.reports.failFromWorkflow, {
      workflowId: "wf_test",
      context: { reportId: started.reportId, jobId: started.jobId },
      result: { kind: "canceled" },
    });

    const status = await seed.owner.client.query(api.reports.status, {
      reportId: started.reportId,
    });

    expect(status.status).toBe("failed");
    expect(status.error?.message).toBe("Report workflow was canceled");
  });

  it("no-ops onComplete when the report already reached ready", async () => {
    const seed = await seedReportData();
    const started = await startReport(seed);
    await completeReport(seed, started);

    await seed.owner.client.mutation(internal.reports.failFromWorkflow, {
      workflowId: "wf_test",
      context: { reportId: started.reportId, jobId: started.jobId },
      result: { kind: "failed", error: "late failure" },
    });

    const status = await seed.owner.client.query(api.reports.status, {
      reportId: started.reportId,
    });
    expect(status.status).toBe("ready");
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
