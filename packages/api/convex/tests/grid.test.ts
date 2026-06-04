import { describe, expect, it } from "vitest";
import type { Doc, Id, TableNames } from "@/_generated/dataModel";
import { get as getArtifact, list as listArtifacts } from "@/artifacts";
import {
  create as createConnection,
  disable as disableConnection,
  get as getConnection,
  list as listConnections,
  update as updateConnection,
} from "@/connections";
import {
  get as getFinding,
  list as listFindings,
  updateStatus,
} from "@/findings";
import { trace } from "@/jobs";
import {
  archive as archiveProject,
  get as getProject,
  overview,
} from "@/projects";
import { get as getReport, status as getReportStatus } from "@/reports";
import { get as getRun, listSeries } from "@/runs";

type ProjectDoc = Doc<"projects">;
type ConnectionDoc = Doc<"connections">;
type SecretDoc = Doc<"secrets">;
type ArtifactDoc = Doc<"artifacts">;
type ExtractDoc = Doc<"extracts">;
type RunDoc = Doc<"runs">;
type MetricDoc = Doc<"metrics">;
type SeriesDoc = Doc<"series">;
type ReportDoc = Doc<"reports">;
type FindingDoc = Doc<"findings">;
type JobDoc = Doc<"jobs">;
type StepDoc = Doc<"steps">;

type DbDoc =
  | ProjectDoc
  | ConnectionDoc
  | SecretDoc
  | ArtifactDoc
  | ExtractDoc
  | RunDoc
  | MetricDoc
  | SeriesDoc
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

type PatchCall = {
  id: string;
  value: Record<string, unknown>;
};

type Identity = {
  issuer: string;
  subject: string;
  tokenIdentifier: string;
  sessionId?: string;
};

type AuthWhere = {
  field: string;
  operator?: "gt";
  value: unknown;
};

type AuthQueryArgs = {
  model: string;
  where?: AuthWhere[];
};

type AuthUser = {
  _id: string;
  _creationTime: number;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: number;
  updatedAt: number;
};

type AuthSession = {
  _id: string;
  _creationTime: number;
  expiresAt: number;
  token: string;
  createdAt: number;
  updatedAt: number;
  userId: string;
};

type AuthDoc = AuthUser | AuthSession;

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
  runQuery: (
    reference: unknown,
    args: AuthQueryArgs
  ) => Promise<AuthDoc | null>;
  storage: {
    getUrl: (storageId: Id<"_storage">) => Promise<string | null>;
  };
};

type Handler<Args, Result> = {
  _handler: (ctx: TestCtx, args: Args) => Promise<Result>;
};

type Seed = {
  identity?: Identity | null;
  authUsers?: AuthUser[];
  authSessions?: AuthSession[];
  projects?: ProjectDoc[];
  connections?: ConnectionDoc[];
  secrets?: SecretDoc[];
  artifacts?: ArtifactDoc[];
  extracts?: ExtractDoc[];
  runs?: RunDoc[];
  metrics?: MetricDoc[];
  series?: SeriesDoc[];
  reports?: ReportDoc[];
  findings?: FindingDoc[];
  jobs?: JobDoc[];
  steps?: StepDoc[];
};

type ProjectScopedArgs = {
  projectId: Id<"projects">;
};

type ConnectionCreateArgs = ProjectScopedArgs & {
  kind: ConnectionDoc["kind"];
  name: string;
  config: ConnectionDoc["config"];
};

type ConnectionUpdateArgs = Omit<ConnectionCreateArgs, "projectId"> & {
  connectionId: Id<"connections">;
};

type ConnectionIdArgs = {
  connectionId: Id<"connections">;
};

type FindingListArgs = ProjectScopedArgs & {
  status: FindingDoc["status"];
  limit?: number;
};

type FindingIdArgs = {
  findingId: Id<"findings">;
};

type FindingStatusArgs = ProjectScopedArgs &
  FindingIdArgs & {
    status: FindingDoc["status"];
  };

type RunIdArgs = {
  runId: Id<"runs">;
};

type SeriesArgs = {
  metricId: Id<"metrics">;
  kind: MetricDoc["kind"];
  startIndex?: number;
  limit?: number;
};

type ReportIdArgs = {
  reportId: Id<"reports">;
};

type ArtifactIdArgs = {
  artifactId: Id<"artifacts">;
};

type JobTraceArgs = {
  jobId: Id<"jobs">;
  limit?: number;
};

const AUTH_OWNER_ID = "auth-owner";
const AUTH_OTHER_ID = "auth-other";
const OWNER_SESSION_ID = "session-owner";
const OTHER_SESSION_ID = "session-other";

const ids = {
  project: "projects:owned" as Id<"projects">,
  otherProject: "projects:other" as Id<"projects">,
  connection: "connections:prometheus" as Id<"connections">,
  secret: "secrets:prometheus" as Id<"secrets">,
  artifact: "artifacts:k6" as Id<"artifacts">,
  storage: "storage:k6" as Id<"_storage">,
  run: "runs:k6" as Id<"runs">,
  metric: "metrics:latency" as Id<"metrics">,
  report: "reports:regression" as Id<"reports">,
  finding: "findings:regression" as Id<"findings">,
  otherFinding: "findings:other" as Id<"findings">,
  job: "jobs:report" as Id<"jobs">,
};

const ownerAuth = {
  _id: AUTH_OWNER_ID,
  _creationTime: 1,
  name: "Owner",
  email: "owner@example.test",
  emailVerified: true,
  createdAt: 1,
  updatedAt: 1,
} satisfies AuthUser;

const otherAuth = {
  _id: AUTH_OTHER_ID,
  _creationTime: 1,
  name: "Other",
  email: "other@example.test",
  emailVerified: true,
  createdAt: 1,
  updatedAt: 1,
} satisfies AuthUser;

const ownerSession = {
  _id: OWNER_SESSION_ID,
  _creationTime: 1,
  expiresAt: Date.now() + 60_000,
  token: "owner-token",
  createdAt: 1,
  updatedAt: 1,
  userId: AUTH_OWNER_ID,
} satisfies AuthSession;

const otherSession = {
  _id: OTHER_SESSION_ID,
  _creationTime: 1,
  expiresAt: Date.now() + 60_000,
  token: "other-token",
  createdAt: 1,
  updatedAt: 1,
  userId: AUTH_OTHER_ID,
} satisfies AuthSession;

const project = {
  _id: ids.project,
  _creationTime: 1,
  userId: AUTH_OWNER_ID,
  name: "PetClinic",
  slug: "petclinic",
  updatedAt: 1,
} satisfies ProjectDoc;

const otherProject = {
  _id: ids.otherProject,
  _creationTime: 1,
  userId: AUTH_OTHER_ID,
  name: "Other",
  slug: "other",
  updatedAt: 1,
} satisfies ProjectDoc;

const connection = {
  _id: ids.connection,
  _creationTime: 1,
  projectId: ids.project,
  kind: "prometheus",
  name: "Prometheus",
  status: "active",
  config: {
    kind: "prometheus",
    endpoint: "https://metrics.example.test",
  },
  updatedAt: 1,
} satisfies ConnectionDoc;

const secret = {
  _id: ids.secret,
  _creationTime: 1,
  projectId: ids.project,
  connectionId: ids.connection,
  kind: "prometheus",
  method: "bearer",
  token: "secret-token",
  updatedAt: 1,
} satisfies SecretDoc;

const artifact = {
  _id: ids.artifact,
  _creationTime: 1,
  projectId: ids.project,
  storageId: ids.storage,
  source: "k6",
  kind: "upload",
  name: "quickpizza.jsonl",
  contentType: "application/jsonl",
  checksum: "sha256:test",
  size: 1024,
  status: "ready",
} satisfies ArtifactDoc;

const run = {
  _id: ids.run,
  _creationTime: 1,
  projectId: ids.project,
  artifactId: ids.artifact,
  source: "k6",
  name: "quickpizza",
  status: "ready",
  startedAt: 1_779_876_000_000,
  endedAt: 1_779_876_004_000,
  summary: {
    durationMs: 4000,
    requestCount: 5,
    errorRate: 0.2,
    p95: 573.22,
  },
  updatedAt: 1,
} satisfies RunDoc;

const metric = {
  _id: ids.metric,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
  name: "http_req_duration",
  kind: "latency",
  unit: "ms",
  labels: {},
  stats: {
    count: 5,
    p50: 141.2,
    p95: 573.22,
    p99: 603.68,
    mean: 283.3,
  },
} satisfies MetricDoc;

const report = {
  _id: ids.report,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
  baselineIds: [],
  jobId: ids.job,
  status: "ready",
  verdict: "failed",
  title: "p95 regression",
  summary: {
    headline: "p95 regressed",
    body: "p95 increased during the final window.",
  },
  evidence: [
    {
      kind: "metric",
      id: ids.metric,
      label: "http_req_duration p95",
    },
  ],
  updatedAt: 1,
} satisfies ReportDoc;

const finding = {
  _id: ids.finding,
  _creationTime: 1,
  projectId: ids.project,
  reportId: ids.report,
  runId: ids.run,
  metricId: ids.metric,
  type: "regression",
  severity: "high",
  status: "open",
  title: "p95 latency regression",
  summary: "p95 crossed the regression gate.",
  evidence: [
    {
      kind: "metric",
      id: ids.metric,
      label: "http_req_duration p95",
    },
  ],
  updatedAt: 1,
} satisfies FindingDoc;

const otherFinding = {
  ...finding,
  _id: ids.otherFinding,
  projectId: ids.otherProject,
} satisfies FindingDoc;

const job = {
  _id: ids.job,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
  kind: "report",
  status: "running",
  step: "detect",
  startedAt: 1,
  updatedAt: 1,
} satisfies JobDoc;

const getIdentity = (
  subject = AUTH_OWNER_ID,
  sessionId = OWNER_SESSION_ID
): Identity => ({
  issuer: "better-auth",
  subject,
  sessionId,
  tokenIdentifier: `better-auth|${subject}`,
});

const withId = <T extends string>(table: T, suffix: number) =>
  `${table}:${suffix}`;

const makeRuns = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...run,
    _id: withId("runs", index) as Id<"runs">,
    startedAt: run.startedAt + index,
  })) satisfies RunDoc[];

const makeReports = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...report,
    _id: withId("reports", index) as Id<"reports">,
    title: `Report ${index}`,
  })) satisfies ReportDoc[];

const makeFindings = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...finding,
    _id: withId("findings", index) as Id<"findings">,
    title: `Finding ${index}`,
    updatedAt: index,
  })) satisfies FindingDoc[];

const makeMetrics = () =>
  [
    metric,
    {
      ...metric,
      _id: "metrics:throughput" as Id<"metrics">,
      name: "http_reqs",
      kind: "throughput",
      unit: "req/s",
      stats: {
        count: 5,
        rate: 1.25,
      },
    },
    {
      ...metric,
      _id: "metrics:error-rate" as Id<"metrics">,
      name: "http_req_failed",
      kind: "errorRate",
      unit: "ratio",
      stats: {
        count: 5,
        rate: 0.2,
      },
    },
    {
      ...metric,
      _id: "metrics:cpu" as Id<"metrics">,
      name: "process_cpu_seconds_total",
      kind: "infra",
      unit: "percent",
      labels: {
        service: "petclinic",
      },
      stats: {
        count: 4,
        mean: 16,
        max: 22.7,
      },
    },
  ] satisfies MetricDoc[];

const makeSeries = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    _id: withId("series", index) as Id<"series">,
    _creationTime: index,
    projectId: ids.project,
    runId: ids.run,
    metricId: ids.metric,
    index,
    points: [
      {
        t: run.startedAt + index,
        v: 100 + index,
      },
    ],
  })) satisfies SeriesDoc[];

const makeSteps = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    _id: withId("steps", index) as Id<"steps">,
    _creationTime: index,
    projectId: ids.project,
    jobId: ids.job,
    agent: "detector",
    kind: "tool",
    status: "succeeded",
    title: `Step ${index}`,
    evidence: [],
    order: index,
  })) satisfies StepDoc[];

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

  let field: "startedAt" | "updatedAt" | undefined;

  if (call.index?.endsWith("startedAt")) {
    field = "startedAt";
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
    ...(seed.projects ?? []),
    ...(seed.connections ?? []),
    ...(seed.secrets ?? []),
    ...(seed.artifacts ?? []),
    ...(seed.extracts ?? []),
    ...(seed.runs ?? []),
    ...(seed.metrics ?? []),
    ...(seed.series ?? []),
    ...(seed.reports ?? []),
    ...(seed.findings ?? []),
    ...(seed.jobs ?? []),
    ...(seed.steps ?? []),
  ] as DbDoc[];

const authMatches = (doc: AuthDoc, where: AuthWhere[]) =>
  where.every((filter) => {
    const value = doc[filter.field as keyof AuthDoc];

    if (filter.operator === "gt") {
      return (
        typeof value === "number" &&
        typeof filter.value === "number" &&
        value > filter.value
      );
    }

    return value === filter.value;
  });

const getAuthDoc = (seed: Seed, args: AuthQueryArgs) => {
  if (args.model === "session") {
    const docs = seed.authSessions ?? [ownerSession, otherSession];

    return docs.find((doc) => authMatches(doc, args.where ?? [])) ?? null;
  }

  if (args.model === "user") {
    const docs = seed.authUsers ?? [ownerAuth, otherAuth];

    return docs.find((doc) => authMatches(doc, args.where ?? [])) ?? null;
  }

  return null;
};

const getCtx = (seed: Seed) => {
  const calls: QueryCall[] = [];
  const inserts: DbDoc[] = [];
  const patches: PatchCall[] = [];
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
        _creationTime: 100,
      } as TableDoc<typeof table>;
      store.push(doc);
      inserts.push(doc);

      return Promise.resolve(id);
    },
    patch: (id, value) => {
      const doc = store.find((item) => item._id === id);

      if (doc) {
        Object.assign(doc, value);
      }

      patches.push({
        id,
        value: value as Record<string, unknown>,
      });

      return Promise.resolve();
    },
  };

  const ctx: TestCtx = {
    auth: {
      getUserIdentity: () =>
        Promise.resolve(
          seed.identity === undefined ? getIdentity() : seed.identity
        ),
    },
    db,
    runQuery: (_reference, args) => Promise.resolve(getAuthDoc(seed, args)),
    storage: {
      getUrl: (storageId) =>
        Promise.resolve(`https://files.example.test/${storageId}`),
    },
  };

  return { calls, ctx, inserts, patches, store };
};

const asHandler = <Args, Result>(fn: unknown) => fn as Handler<Args, Result>;

const filterFields = (call: QueryCall) =>
  Object.fromEntries(
    call.filters.map((filter) => [`${filter.field}:${filter.op}`, filter.value])
  );

describe("grid operations", () => {
  it("loads bounded project overview slices from the verified current user's project", async () => {
    const { calls, ctx, patches } = getCtx({
      projects: [project],
      connections: [connection],
      runs: makeRuns(25),
      reports: makeReports(22),
      findings: makeFindings(24),
    });
    const getHandler = asHandler<ProjectScopedArgs, ProjectDoc>(getProject);
    const overviewHandler = asHandler<ProjectScopedArgs, unknown>(overview);
    const archiveHandler = asHandler<ProjectScopedArgs, null>(archiveProject);

    const projectResult = await getHandler._handler(ctx, {
      projectId: ids.project,
    });
    const overviewResult = await overviewHandler._handler(ctx, {
      projectId: ids.project,
    });
    await archiveHandler._handler(ctx, { projectId: ids.project });

    expect(projectResult).not.toHaveProperty("userId");
    expect(overviewResult).toMatchObject({
      runs: expect.arrayContaining([expect.objectContaining({ source: "k6" })]),
      reports: expect.arrayContaining([
        expect.objectContaining({ title: "Report 0" }),
      ]),
      findings: expect.arrayContaining([
        expect.objectContaining({ status: "open" }),
      ]),
      connections: [expect.objectContaining({ name: "Prometheus" })],
    });
    expect((overviewResult as { runs: unknown[] }).runs).toHaveLength(20);
    expect((overviewResult as { reports: unknown[] }).reports).toHaveLength(20);
    expect((overviewResult as { findings: unknown[] }).findings).toHaveLength(
      20
    );
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "runs",
          index: "by_projectId_startedAt",
          order: "desc",
          limit: 20,
          mode: "take",
        }),
        expect.objectContaining({
          table: "reports",
          index: "by_projectId",
          limit: 20,
          mode: "take",
        }),
        expect.objectContaining({
          table: "findings",
          index: "by_projectId_status_updatedAt",
          order: "desc",
          limit: 20,
          mode: "take",
        }),
        expect.objectContaining({
          table: "connections",
          index: "by_projectId",
          limit: 20,
          mode: "take",
        }),
      ])
    );
    expect(patches[0]?.id).toBe(ids.project);
    expect(patches[0]?.value.archivedAt).toEqual(expect.any(Number));
  });

  it("manages connections through redacted public config without reading secrets", async () => {
    const { calls, ctx, inserts, patches } = getCtx({
      projects: [project],
      connections: [connection],
      secrets: [secret],
    });
    const listHandler = asHandler<ProjectScopedArgs, ConnectionDoc[]>(
      listConnections
    );
    const getHandler = asHandler<ConnectionIdArgs, ConnectionDoc>(
      getConnection
    );
    const createHandler = asHandler<ConnectionCreateArgs, Id<"connections">>(
      createConnection
    );
    const updateHandler = asHandler<ConnectionUpdateArgs, null>(
      updateConnection
    );
    const disableHandler = asHandler<ConnectionIdArgs, null>(disableConnection);

    const listed = await listHandler._handler(ctx, { projectId: ids.project });
    const fetched = await getHandler._handler(ctx, {
      connectionId: ids.connection,
    });
    await createHandler._handler(ctx, {
      projectId: ids.project,
      kind: "upload",
      name: "Uploads",
      config: { kind: "upload" },
    });
    await updateHandler._handler(ctx, {
      connectionId: ids.connection,
      kind: "prometheus",
      name: "Prometheus prod",
      config: {
        kind: "prometheus",
        endpoint: "https://metrics.example.test/prod",
      },
    });
    await disableHandler._handler(ctx, { connectionId: ids.connection });

    expect(listed[0]).not.toHaveProperty("token");
    expect(listed[0]).not.toHaveProperty("password");
    expect(listed[0]).not.toHaveProperty("headerValue");
    expect(fetched).toMatchObject({
      config: {
        kind: "prometheus",
        endpoint: "https://metrics.example.test",
      },
    });
    expect(calls.some((call) => call.table === "secrets")).toBe(false);
    expect(inserts[0]).toMatchObject({
      projectId: ids.project,
      kind: "upload",
      status: "active",
      config: { kind: "upload" },
    });
    expect(patches.map((patch) => patch.value.status)).toContain("disabled");
  });

  it("loads run detail metrics through metrics.by_runId_kind and bounds series windows", async () => {
    const { calls, ctx } = getCtx({
      projects: [project],
      runs: [run],
      metrics: makeMetrics(),
      series: makeSeries(30),
    });
    const runHandler = asHandler<RunIdArgs, { metrics: MetricDoc[] }>(getRun);
    const seriesHandler = asHandler<SeriesArgs, SeriesDoc[]>(listSeries);

    const detail = await runHandler._handler(ctx, { runId: ids.run });
    const chunks = await seriesHandler._handler(ctx, {
      metricId: ids.metric,
      kind: "latency",
      startIndex: 5,
      limit: 999,
    });

    expect(detail.metrics.map((item) => item.kind)).toEqual([
      "latency",
      "throughput",
      "errorRate",
      "infra",
    ]);
    expect(
      calls.filter(
        (call) => call.table === "metrics" && call.index === "by_runId_kind"
      )
    ).toHaveLength(4);
    expect(chunks).toHaveLength(20);
    expect(chunks[0]?.index).toBe(5);
    expect(chunks.at(-1)?.index).toBe(24);
    expect(calls.at(-1)).toMatchObject({
      table: "series",
      index: "by_metricId_index",
      limit: 20,
      mode: "take",
    });
    expect(filterFields(calls.at(-1) as QueryCall)).toMatchObject({
      "metricId:eq": ids.metric,
      "index:gte": 5,
    });
  });

  it("loads report detail findings through findings.by_reportId and returns report status", async () => {
    const { calls, ctx } = getCtx({
      projects: [project],
      reports: [report],
      findings: [finding],
    });
    const detailHandler = asHandler<ReportIdArgs, { findings: FindingDoc[] }>(
      getReport
    );
    const statusHandler = asHandler<
      ReportIdArgs,
      { status: ReportDoc["status"] }
    >(getReportStatus);

    const detail = await detailHandler._handler(ctx, {
      reportId: ids.report,
    });
    const status = await statusHandler._handler(ctx, {
      reportId: ids.report,
    });

    expect(detail.findings).toEqual([finding]);
    expect(status).toMatchObject({ status: "ready", jobId: ids.job });
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "findings",
          index: "by_reportId",
          limit: 50,
          mode: "take",
        }),
      ])
    );
  });

  it("lists and updates findings only inside the verified project", async () => {
    const { calls, ctx, patches } = getCtx({
      projects: [project, otherProject],
      findings: [finding, otherFinding],
    });
    const listHandler = asHandler<FindingListArgs, FindingDoc[]>(listFindings);
    const getHandler = asHandler<FindingIdArgs, FindingDoc>(getFinding);
    const updateHandler = asHandler<FindingStatusArgs, null>(updateStatus);

    const openFindings = await listHandler._handler(ctx, {
      projectId: ids.project,
      status: "open",
      limit: 100,
    });
    const fetched = await getHandler._handler(ctx, {
      findingId: ids.finding,
    });
    await expect(
      updateHandler._handler(ctx, {
        projectId: ids.project,
        findingId: ids.otherFinding,
        status: "resolved",
      })
    ).rejects.toThrow("Finding not found");

    expect(openFindings).toEqual([finding]);
    expect(fetched).toEqual(finding);
    expect(patches).toEqual([]);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "findings",
          index: "by_projectId_status_updatedAt",
          limit: 50,
          mode: "take",
          order: "desc",
        }),
      ])
    );
  });

  it("reads bounded artifact metadata, signed URLs, and job trace steps", async () => {
    const { calls, ctx } = getCtx({
      projects: [project],
      artifacts: [artifact],
      jobs: [job],
      steps: makeSteps(3),
    });
    const artifactListHandler = asHandler<ProjectScopedArgs, ArtifactDoc[]>(
      listArtifacts
    );
    const artifactGetHandler = asHandler<
      ArtifactIdArgs,
      { artifact: ArtifactDoc; url: string | null }
    >(getArtifact);
    const traceHandler = asHandler<
      JobTraceArgs,
      { job: JobDoc; steps: StepDoc[] }
    >(trace);

    const artifacts = await artifactListHandler._handler(ctx, {
      projectId: ids.project,
    });
    const detail = await artifactGetHandler._handler(ctx, {
      artifactId: ids.artifact,
    });
    const traceResult = await traceHandler._handler(ctx, {
      jobId: ids.job,
      limit: 2,
    });

    expect(artifacts).toEqual([artifact]);
    expect(detail).toEqual({
      artifact,
      url: `https://files.example.test/${ids.storage}`,
    });
    expect(traceResult.steps.map((step) => step.order)).toEqual([0, 1]);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "artifacts",
          index: "by_projectId",
          limit: 20,
          mode: "take",
        }),
        expect.objectContaining({
          table: "steps",
          index: "by_jobId_order",
          limit: 2,
          mode: "take",
        }),
      ])
    );
  });
});
