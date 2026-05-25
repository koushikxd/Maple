import { type FunctionReference, getFunctionName } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import { ask } from "../assistant";
import { require as requireProjectQuery } from "../projects";
import { searchFunctionNames } from "../report/assistant.report";
import {
  getReport,
  getRun,
  listFindings,
  listReports,
  listRuns,
  queryPrometheus,
  readArtifact,
  readSeries,
  readSteps,
  searchExtracts,
  searchMetrics,
} from "../search";

type UserDoc = Doc<"users">;
type ProjectDoc = Doc<"projects">;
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
  | UserDoc
  | ProjectDoc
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
  op: "eq" | "gte" | "search";
  value: unknown;
};

type QueryCall = {
  table: TableNames;
  index?: string;
  searchIndex?: string;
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
  search: (field: string, value: string) => FilterBuilder;
};

type QueryBuilder<T extends TableNames> = {
  withIndex: (
    index: string,
    filter: (q: FilterBuilder) => FilterBuilder
  ) => QueryBuilder<T>;
  withSearchIndex: (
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

type SearchCtx = TestCtx & {
  runQuery: <Result>(
    reference: FunctionReference<
      "query",
      "public",
      Record<string, unknown>,
      Result
    >,
    args: Record<string, unknown>
  ) => Promise<Result>;
  runMutation: () => Promise<never>;
};

type Handler<Args, Result, Ctx = TestCtx> = {
  _handler: (ctx: Ctx, args: Args) => Promise<Result>;
};

type UnknownHandler = Handler<Record<string, unknown>, unknown>;

type Seed = {
  identity?: Identity | null;
  users?: UserDoc[];
  projects?: ProjectDoc[];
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

type ProjectArgs = {
  projectId: Id<"projects">;
  limit?: number;
};

type RunArgs = {
  projectId: Id<"projects">;
  runId: Id<"runs">;
};

type MetricsArgs = {
  projectId: Id<"projects">;
  runId?: Id<"runs">;
  kind?: MetricDoc["kind"];
  text?: string;
  limit?: number;
};

type SeriesArgs = {
  projectId: Id<"projects">;
  metricId: Id<"metrics">;
  startIndex?: number;
  limit?: number;
};

type ReportArgs = {
  projectId: Id<"projects">;
  reportId: Id<"reports">;
};

type FindingArgs = {
  projectId: Id<"projects">;
  status?: FindingDoc["status"];
  limit?: number;
};

type ExtractArgs = {
  projectId: Id<"projects">;
  text: string;
  limit?: number;
};

type ArtifactArgs = {
  projectId: Id<"projects">;
  artifactId: Id<"artifacts">;
  startIndex?: number;
  limit?: number;
};

type StepsArgs = {
  projectId: Id<"projects">;
  jobId: Id<"jobs">;
  startOrder?: number;
  limit?: number;
};

type PrometheusArgs = {
  projectId: Id<"projects">;
  query: string;
  start?: number;
  end?: number;
};

type AssistantArgs = {
  projectId: Id<"projects">;
  question: string;
};

type EvidenceRef = ReportDoc["evidence"][number];

const WHITESPACE = /\s+/;
const EVIDENCE_KIND = /^(metric|artifact|extract|step|run|report)$/;

const ids = {
  owner: "users:owner" as Id<"users">,
  other: "users:other" as Id<"users">,
  project: "projects:petclinic" as Id<"projects">,
  otherProject: "projects:other" as Id<"projects">,
  artifact: "artifacts:k6" as Id<"artifacts">,
  otherArtifact: "artifacts:other" as Id<"artifacts">,
  storage: "storage:k6" as Id<"_storage">,
  run: "runs:candidate" as Id<"runs">,
  baseline: "runs:baseline" as Id<"runs">,
  otherRun: "runs:other" as Id<"runs">,
  latency: "metrics:latency" as Id<"metrics">,
  throughput: "metrics:throughput" as Id<"metrics">,
  cpu: "metrics:cpu" as Id<"metrics">,
  otherMetric: "metrics:other" as Id<"metrics">,
  report: "reports:regression" as Id<"reports">,
  finding: "findings:regression" as Id<"findings">,
  resolvedFinding: "findings:resolved" as Id<"findings">,
  otherFinding: "findings:other" as Id<"findings">,
  job: "jobs:report" as Id<"jobs">,
  extract: "extracts:owners" as Id<"extracts">,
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
  name: "petclinic-k6.jsonl",
  contentType: "application/jsonl",
  checksum: "sha256:petclinic",
  size: 4096,
  status: "ready",
} satisfies ArtifactDoc;

const otherArtifact = {
  ...artifact,
  _id: ids.otherArtifact,
  projectId: ids.otherProject,
} satisfies ArtifactDoc;

const run = {
  _id: ids.run,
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

const baseline = {
  ...run,
  _id: ids.baseline,
  name: "baseline owners healthy",
  startedAt: run.startedAt - 60_000,
  summary: {
    durationMs: 45_000,
    requestCount: 920,
    errorRate: 0,
    p95: 410,
  },
} satisfies RunDoc;

const otherRun = {
  ...run,
  _id: ids.otherRun,
  projectId: ids.otherProject,
  artifactId: ids.otherArtifact,
} satisfies RunDoc;

const latency = {
  _id: ids.latency,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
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

const throughput = {
  _id: ids.throughput,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
  name: "http_reqs",
  kind: "throughput",
  unit: "req/s",
  labels: {
    endpoint: "/owners",
  },
  stats: {
    count: 900,
    rate: 20,
  },
} satisfies MetricDoc;

const cpu = {
  _id: ids.cpu,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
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
  ...latency,
  _id: ids.otherMetric,
  projectId: ids.otherProject,
  runId: ids.otherRun,
} satisfies MetricDoc;

const report = {
  _id: ids.report,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
  baselineIds: [ids.baseline],
  jobId: ids.job,
  status: "ready",
  verdict: "failed",
  title: "Owners latency regression",
  summary: {
    headline: "p95 regressed on owners",
    body: "Candidate p95 exceeded the baseline by a meaningful margin.",
  },
  evidence: [
    {
      kind: "metric",
      id: ids.latency,
      label: "http_req_duration /owners",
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
  metricId: ids.latency,
  type: "regression",
  severity: "high",
  status: "open",
  title: "p95 latency regression",
  summary: "The owners endpoint crossed the regression gate.",
  evidence: [
    {
      kind: "metric",
      id: ids.latency,
      label: "http_req_duration /owners",
    },
  ],
  recommendation: {
    title: "Inspect owners query",
    body: "The latency shift localizes to the owners endpoint.",
  },
  updatedAt: 2,
} satisfies FindingDoc;

const resolvedFinding = {
  ...finding,
  _id: ids.resolvedFinding,
  status: "resolved",
  title: "Resolved older warning",
  updatedAt: 1,
} satisfies FindingDoc;

const otherFinding = {
  ...finding,
  _id: ids.otherFinding,
  projectId: ids.otherProject,
  runId: ids.otherRun,
} satisfies FindingDoc;

const job = {
  _id: ids.job,
  _creationTime: 1,
  projectId: ids.project,
  runId: ids.run,
  kind: "report",
  status: "done",
  step: "write",
  startedAt: 1,
  endedAt: 2,
  updatedAt: 2,
} satisfies JobDoc;

const withId = <T extends string>(table: T, suffix: number) =>
  `${table}:${suffix}`;

const makeRuns = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...run,
    _id: withId("runs", index) as Id<"runs">,
    name: `Run ${index}`,
    startedAt: run.startedAt + index,
  })) satisfies RunDoc[];

const makeSeries = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    _id: withId("series", index) as Id<"series">,
    _creationTime: index,
    projectId: ids.project,
    runId: ids.run,
    metricId: ids.latency,
    index,
    points: [
      {
        t: run.startedAt + index,
        v: 100 + index,
      },
    ],
  })) satisfies SeriesDoc[];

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

const makeExtracts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    _id: withId("extracts", index) as Id<"extracts">,
    _creationTime: index,
    projectId: ids.project,
    artifactId: ids.artifact,
    kind: index % 2 === 0 ? "log" : "json",
    text: `owners endpoint latency shifted at sample ${index}`,
    lineStart: 40 + index,
    lineEnd: 40 + index,
    path: index % 2 === 0 ? undefined : `$.metrics[${index}]`,
    index,
  })) satisfies ExtractDoc[];

const makeSteps = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    _id: withId("steps", index) as Id<"steps">,
    _creationTime: index,
    projectId: ids.project,
    jobId: ids.job,
    agent: "detector",
    kind: "tool",
    status: "succeeded",
    title: `Trace step ${index}`,
    summary: `Checked metric window ${index}`,
    evidence: [
      {
        kind: "metric",
        id: ids.latency,
        label: "http_req_duration /owners",
      },
    ],
    order: index,
  })) satisfies StepDoc[];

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

    if (filter.op === "search") {
      return (
        typeof value === "string" &&
        typeof filter.value === "string" &&
        filter.value
          .toLocaleLowerCase()
          .split(WHITESPACE)
          .every((term) => value.toLocaleLowerCase().includes(term))
      );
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

  let field: "order" | "startedAt" | "updatedAt" | undefined;

  if (call.index?.endsWith("order")) {
    field = "order";
  } else if (call.index?.endsWith("startedAt")) {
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
    ...(seed.users ?? []),
    ...(seed.projects ?? []),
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

const getCtx = (seed: Seed) => {
  const calls: QueryCall[] = [];
  const inserts: DbDoc[] = [];
  const patches: { id: string; value: Record<string, unknown> }[] = [];
  const store = getStore(seed);

  const getFilter = (call: QueryCall): FilterBuilder => {
    const filterBuilder: FilterBuilder = {
      eq: (field, value) => {
        call.filters.push({ field, op: "eq", value });

        return filterBuilder;
      },
      gte: (field, value) => {
        call.filters.push({ field, op: "gte", value });

        return filterBuilder;
      },
      search: (field, value) => {
        call.filters.push({ field, op: "search", value });

        return filterBuilder;
      },
    };

    return filterBuilder;
  };

  const getQuery = <T extends TableNames>(table: T): QueryBuilder<T> => {
    const call: QueryCall = {
      table,
      filters: [],
    };
    calls.push(call);

    const query: QueryBuilder<T> = {
      withIndex: (index, filter) => {
        call.index = index;
        filter(getFilter(call));

        return query;
      },
      withSearchIndex: (index, filter) => {
        call.searchIndex = index;
        filter(getFilter(call));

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
  };

  return { calls, ctx, inserts, patches, store };
};

const getSeed = (): Seed => ({
  users: [owner, other],
  projects: [project, otherProject],
  artifacts: [artifact, otherArtifact],
  extracts: makeExtracts(24),
  runs: [run, baseline, otherRun],
  metrics: [latency, throughput, cpu, otherMetric],
  series: makeSeries(30),
  reports: [report],
  findings: [finding, resolvedFinding, otherFinding],
  jobs: [job],
  steps: makeSteps(60),
});

const asHandler = <Args, Result, Ctx = TestCtx>(fn: unknown) =>
  fn as Handler<Args, Result, Ctx>;

const filterFields = (call: QueryCall) =>
  Object.fromEntries(
    call.filters.map((filter) => [`${filter.field}:${filter.op}`, filter.value])
  );

const getEvidence = (value: unknown): EvidenceRef[] => {
  if (Array.isArray(value)) {
    return value.flatMap((item) => getEvidence(item));
  }

  if (!value || typeof value !== "object") {
    return [];
  }

  const record = value as Record<string, unknown>;
  const nested = (value as { evidence?: unknown }).evidence;
  const items: EvidenceRef[] = [];

  if (isEvidence(record)) {
    items.push(record);
  }

  if (isEvidence(nested)) {
    items.push(nested);
  }

  if (Array.isArray(nested)) {
    items.push(...nested.filter(isEvidence));
  }

  for (const item of Object.values(record)) {
    if (typeof item === "object") {
      items.push(...getEvidence(item));
    }
  }

  return items;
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

const assertEvidence = (value: unknown) => {
  const evidence = getEvidence(value);

  if (evidence.length === 0) {
    throw new Error("Expected at least one evidence reference");
  }

  for (const item of evidence) {
    if (!EVIDENCE_KIND.test(item.kind)) {
      throw new Error(`Invalid evidence kind ${item.kind}`);
    }

    if (item.id.length === 0) {
      throw new Error("Evidence id is required");
    }

    if (item.label.length === 0) {
      throw new Error("Evidence label is required");
    }

    if (
      item.highlight?.kind === "text" &&
      (item.highlight.start < 0 || item.highlight.end <= item.highlight.start)
    ) {
      throw new Error("Invalid text highlight bounds");
    }

    if (item.highlight?.kind === "line") {
      const end = item.highlight.end ?? item.highlight.start;

      if (item.highlight.start <= 0 || end < item.highlight.start) {
        throw new Error("Invalid line highlight bounds");
      }
    }

    if (
      item.highlight?.kind === "time" &&
      item.highlight.end < item.highlight.start
    ) {
      throw new Error("Invalid time highlight bounds");
    }
  }
};

const getSearchCtx = (seed: Seed = getSeed()) => {
  const state = getCtx(seed);
  const handlers: Record<string, UnknownHandler> = {
    [searchFunctionNames.listRuns]: asHandler<Record<string, unknown>, unknown>(
      listRuns
    ),
    [searchFunctionNames.searchMetrics]: asHandler<
      Record<string, unknown>,
      unknown
    >(searchMetrics),
    [searchFunctionNames.listReports]: asHandler<
      Record<string, unknown>,
      unknown
    >(listReports),
    [searchFunctionNames.listFindings]: asHandler<
      Record<string, unknown>,
      unknown
    >(listFindings),
    [searchFunctionNames.searchExtracts]: asHandler<
      Record<string, unknown>,
      unknown
    >(searchExtracts),
    [searchFunctionNames.queryPrometheus]: asHandler<
      Record<string, unknown>,
      unknown
    >(queryPrometheus),
    "projects:require": asHandler<Record<string, unknown>, unknown>(
      requireProjectQuery
    ),
  };
  const actionCtx: SearchCtx = {
    ...state.ctx,
    runQuery: async (reference, args) => {
      const name = getFunctionName(reference);
      const handler = handlers[name];

      if (!handler) {
        throw new Error(`Unhandled query ${name}`);
      }

      return (await handler._handler(state.ctx, args)) as never;
    },
    runMutation: () =>
      Promise.reject(new Error("Assistant must stay stateless")),
  };

  return { ...state, actionCtx };
};

describe("search seam", () => {
  it("exposes bounded runs and rejects cross-project run reads", async () => {
    const { calls, ctx } = getCtx({
      ...getSeed(),
      runs: [run, ...makeRuns(25), otherRun],
    });
    const listHandler = asHandler<ProjectArgs, unknown[]>(listRuns);
    const getHandler = asHandler<RunArgs, unknown>(getRun);

    const runs = await listHandler._handler(ctx, {
      projectId: ids.project,
      limit: 99,
    });
    const detail = await getHandler._handler(ctx, {
      projectId: ids.project,
      runId: ids.run,
    });
    await expect(
      getHandler._handler(ctx, {
        projectId: ids.project,
        runId: ids.otherRun,
      })
    ).rejects.toThrow("Run not found");

    expect(runs).toHaveLength(20);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "runs",
          index: "by_projectId_startedAt",
          limit: 20,
          mode: "take",
          order: "desc",
        }),
      ])
    );
    assertEvidence(runs);
    assertEvidence(detail);
  });

  it("searches metrics through bounded run-scoped indexes", async () => {
    const { calls, ctx } = getCtx(getSeed());
    const handler = asHandler<MetricsArgs, unknown[]>(searchMetrics);

    const metrics = await handler._handler(ctx, {
      projectId: ids.project,
      text: "owners",
      limit: 99,
    });

    expect(metrics).toHaveLength(2);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "runs",
          index: "by_projectId_startedAt",
          limit: 5,
          mode: "take",
        }),
        expect.objectContaining({
          table: "metrics",
          index: "by_runId_kind",
          limit: 20,
          mode: "take",
        }),
      ])
    );
    expect(metrics).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          metric: expect.objectContaining({ _id: ids.otherMetric }),
        }),
      ])
    );
    assertEvidence(metrics);
  });

  it("reads bounded series windows and rejects foreign metrics", async () => {
    const { calls, ctx } = getCtx(getSeed());
    const handler = asHandler<SeriesArgs, { chunks: SeriesDoc[] }>(readSeries);

    const result = await handler._handler(ctx, {
      projectId: ids.project,
      metricId: ids.latency,
      startIndex: 5,
      limit: 999,
    });
    await expect(
      handler._handler(ctx, {
        projectId: ids.project,
        metricId: ids.otherMetric,
      })
    ).rejects.toThrow("Metric not found");

    expect(result.chunks).toHaveLength(20);
    expect(result.chunks[0]?.index).toBe(5);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "series",
          index: "by_metricId_index",
          limit: 20,
          mode: "take",
        }),
      ])
    );
    assertEvidence(result);
  });

  it("loads reports with associated findings without project scans", async () => {
    const { calls, ctx } = getCtx({
      ...getSeed(),
      reports: [report, ...makeReports(25)],
      findings: makeFindings(55),
    });
    const listHandler = asHandler<ProjectArgs, unknown[]>(listReports);
    const getHandler = asHandler<ReportArgs, { findings: FindingDoc[] }>(
      getReport
    );

    const reports = await listHandler._handler(ctx, {
      projectId: ids.project,
      limit: 999,
    });
    const detail = await getHandler._handler(ctx, {
      projectId: ids.project,
      reportId: ids.report,
    });

    expect(reports).toHaveLength(20);
    expect(detail.findings).toHaveLength(50);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "reports",
          index: "by_projectId",
          limit: 20,
          mode: "take",
        }),
        expect.objectContaining({
          table: "findings",
          index: "by_reportId",
          limit: 50,
          mode: "take",
        }),
      ])
    );
    assertEvidence(reports);
    assertEvidence(detail);
  });

  it("lists findings by verified project and status with bounded reads", async () => {
    const { calls, ctx } = getCtx({
      ...getSeed(),
      findings: [...makeFindings(55), resolvedFinding, otherFinding],
    });
    const handler = asHandler<FindingArgs, unknown[]>(listFindings);

    const findings = await handler._handler(ctx, {
      projectId: ids.project,
      status: "open",
      limit: 999,
    });

    expect(findings).toHaveLength(50);
    expect(findings).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          finding: expect.objectContaining({ _id: ids.otherFinding }),
        }),
      ])
    );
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
    assertEvidence(findings);
  });

  it("searches extracts with text highlights and bounded full-text results", async () => {
    const { calls, ctx } = getCtx(getSeed());
    const handler = asHandler<ExtractArgs, unknown[]>(searchExtracts);

    const extracts = await handler._handler(ctx, {
      projectId: ids.project,
      text: "owners latency",
      limit: 999,
    });

    expect(extracts).toHaveLength(10);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "extracts",
          searchIndex: "search_text",
          limit: 10,
          mode: "take",
        }),
      ])
    );
    expect(filterFields(calls.at(-1) as QueryCall)).toMatchObject({
      "text:search": "owners latency",
      "projectId:eq": ids.project,
    });
    assertEvidence(extracts);
    expect(getEvidence(extracts)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          highlight: expect.objectContaining({
            kind: "text",
          }),
        }),
      ])
    );
  });

  it("reads bounded artifact extracts and trace steps", async () => {
    const { calls, ctx } = getCtx(getSeed());
    const artifactHandler = asHandler<ArtifactArgs, { extracts: unknown[] }>(
      readArtifact
    );
    const stepsHandler = asHandler<StepsArgs, { steps: unknown[] }>(readSteps);

    const artifactResult = await artifactHandler._handler(ctx, {
      projectId: ids.project,
      artifactId: ids.artifact,
      startIndex: 3,
      limit: 999,
    });
    const stepsResult = await stepsHandler._handler(ctx, {
      projectId: ids.project,
      jobId: ids.job,
      startOrder: 4,
      limit: 999,
    });

    expect(artifactResult.extracts).toHaveLength(20);
    expect(stepsResult.steps).toHaveLength(50);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "extracts",
          index: "by_artifactId_index",
          limit: 20,
          mode: "take",
        }),
        expect.objectContaining({
          table: "steps",
          index: "by_jobId_order",
          limit: 50,
          mode: "take",
        }),
      ])
    );
    assertEvidence(artifactResult);
    assertEvidence(stepsResult);
  });

  it("returns explicit unsupported status for live Prometheus queries", async () => {
    const { ctx } = getCtx(getSeed());
    const handler = asHandler<
      PrometheusArgs,
      { status: string; reason: string }
    >(queryPrometheus);

    const result = await handler._handler(ctx, {
      projectId: ids.project,
      query: "rate(http_requests_total[5m])",
    });

    expect(result).toMatchObject({
      provider: "prometheus",
      status: "unsupported",
    });
    expect(result.reason).toContain("not wired");
  });

  it("enforces ownership for every search tool", async () => {
    const { ctx } = getCtx({
      ...getSeed(),
      identity: getIdentity("auth-other"),
    });

    await expect(
      asHandler<ProjectArgs, unknown>(listRuns)._handler(ctx, {
        projectId: ids.project,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<RunArgs, unknown>(getRun)._handler(ctx, {
        projectId: ids.project,
        runId: ids.run,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<MetricsArgs, unknown>(searchMetrics)._handler(ctx, {
        projectId: ids.project,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<SeriesArgs, unknown>(readSeries)._handler(ctx, {
        projectId: ids.project,
        metricId: ids.latency,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<ProjectArgs, unknown>(listReports)._handler(ctx, {
        projectId: ids.project,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<ReportArgs, unknown>(getReport)._handler(ctx, {
        projectId: ids.project,
        reportId: ids.report,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<FindingArgs, unknown>(listFindings)._handler(ctx, {
        projectId: ids.project,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<ExtractArgs, unknown>(searchExtracts)._handler(ctx, {
        projectId: ids.project,
        text: "owners",
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<ArtifactArgs, unknown>(readArtifact)._handler(ctx, {
        projectId: ids.project,
        artifactId: ids.artifact,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<StepsArgs, unknown>(readSteps)._handler(ctx, {
        projectId: ids.project,
        jobId: ids.job,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      asHandler<PrometheusArgs, unknown>(queryPrometheus)._handler(ctx, {
        projectId: ids.project,
        query: "up",
      })
    ).rejects.toThrow("Unauthorized");
  });
});

describe("assistant search action", () => {
  it("answers from scoped evidence without writing chat state", async () => {
    const { actionCtx, calls, inserts, patches } = getSearchCtx();
    const handler = asHandler<
      AssistantArgs,
      { answer: string; citations: EvidenceRef[] },
      SearchCtx
    >(ask);

    const result = await handler._handler(actionCtx, {
      projectId: ids.project,
      question: "Why did owners p95 latency regress?",
    });

    expect(result.answer).toContain("stored project evidence");
    expect(result.answer).toContain("no chat state was persisted");
    expect(result.citations.length).toBeGreaterThan(0);
    expect(inserts).toEqual([]);
    expect(patches).toEqual([]);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table: "runs" }),
        expect.objectContaining({ table: "metrics" }),
        expect.objectContaining({ table: "reports" }),
        expect.objectContaining({ table: "findings" }),
        expect.objectContaining({ table: "extracts" }),
      ])
    );
    assertEvidence(result.citations);
  });

  it("reports unsupported provider behavior instead of faking Prometheus data", async () => {
    const { actionCtx, calls } = getSearchCtx();
    const handler = asHandler<
      AssistantArgs,
      { answer: string; citations: EvidenceRef[] },
      SearchCtx
    >(ask);

    const result = await handler._handler(actionCtx, {
      projectId: ids.project,
      question: "Check live Prometheus CPU for owners",
    });

    expect(result.answer).toContain("prometheus provider status");
    expect(result.answer).toContain("no provider data was fetched");
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "extracts",
          searchIndex: "search_text",
        }),
      ])
    );
    assertEvidence(result.citations);
  });
});
