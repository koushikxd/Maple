import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/_generated/api";
import type { DataModel, Doc, Id } from "@/_generated/dataModel";
import {
  createTest,
  getDoc,
  seedArtifact,
  seedConnection,
  seedFinding,
  seedJob,
  seedMetric,
  seedProject,
  seedReport,
  seedRun,
  seedSeries,
  seedStep,
  seedUser,
  type TestUser,
} from "./harness.helper";

type EvidenceRef = Doc<"reports">["evidence"][number];

type GridSeed = {
  owner: TestUser;
  other: TestUser;
  projectId: Id<"projects">;
  otherProjectId: Id<"projects">;
  connectionId: Id<"connections">;
  uploadConnectionId: Id<"connections">;
  artifactId: Id<"artifacts">;
  runId: Id<"runs">;
  metricId: Id<"metrics">;
  reportId: Id<"reports">;
  findingId: Id<"findings">;
  otherFindingId: Id<"findings">;
  jobId: Id<"jobs">;
};

const FINGERPRINT_PREFIX = /^sha256:/;
const SECRET_FIELD_PATTERN = /token|password|headerValue/;

const metricEvidence = (id: Id<"metrics">): EvidenceRef => ({
  kind: "metric",
  id,
  label: "http_req_duration p95",
});

const listRows = async <T extends keyof DataModel & string>(
  t: TestUser["client"],
  table: T
) => await t.run(async (ctx) => await ctx.db.query(table).collect());

const seedGrid = async (): Promise<GridSeed> => {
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
  const connectionId = await seedConnection(owner.client, projectId, {
    name: "Prometheus",
  });
  const uploadConnectionId = await seedConnection(owner.client, projectId, {
    name: "Uploads",
    config: { kind: "upload" },
  });
  const storageId = await owner.client.run(
    async (ctx) =>
      await ctx.storage.store(
        new Blob(["quickpizza"], { type: "application/jsonl" })
      )
  );
  const artifactId = await seedArtifact(owner.client, projectId, {
    connectionId: uploadConnectionId,
    storageId,
    name: "quickpizza.jsonl",
  });
  const runId = await seedRun(owner.client, projectId, {
    artifactId,
    name: "candidate owners regression",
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
  });
  await seedMetric(owner.client, projectId, runId, {
    name: "http_req_failed",
    kind: "errorRate",
  });
  await seedMetric(owner.client, projectId, runId, {
    name: "process_cpu_seconds_total",
    kind: "infra",
  });

  for (let index = 0; index < 30; index += 1) {
    await seedSeries(owner.client, projectId, runId, metricId, {
      index,
      points: [{ t: 1_779_876_000_000 + index, v: 100 + index }],
    });
  }

  const jobId = await seedJob(owner.client, projectId, {
    runId,
    step: "write",
  });
  const reportId = await seedReport(owner.client, projectId, {
    runId,
    jobId,
    verdict: "failed",
    evidence: [metricEvidence(metricId)],
  });
  const findingId = await seedFinding(owner.client, projectId, {
    reportId,
    runId,
    metricId,
    evidence: [metricEvidence(metricId)],
  });
  const otherRunId = await seedRun(other.client, otherProjectId, {
    name: "foreign run",
  });
  const otherReportId = await seedReport(other.client, otherProjectId, {
    runId: otherRunId,
  });
  const otherFindingId = await seedFinding(other.client, otherProjectId, {
    reportId: otherReportId,
    runId: otherRunId,
  });

  for (let order = 0; order < 3; order += 1) {
    await seedStep(owner.client, projectId, {
      jobId,
      order,
      title: `Trace step ${order}`,
      evidence: [metricEvidence(metricId)],
    });
  }

  return {
    owner,
    other,
    projectId,
    otherProjectId,
    connectionId,
    uploadConnectionId,
    artifactId,
    runId,
    metricId,
    reportId,
    findingId,
    otherFindingId,
    jobId,
  };
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("grid behavior", () => {
  it("loads owned project overview slices and archives the project", async () => {
    const seed = await seedGrid();

    for (let index = 0; index < 22; index += 1) {
      const runId = await seedRun(seed.owner.client, seed.projectId, {
        name: `older run ${index}`,
        startedAt: 1_779_875_000_000 + index,
      });
      const jobId = await seedJob(seed.owner.client, seed.projectId, { runId });
      const reportId = await seedReport(seed.owner.client, seed.projectId, {
        runId,
        jobId,
        title: `Report ${index}`,
      });
      await seedFinding(seed.owner.client, seed.projectId, {
        reportId,
        runId,
        title: `Finding ${index}`,
      });
    }

    const project = await seed.owner.client.query(api.projects.get, {
      projectId: seed.projectId,
    });
    const overview = await seed.owner.client.query(api.projects.overview, {
      projectId: seed.projectId,
    });
    await seed.owner.client.mutation(api.projects.archive, {
      projectId: seed.projectId,
    });
    const archived = await seed.owner.client.query(api.projects.get, {
      projectId: seed.projectId,
    });

    expect(project).toMatchObject({ name: "PetClinic", slug: "petclinic" });
    expect(project).not.toHaveProperty("userId");
    expect(overview.runs).toHaveLength(20);
    expect(overview.reports).toHaveLength(20);
    expect(overview.findings).toHaveLength(20);
    expect(overview.connections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Prometheus" }),
        expect.objectContaining({ name: "Uploads" }),
      ])
    );
    expect(archived.archivedAt).toEqual(expect.any(Number));
    await expect(
      seed.other.client.query(api.projects.get, { projectId: seed.projectId })
    ).rejects.toThrow("Unauthorized");
  });

  it("manages connections through redacted UI projections", async () => {
    const seed = await seedGrid();

    const listed = await seed.owner.client.query(api.connections.list, {
      projectId: seed.projectId,
    });
    const fetched = await seed.owner.client.query(api.connections.get, {
      connectionId: seed.connectionId,
    });
    const createdId = await seed.owner.client.mutation(api.connections.create, {
      projectId: seed.projectId,
      kind: "upload",
      name: "Manual upload",
      config: { kind: "upload" },
    });
    await seed.owner.client.mutation(api.connections.update, {
      connectionId: seed.connectionId,
      kind: "prometheus",
      name: "Prometheus prod",
      config: {
        kind: "prometheus",
        endpoint: "https://metrics.example.test/prod",
      },
    });
    await seed.owner.client.mutation(api.connections.disable, {
      connectionId: seed.connectionId,
    });
    const updated = await getDoc(seed.owner.client, seed.connectionId);

    expect(listed).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "Prometheus" })])
    );
    expect(JSON.stringify(listed)).not.toMatch(SECRET_FIELD_PATTERN);
    expect(fetched).toMatchObject({
      config: { kind: "prometheus", endpoint: "https://metrics.example.test" },
    });
    await expect(getDoc(seed.owner.client, createdId)).resolves.toMatchObject({
      name: "Manual upload",
      kind: "upload",
      status: "active",
    });
    expect(updated).toMatchObject({
      name: "Prometheus prod",
      status: "disabled",
    });
    await expect(
      seed.other.client.query(api.connections.get, {
        connectionId: seed.connectionId,
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("stores callable credentials encrypted and exposes only a fingerprint view", async () => {
    vi.stubEnv("MAPLE_SECRET_KEY", "test-secret-key-with-at-least-32-bytes");
    const seed = await seedGrid();

    const view = await seed.owner.client.action(api.secrets.set, {
      connectionId: seed.connectionId,
      credential: {
        method: "bearer",
        token: "prom-token-secret",
      },
    });
    const publicView = await seed.owner.client.query(api.secrets.get, {
      connectionId: seed.connectionId,
    });
    const stored = await seed.owner.client.query(internal.secrets.read, {
      projectId: seed.projectId,
      connectionId: seed.connectionId,
    });

    expect(view).toMatchObject({
      method: "bearer",
      fingerprint: expect.stringMatching(FINGERPRINT_PREFIX),
    });
    expect(publicView).toEqual(view);
    expect(JSON.stringify(view)).not.toContain("prom-token-secret");
    expect(stored).toMatchObject({ method: "bearer" });
    expect(JSON.stringify(stored)).not.toContain("prom-token-secret");
    await expect(
      seed.other.client.action(api.secrets.set, {
        connectionId: seed.connectionId,
        credential: {
          method: "bearer",
          token: "other-token",
        },
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rotates method-specific secrets without leaking old fields", async () => {
    vi.stubEnv("MAPLE_SECRET_KEY", "test-secret-key-with-at-least-32-bytes");
    const seed = await seedGrid();

    await seed.owner.client.action(api.secrets.set, {
      connectionId: seed.connectionId,
      credential: { method: "bearer", token: "prom-token-secret" },
    });
    await seed.owner.client.action(api.secrets.set, {
      connectionId: seed.connectionId,
      credential: {
        method: "header",
        headerName: "X-Prometheus-Token",
        headerValue: "header-secret",
      },
    });
    const headerSecret = await seed.owner.client.query(internal.secrets.read, {
      projectId: seed.projectId,
      connectionId: seed.connectionId,
    });
    await seed.owner.client.action(api.secrets.set, {
      connectionId: seed.connectionId,
      credential: {
        method: "basic",
        username: "prom-user",
        password: "basic-secret",
      },
    });
    const basicSecret = await seed.owner.client.query(internal.secrets.read, {
      projectId: seed.projectId,
      connectionId: seed.connectionId,
    });

    expect(headerSecret).toMatchObject({
      method: "header",
      headerName: "X-Prometheus-Token",
    });
    expect(headerSecret).not.toHaveProperty("token");
    expect(basicSecret).toMatchObject({ method: "basic" });
    expect(basicSecret).not.toHaveProperty("headerValue");
  });

  it("loads run metrics and bounded series windows", async () => {
    const seed = await seedGrid();

    const detail = await seed.owner.client.query(api.runs.get, {
      runId: seed.runId,
    });
    const chunks = await seed.owner.client.query(api.runs.listSeries, {
      metricId: seed.metricId,
      kind: "latency",
      startIndex: 5,
      limit: 999,
    });

    expect(detail.metrics.map((metric) => metric.kind)).toEqual([
      "latency",
      "throughput",
      "errorRate",
      "infra",
    ]);
    expect(chunks).toHaveLength(20);
    expect(chunks[0]?.index).toBe(5);
    expect(chunks.at(-1)?.index).toBe(24);
    await expect(
      seed.other.client.query(api.runs.get, { runId: seed.runId })
    ).rejects.toThrow("Unauthorized");
  });

  it("deletes a run with metrics, series, reports, findings, and traces", async () => {
    const seed = await seedGrid();
    const otherRunId = await seedRun(seed.owner.client, seed.projectId, {
      artifactId: seed.artifactId,
      name: "baseline candidate",
      startedAt: 1,
    });
    const baselineReportId = await seedReport(
      seed.owner.client,
      seed.projectId,
      {
        runId: otherRunId,
        baselineIds: [seed.runId],
        status: "ready",
      }
    );
    const baselineFindingId = await seedFinding(
      seed.owner.client,
      seed.projectId,
      {
        reportId: baselineReportId,
        runId: otherRunId,
        evidence: [{ kind: "run", id: seed.runId, label: "Baseline run" }],
      }
    );

    await expect(
      seed.owner.client.mutation(api.runs.deleteRun, { runId: seed.runId })
    ).resolves.toEqual({ runId: seed.runId });

    await expect(getDoc(seed.owner.client, seed.runId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, seed.metricId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, seed.reportId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, seed.findingId)).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, seed.jobId)).resolves.toBeNull();
    await expect(
      getDoc(seed.owner.client, baselineReportId)
    ).resolves.toBeNull();
    await expect(
      getDoc(seed.owner.client, baselineFindingId)
    ).resolves.toBeNull();
    await expect(getDoc(seed.owner.client, seed.artifactId)).resolves.toEqual(
      expect.objectContaining({ _id: seed.artifactId })
    );

    const series = await listRows(seed.owner.client, "series");

    expect(series.filter((chunk) => chunk.runId === seed.runId)).toEqual([]);
  });

  it("rejects run delete for other users and active dependent reports", async () => {
    const seed = await seedGrid();
    const generatingReportId = await seedReport(
      seed.owner.client,
      seed.projectId,
      {
        runId: seed.runId,
        baselineIds: [],
        status: "generating",
      }
    );

    await expect(
      seed.other.client.mutation(api.runs.deleteRun, { runId: seed.runId })
    ).rejects.toThrow("Unauthorized");
    await expect(
      seed.owner.client.mutation(api.runs.deleteRun, { runId: seed.runId })
    ).rejects.toThrow(
      "Analysis is still generating. Wait for it to finish before deleting."
    );
    await expect(
      getDoc(seed.owner.client, generatingReportId)
    ).resolves.toEqual(expect.objectContaining({ status: "generating" }));
  });

  it("rejects run delete when report dependencies exceed the safe scan", async () => {
    const seed = await seedGrid();

    for (let index = 0; index < 200; index += 1) {
      const runId = await seedRun(seed.owner.client, seed.projectId, {
        name: `scan guard ${index}`,
        startedAt: index,
      });
      await seedReport(seed.owner.client, seed.projectId, {
        runId,
        title: `Scan guard report ${index}`,
      });
    }

    await expect(
      seed.owner.client.mutation(api.runs.deleteRun, { runId: seed.runId })
    ).rejects.toThrow(
      "Too many reports reference this project for safe run deletion."
    );
    await expect(getDoc(seed.owner.client, seed.runId)).resolves.toEqual(
      expect.objectContaining({ _id: seed.runId })
    );
  });

  it("loads report details, status, and finding updates inside project ownership", async () => {
    const seed = await seedGrid();

    const detail = await seed.owner.client.query(api.reports.get, {
      reportId: seed.reportId,
    });
    const status = await seed.owner.client.query(api.reports.status, {
      reportId: seed.reportId,
    });
    const openFindings = await seed.owner.client.query(api.findings.list, {
      projectId: seed.projectId,
      status: "open",
      limit: 100,
    });
    await seed.owner.client.mutation(api.findings.updateStatus, {
      projectId: seed.projectId,
      findingId: seed.findingId,
      status: "resolved",
    });
    const updated = await seed.owner.client.query(api.findings.get, {
      findingId: seed.findingId,
    });

    expect(detail.findings.map((finding) => finding._id)).toContain(
      seed.findingId
    );
    expect(status).toMatchObject({ status: "ready", jobId: seed.jobId });
    expect(openFindings).toHaveLength(1);
    expect(updated.status).toBe("resolved");
    await expect(
      seed.owner.client.mutation(api.findings.updateStatus, {
        projectId: seed.projectId,
        findingId: seed.otherFindingId,
        status: "resolved",
      })
    ).rejects.toThrow("Finding not found");
  });

  it("reads artifact metadata, signed URLs, and bounded job trace steps", async () => {
    const seed = await seedGrid();

    const artifacts = await seed.owner.client.query(api.artifacts.list, {
      projectId: seed.projectId,
    });
    const detail = await seed.owner.client.query(api.artifacts.get, {
      artifactId: seed.artifactId,
    });
    const trace = await seed.owner.client.query(api.jobs.trace, {
      jobId: seed.jobId,
      limit: 2,
    });

    expect(artifacts.map((artifact) => artifact._id)).toContain(
      seed.artifactId
    );
    expect(detail.artifact).toMatchObject({
      _id: seed.artifactId,
      name: "quickpizza.jsonl",
    });
    expect(detail.url).toEqual(expect.stringContaining("/api/storage/"));
    expect(trace.steps.map((step) => step.order)).toEqual([0, 1]);
    await expect(
      seed.other.client.query(api.artifacts.get, {
        artifactId: seed.artifactId,
      })
    ).rejects.toThrow("Unauthorized");
  });
});
