import { describe, expect, it } from "vitest";
import { readFixture } from "../../tests/support/fixture";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import { latencyRegressionReport } from "../fixtures/report.fixture";
import { trace } from "../jobs";
import {
  type AnalysisResult,
  type CompleteReportArgs,
  complete,
  type FailReportArgs,
  fail,
  type ReportStartArgs,
  type ReportStartResult,
  start,
} from "../reports";

type UserDoc = Doc<"users">;
type ProjectDoc = Doc<"projects">;
type ArtifactDoc = Doc<"artifacts">;
type ExtractDoc = Doc<"extracts">;
type RunDoc = Doc<"runs">;
type MetricDoc = Doc<"metrics">;
type ReportDoc = Doc<"reports">;
type FindingDoc = Doc<"findings">;
type JobDoc = Doc<"jobs">;
type StepDoc = Doc<"steps">;

type DbDoc =
  | UserDoc
  | ProjectDoc
  | ArtifactDoc
  | ExtractDoc
  | RunDoc
  | MetricDoc
  | ReportDoc
  | FindingDoc
  | JobDoc
  | StepDoc;

type TableDoc<T extends TableNames> = Extract<DbDoc, { _id: Id<T> }>;
type InsertDoc<T extends TableNames> = Omit<
  TableDoc<T>,
  "_id" | "_creationTime"
>;
type PatchDoc<T extends TableNames> = Partial<InsertDoc<T>>;

type Filter = {
  field: string;
  op: "eq" | "gte";
  value: unknown;
};

type QueryCall = {
  table: TableNames;
  index?: string;
  filters: Filter[];
  order?: "asc" | "desc";
  limit?: number;
  mode?: "unique" | "take";
};

type Identity = {
  issuer: string;
  subject: string;
  tokenIdentifier: string;
};

type FilterBuilder = {
  eq: (field: string, value: unknown) => FilterBuilder;
  gte: (field: string, value: unknown) => FilterBuilder;
};

type QueryBuilder<T extends TableNames> = {
  withIndex: (
    index: string,
    filter: (q: FilterBuilder) => FilterBuilder
  ) => QueryBuilder<T>;
  order: (direction: "asc" | "desc") => QueryBuilder<T>;
  unique: () => Promise<TableDoc<T> | null>;
  take: (limit: number) => Promise<TableDoc<T>[]>;
};

type TestDb = {
  get: <T extends TableNames>(id: Id<T>) => Promise<TableDoc<T> | null>;
  query: <T extends TableNames>(table: T) => QueryBuilder<T>;
  insert: <T extends TableNames>(
    table: T,
    value: InsertDoc<T>
  ) => Promise<Id<T>>;
  patch: <T extends TableNames>(id: Id<T>, value: PatchDoc<T>) => Promise<void>;
};

type TestCtx = {
  auth: {
    getUserIdentity: () => Promise<Identity | null>;
  };
  db: TestDb;
};

type Handler<Args, Result> = {
  _handler: (ctx: TestCtx, args: Args) => Promise<Result>;
};

type Seed = {
  identity?: Identity | null;
  users?: UserDoc[];
  projects?: ProjectDoc[];
  artifacts?: ArtifactDoc[];
  extracts?: ExtractDoc[];
  runs?: RunDoc[];
  metrics?: MetricDoc[];
  reports?: ReportDoc[];
  findings?: FindingDoc[];
  jobs?: JobDoc[];
  steps?: StepDoc[];
};

type JobTraceArgs = {
  jobId: Id<"jobs">;
  limit?: number;
};

const ids = {
  owner: "users:owner" as Id<"users">,
  other: "users:other" as Id<"users">,
  project: "projects:petclinic" as Id<"projects">,
  otherProject: "projects:other" as Id<"projects">,
  artifact: "artifacts:k6" as Id<"artifacts">,
  extract: "extracts:owners" as Id<"extracts">,
  storage: "storage:k6" as Id<"_storage">,
  candidate: "runs:candidate" as Id<"runs">,
  baseline: "runs:baseline" as Id<"runs">,
  otherRun: "runs:other" as Id<"runs">,
  latency: "metrics:candidate-latency" as Id<"metrics">,
  cpu: "metrics:candidate-cpu" as Id<"metrics">,
  otherMetric: "metrics:other" as Id<"metrics">,
  existingReport: "reports:existing" as Id<"reports">,
} as const;

const owner = {
  _id: ids.owner,
  _creationTime: 1,
  authId: "auth-owner",
  email: "owner@example.test",
  updatedAt: 1,
} satisfies UserDoc;

const other = {
  _id: ids.other,
  _creationTime: 1,
  authId: "auth-other",
  email: "other@example.test",
  updatedAt: 1,
} satisfies UserDoc;

const project = {
  _id: ids.project,
  _creationTime: 1,
  userId: ids.owner,
  name: "PetClinic",
  slug: "petclinic",
  updatedAt: 1,
} satisfies ProjectDoc;

const otherProject = {
  _id: ids.otherProject,
  _creationTime: 1,
  userId: ids.other,
  name: "Other",
  slug: "other",
  updatedAt: 1,
} satisfies ProjectDoc;

const artifact = {
  _id: ids.artifact,
  _creationTime: 1,
  projectId: ids.project,
  storageId: ids.storage,
  source: "k6",
  kind: "upload",
  name: "petclinic.jsonl",
  contentType: "application/jsonl",
  checksum: "sha256:petclinic",
  size: 2048,
  status: "ready",
} satisfies ArtifactDoc;

const extract = {
  _id: ids.extract,
  _creationTime: 1,
  projectId: ids.project,
  artifactId: ids.artifact,
  kind: "log",
  text: "owners endpoint latency shifted while CPU increased",
  lineStart: 42,
  lineEnd: 42,
  index: 0,
} satisfies ExtractDoc;

const candidateRun = {
  _id: ids.candidate,
  _creationTime: 1,
  projectId: ids.project,
  artifactId: ids.artifact,
  source: "k6",
  name: "candidate owners regression",
  status: "ready",
  startedAt: 1_779_876_000_000,
  endedAt: 1_779_876_045_000,
  summary: {
    durationMs: 45_000,
    requestCount: 900,
    errorRate: 0.01,
    p95: 840,
  },
  updatedAt: 1,
} satisfies RunDoc;

const baselineRun = {
  ...candidateRun,
  _id: ids.baseline,
  name: "baseline owners healthy",
  summary: {
    durationMs: 45_000,
    requestCount: 920,
    errorRate: 0.0,
    p95: 410,
  },
} satisfies RunDoc;

const otherRun = {
  ...candidateRun,
  _id: ids.otherRun,
  projectId: ids.otherProject,
} satisfies RunDoc;

const latencyMetric = {
  _id: ids.latency,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.candidate,
  name: "http_req_duration",
  kind: "latency",
  unit: "ms",
  labels: {
    endpoint: "/owners",
    method: "GET",
  },
  stats: {
    count: 900,
    p50: 520,
    p95: 840,
    p99: 960,
    mean: 545,
  },
} satisfies MetricDoc;

const cpuMetric = {
  _id: ids.cpu,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.candidate,
  name: "process_cpu_seconds_total",
  kind: "infra",
  unit: "percent",
  labels: {
    service: "petclinic",
  },
  stats: {
    count: 4,
    mean: 82,
    max: 91,
  },
} satisfies MetricDoc;

const otherMetric = {
  ...latencyMetric,
  _id: ids.otherMetric,
  projectId: ids.otherProject,
  runId: ids.otherRun,
} satisfies MetricDoc;

const existingReport = {
  _id: ids.existingReport,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.candidate,
  baselineIds: [ids.baseline],
  status: "ready",
  verdict: "passed",
  title: "Previous healthy report",
  summary: {
    headline: "Previous run was healthy",
    body: "Stored report used only as valid report evidence.",
  },
  evidence: [
    {
      kind: "run",
      id: ids.candidate,
      label: "Candidate run",
    },
  ],
  updatedAt: 1,
} satisfies ReportDoc;

const getIdentity = (subject = "auth-owner"): Identity => ({
  issuer: "better-auth",
  subject,
  tokenIdentifier: `better-auth|${subject}`,
});

const getTableId = (doc: DbDoc) => doc._id.split(":")[0];

const getField = (doc: DbDoc, field: string) =>
  (doc as unknown as Record<string, unknown>)[field];

const matches = (doc: DbDoc, filters: Filter[]) =>
  filters.every((filter) => {
    const value = getField(doc, filter.field);

    if (filter.op === "eq") {
      return value === filter.value;
    }

    return (
      typeof value === "number" &&
      typeof filter.value === "number" &&
      value >= filter.value
    );
  });

const sortDocs = (docs: DbDoc[], call: QueryCall) => {
  if (!call.order) {
    return docs;
  }

  let field: "order" | "updatedAt" | undefined;

  if (call.index?.endsWith("order")) {
    field = "order";
  } else if (call.index?.endsWith("updatedAt")) {
    field = "updatedAt";
  }

  if (!field) {
    return docs;
  }

  return [...docs].sort((left, right) => {
    const leftValue = getField(left, field);
    const rightValue = getField(right, field);

    if (typeof leftValue !== "number" || typeof rightValue !== "number") {
      return 0;
    }

    return call.order === "desc"
      ? rightValue - leftValue
      : leftValue - rightValue;
  });
};

const getStore = (seed: Seed) =>
  [
    ...(seed.users ?? []),
    ...(seed.projects ?? []),
    ...(seed.artifacts ?? []),
    ...(seed.extracts ?? []),
    ...(seed.runs ?? []),
    ...(seed.metrics ?? []),
    ...(seed.reports ?? []),
    ...(seed.findings ?? []),
    ...(seed.jobs ?? []),
    ...(seed.steps ?? []),
  ] as DbDoc[];

const getCtx = (seed: Seed) => {
  const calls: QueryCall[] = [];
  const store = getStore(seed);

  const getQuery = <T extends TableNames>(table: T): QueryBuilder<T> => {
    const call: QueryCall = {
      table,
      filters: [],
    };
    calls.push(call);

    const query: QueryBuilder<T> = {
      withIndex: (index, filter) => {
        call.index = index;
        const filterBuilder: FilterBuilder = {
          eq: (field, value) => {
            call.filters.push({ field, op: "eq", value });

            return filterBuilder;
          },
          gte: (field, value) => {
            call.filters.push({ field, op: "gte", value });

            return filterBuilder;
          },
        };

        filter(filterBuilder);

        return query;
      },
      order: (direction) => {
        call.order = direction;

        return query;
      },
      unique: () => {
        call.mode = "unique";

        return Promise.resolve(
          (store.find(
            (doc) => getTableId(doc) === table && matches(doc, call.filters)
          ) ?? null) as TableDoc<T> | null
        );
      },
      take: (limit) => {
        call.mode = "take";
        call.limit = limit;

        const docs = sortDocs(
          store.filter(
            (doc) => getTableId(doc) === table && matches(doc, call.filters)
          ),
          call
        );

        return Promise.resolve(docs.slice(0, limit) as TableDoc<T>[]);
      },
    };

    return query;
  };

  const db: TestDb = {
    get: (id) =>
      Promise.resolve(
        (store.find((doc) => doc._id === id) ?? null) as TableDoc<
          typeof id extends Id<infer T> ? T : never
        > | null
      ),
    query: (table) => getQuery(table),
    insert: (table, value) => {
      const id = `${table}:created-${store.length}` as Id<typeof table>;
      const doc = {
        ...value,
        _id: id,
        _creationTime: 100 + store.length,
      } as TableDoc<typeof table>;
      store.push(doc);

      return Promise.resolve(id);
    },
    patch: (id, value) => {
      const doc = store.find((item) => item._id === id);

      if (doc) {
        Object.assign(doc, value);
      }

      return Promise.resolve();
    },
  };

  return {
    calls,
    ctx: {
      auth: {
        getUserIdentity: () =>
          Promise.resolve(
            seed.identity === undefined ? getIdentity() : seed.identity
          ),
      },
      db,
    },
    store,
  };
};

const getRows = <T extends TableNames>(store: DbDoc[], table: T) =>
  store.filter((doc) => getTableId(doc) === table) as TableDoc<T>[];

const asHandler = <Args, Result>(fn: unknown) => fn as Handler<Args, Result>;

const getSeed = () => ({
  users: [owner, other],
  projects: [project, otherProject],
  artifacts: [artifact],
  extracts: [extract],
  runs: [candidateRun, baselineRun, otherRun],
  metrics: [latencyMetric, cpuMetric, otherMetric],
  reports: [existingReport],
});

const startReport = async (seed: Seed = getSeed()) => {
  const { calls, ctx, store } = getCtx(seed);
  const handler = asHandler<ReportStartArgs, ReportStartResult>(start);
  const result = await handler._handler(ctx, {
    projectId: ids.project,
    runId: ids.candidate,
    baselineIds: [ids.baseline],
  });

  return { calls, ctx, result, store };
};

const completeReport = async (
  ctx: TestCtx,
  result: ReportStartResult,
  output: AnalysisResult = latencyRegressionReport
) =>
  await asHandler<
    CompleteReportArgs,
    {
      reportId: Id<"reports">;
      jobId: Id<"jobs">;
      findingIds: Id<"findings">[];
      status: "ready";
    }
  >(complete)._handler(ctx, {
    jobId: result.jobId,
    reportId: result.reportId,
    result: output,
  });

const evidenceKinds = (items: { evidence: ReportDoc["evidence"] }[]) =>
  items.flatMap((item) => item.evidence.map((evidence) => evidence.kind));

describe("report lifecycle", () => {
  it("validates report job and finding evidence fixtures", () => {
    const job = readFixture<{
      projectId: string;
      runId: string;
      baselineRunIds: string[];
      kind: string;
      status: string;
      step: string;
    }>("worker/report-job.json");
    const finding = readFixture<{
      metricId: string;
      artifactId: string;
      evidence: readonly { kind: string; label: string }[];
    }>("worker/finding-evidence.json");

    expect(job.kind).toBe("report");
    expect(job.status).toBe("queued");
    expect(job.baselineRunIds).toEqual(["runs:baseline"]);
    expect(finding.metricId).toBe("metrics:candidate-latency");
    expect(finding.artifactId).toBe("artifacts:k6");
    expect(finding.evidence.map((evidence) => evidence.kind)).toEqual([
      "metric",
      "artifact",
    ]);
    expect(
      finding.evidence.every((evidence) => evidence.label.length > 0)
    ).toBe(true);
  });

  it("starts a report by creating a job and generating report record", async () => {
    const { result, store } = await startReport();
    const jobs = getRows(store, "jobs");
    const reports = getRows(store, "reports");

    expect(result).toEqual({
      jobId: jobs[0]?._id,
      reportId: reports[1]?._id,
    });
    expect(jobs[0]).toMatchObject({
      projectId: ids.project,
      runId: ids.candidate,
      kind: "report",
      status: "queued",
    });
    expect(reports[1]).toMatchObject({
      projectId: ids.project,
      runId: ids.candidate,
      baselineIds: [ids.baseline],
      jobId: result.jobId,
      status: "generating",
      title: "Generating report",
    });
  });

  it("completes validated analysis into a ready report, ordered steps, and findings", async () => {
    const { ctx, result, store } = await startReport();
    const completion = await completeReport(ctx, result);

    const report = await ctx.db.get(result.reportId);
    const job = await ctx.db.get(result.jobId);
    const steps = getRows(store, "steps");
    const findings = getRows(store, "findings");

    expect(completion).toEqual({
      reportId: result.reportId,
      jobId: result.jobId,
      findingIds: findings.map((finding) => finding._id),
      status: "ready",
    });
    expect(report).toMatchObject({
      status: "ready",
      verdict: "failed",
      title: latencyRegressionReport.title,
      summary: latencyRegressionReport.summary,
      recommendation: latencyRegressionReport.recommendation,
    });
    expect(job).toMatchObject({
      status: "done",
      step: "write",
    });
    expect(steps.map((step) => step.order)).toEqual([0, 1, 2, 3]);
    expect(steps.map((step) => step.title)).toEqual(
      latencyRegressionReport.steps.map((step) => step.title)
    );
    expect(findings).toHaveLength(2);
    expect(findings.map((finding) => finding.status)).toEqual(["open", "open"]);
    expect(findings[0]).toMatchObject({
      projectId: ids.project,
      reportId: result.reportId,
      runId: ids.candidate,
      metricId: ids.latency,
      type: "regression",
      severity: "high",
    });
    expect(evidenceKinds([report as ReportDoc, ...findings])).toEqual(
      expect.arrayContaining(["run", "metric"])
    );
  });

  it("records failed analysis state and safe error details", async () => {
    const { ctx, result, store } = await startReport();
    const failure = await asHandler<FailReportArgs, { status: "failed" }>(
      fail
    )._handler(ctx, {
      jobId: result.jobId,
      reportId: result.reportId,
      error: {
        code: "WorkerUnavailable",
        message: "Analysis worker is unavailable",
        detail: "raw request contained auth header",
      },
    });

    const report = await ctx.db.get(result.reportId);
    const job = await ctx.db.get(result.jobId);
    const steps = getRows(store, "steps");

    expect(failure.status).toBe("failed");
    expect(report).toMatchObject({
      status: "failed",
      error: {
        code: "WorkerUnavailable",
        message: "Analysis worker is unavailable",
      },
    });
    expect(report?.error).not.toHaveProperty("detail");
    expect(job).toMatchObject({
      status: "failed",
      error: {
        code: "WorkerUnavailable",
        message: "Analysis worker is unavailable",
      },
    });
    expect(job?.error).not.toHaveProperty("detail");
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      status: "failed",
      title: "Report generation failed",
      evidence: [
        {
          kind: "report",
          id: result.reportId,
          label: "Failed report",
        },
        {
          kind: "run",
          id: ids.candidate,
          label: "Candidate run",
        },
      ],
    });
  });

  it("rejects candidate and baseline runs from different projects", async () => {
    const { ctx, store } = getCtx(getSeed());
    const handler = asHandler<ReportStartArgs, ReportStartResult>(start);

    await expect(
      handler._handler(ctx, {
        projectId: ids.project,
        runId: ids.candidate,
        baselineIds: [ids.otherRun],
      })
    ).rejects.toThrow("Baseline run not found");

    expect(getRows(store, "jobs")).toHaveLength(0);
    expect(getRows(store, "reports")).toEqual([existingReport]);
  });

  it("reads trace steps bounded and ordered by steps.by_jobId_order", async () => {
    const { calls, ctx, result, store } = await startReport();
    await completeReport(ctx, result);

    const traceResult = await asHandler<
      JobTraceArgs,
      { job: JobDoc; steps: StepDoc[] }
    >(trace)._handler(ctx, {
      jobId: result.jobId,
      limit: 2,
    });

    expect(traceResult.steps.map((step) => step.order)).toEqual([0, 1]);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "steps",
          index: "by_jobId_order",
          limit: 2,
          mode: "take",
        }),
      ])
    );
    expect(getRows(store, "steps").map((step) => step.order)).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it("rejects report evidence that does not reference valid product nouns", async () => {
    const { ctx, result } = await startReport();
    const invalidKind = {
      ...latencyRegressionReport,
      evidence: [
        {
          kind: "service",
          id: ids.latency,
          label: "Invalid service evidence",
        },
      ],
    } as unknown as AnalysisResult;

    await expect(completeReport(ctx, result, invalidKind)).rejects.toThrow(
      "evidence kind must be a valid product noun"
    );
  });

  it("rejects report evidence outside the report project", async () => {
    const { ctx, result } = await startReport();
    const invalid = {
      ...latencyRegressionReport,
      evidence: [
        {
          kind: "metric",
          id: ids.otherMetric,
          label: "Cross-project metric",
        },
      ],
    } satisfies AnalysisResult;

    await expect(completeReport(ctx, result, invalid)).rejects.toThrow(
      "report metric evidence not found"
    );
  });

  it("keeps ready report snapshots immutable", async () => {
    const { ctx, result } = await startReport();
    await completeReport(ctx, result);

    await expect(completeReport(ctx, result)).rejects.toThrow(
      "Report is immutable"
    );
  });

  it("smoke tests report lifecycle fixture output", async () => {
    const { ctx, result, store } = await startReport();
    await completeReport(ctx, result);

    const report = await ctx.db.get(result.reportId);
    const job = await ctx.db.get(result.jobId);
    const findings = getRows(store, "findings");
    const steps = getRows(store, "steps");

    console.info(
      [
        `candidate=${ids.candidate}`,
        `baselines=${ids.baseline}`,
        `job=${result.jobId}`,
        `report=${result.reportId}`,
        `findings=${findings.length}`,
        `status=${report?.status}/${job?.status}`,
        `steps=${steps.length}`,
      ].join(" ")
    );

    expect(report?.status).toBe("ready");
    expect(job?.status).toBe("done");
    expect(findings).toHaveLength(2);
    expect(steps).toHaveLength(4);
  });
});
