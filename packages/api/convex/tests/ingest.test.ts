import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id, TableNames } from "@/_generated/dataModel";
import { k6Quickpizza } from "@/fixtures/ingest.fixture";
import type {
  IngestOutput,
  PersistIngestArgs,
  PersistIngestResult,
  UploadIngestArgs,
} from "@/ingest";
import { persist, prepareUpload, upload } from "@/ingest";
import {
  MAX_EXTRACT_TEXT,
  MAX_EXTRACTS,
  MAX_SERIES_POINTS,
} from "@/report/ingest.report";
import {
  AUTH_OTHER_ID,
  AUTH_OWNER_ID,
  type AuthDoc,
  type AuthIdentity,
  type AuthQueryArgs,
  type AuthSeed,
  getAuthDoc,
  getIdentity,
} from "./auth.fixture";

type ProjectDoc = Doc<"projects">;
type ConnectionDoc = Doc<"connections">;
type ArtifactDoc = Doc<"artifacts">;
type ExtractDoc = Doc<"extracts">;
type RunDoc = Doc<"runs">;
type MetricDoc = Doc<"metrics">;
type SeriesDoc = Doc<"series">;

type DbDoc =
  | ProjectDoc
  | ConnectionDoc
  | ArtifactDoc
  | ExtractDoc
  | RunDoc
  | MetricDoc
  | SeriesDoc;

type TableDoc<T extends TableNames> = Extract<DbDoc, { _id: Id<T> }>;
type InsertDoc<T extends TableNames> = Omit<
  TableDoc<T>,
  "_id" | "_creationTime"
>;
type PatchDoc<T extends TableNames> = Partial<InsertDoc<T>>;

type Filter = {
  field: string;
  value: unknown;
};

type FilterBuilder = {
  eq: (field: string, value: unknown) => FilterBuilder;
};

type QueryBuilder<T extends TableNames> = {
  withIndex: (
    index: string,
    filter: (q: FilterBuilder) => FilterBuilder
  ) => QueryBuilder<T>;
  unique: () => Promise<TableDoc<T> | null>;
  take: (limit: number) => Promise<TableDoc<T>[]>;
};

type TestDb = {
  get: <T extends TableNames>(id: Id<T>) => Promise<TableDoc<T> | null>;
  system: {
    get: (
      table: "_storage",
      id: Id<"_storage">
    ) => Promise<{
      _creationTime: number;
      _id: Id<"_storage">;
      contentType?: string;
      sha256: string;
      size: number;
    } | null>;
  };
  query: <T extends TableNames>(table: T) => QueryBuilder<T>;
  insert: <T extends TableNames>(
    table: T,
    value: InsertDoc<T>
  ) => Promise<Id<T>>;
  patch: <T extends TableNames>(id: Id<T>, value: PatchDoc<T>) => Promise<void>;
};

type TestAuth = {
  getUserIdentity: () => Promise<AuthIdentity | null>;
};

type TestCtx = {
  auth: TestAuth;
  db: TestDb;
  runQuery: (
    reference: unknown,
    args: AuthQueryArgs
  ) => Promise<AuthDoc | null>;
};

type TestStorage = {
  get: (id: Id<"_storage">) => Promise<Blob | null>;
};

type TestActionCtx = {
  runMutation: (
    ref: unknown,
    args: PersistIngestArgs
  ) => Promise<PersistIngestResult>;
  runQuery: (
    ref: unknown,
    args: Pick<UploadIngestArgs, "connectionId" | "projectId" | "storageId">
  ) => Promise<{
    authId: string;
    metadata: {
      contentType?: string;
      sha256: string;
      size: number;
    };
  }>;
  storage: TestStorage;
};

type Handler<Args, Result, Ctx = TestCtx> = {
  _handler: (ctx: Ctx, args: Args) => Promise<Result>;
};

type Seed = AuthSeed & {
  identity?: AuthIdentity | null;
  projects?: ProjectDoc[];
  connections?: ConnectionDoc[];
};

const ids = {
  project: "projects:owned" as Id<"projects">,
  otherProject: "projects:other" as Id<"projects">,
  connection: "connections:upload" as Id<"connections">,
  otherConnection: "connections:other" as Id<"connections">,
  storage: "storage:k6" as Id<"_storage">,
} as const;

const k6Content = readFileSync(
  new URL(
    "../../../../crates/ingest/fixtures/k6/quickpizza.jsonl",
    import.meta.url
  ),
  "utf8"
);
const k6Sha256 =
  "9e61696690eb49780fd3f32c3a63f1cd7631d648c2e45f35a5be31aa223dbac8";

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
  kind: "upload",
  name: "Uploads",
  status: "active",
  config: {
    kind: "upload",
  },
  updatedAt: 1,
} satisfies ConnectionDoc;

const otherConnection = {
  ...connection,
  _id: ids.otherConnection,
  projectId: ids.otherProject,
} satisfies ConnectionDoc;

const artifact = {
  storageId: ids.storage,
  source: "k6",
  kind: "upload",
  name: "quickpizza.jsonl",
  contentType: "application/jsonl",
  checksum: "sha256:quickpizza",
  size: 4096,
} satisfies PersistIngestArgs["artifact"];

const cloneOutput = (value: typeof k6Quickpizza): IngestOutput =>
  structuredClone(value) as unknown as IngestOutput;

const output = cloneOutput(k6Quickpizza);

const getTableId = (doc: DbDoc) => doc._id.split(":")[0];

const getField = (doc: DbDoc, field: string) =>
  (doc as unknown as Record<string, unknown>)[field];

const matches = (doc: DbDoc, filters: Filter[]) =>
  filters.every((filter) => getField(doc, filter.field) === filter.value);

const getStore = (seed: Seed) =>
  [...(seed.projects ?? []), ...(seed.connections ?? [])] as DbDoc[];

const getCtx = (seed: Seed) => {
  const store = getStore(seed);

  const getQuery = <T extends TableNames>(table: T): QueryBuilder<T> => {
    const filters: Filter[] = [];
    const query: QueryBuilder<T> = {
      withIndex: (_index, filter) => {
        const builder: FilterBuilder = {
          eq: (field, value) => {
            filters.push({ field, value });

            return builder;
          },
        };

        filter(builder);

        return query;
      },
      unique: () =>
        Promise.resolve(
          (store.find(
            (doc) => getTableId(doc) === table && matches(doc, filters)
          ) ?? null) as TableDoc<T> | null
        ),
      take: (limit) =>
        Promise.resolve(
          store
            .filter((doc) => getTableId(doc) === table && matches(doc, filters))
            .slice(0, limit) as TableDoc<T>[]
        ),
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
    system: {
      get: (_table, id) =>
        Promise.resolve(
          id === ids.storage
            ? {
                _id: ids.storage,
                _creationTime: 1,
                contentType: "application/jsonl",
                sha256: k6Sha256,
                size: 2304,
              }
            : null
        ),
    },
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
    ctx: {
      auth: {
        getUserIdentity: () =>
          Promise.resolve(
            seed.identity === undefined ? getIdentity() : seed.identity
          ),
      },
      db,
      runQuery: (_reference: unknown, args: AuthQueryArgs) =>
        Promise.resolve(getAuthDoc(seed, args)),
    },
    store,
  };
};

const getRows = <T extends TableNames>(store: DbDoc[], table: T) =>
  store.filter((doc) => getTableId(doc) === table) as TableDoc<T>[];

const getSeed = () => ({
  projects: [project, otherProject],
  connections: [connection, otherConnection],
});

const getPersistHandler = () =>
  persist as unknown as Handler<PersistIngestArgs, PersistIngestResult>;

const getPrepareUploadHandler = () =>
  prepareUpload as unknown as Handler<
    Pick<UploadIngestArgs, "connectionId" | "projectId" | "storageId">,
    {
      authId: string;
      metadata: {
        contentType?: string;
        sha256: string;
        size: number;
      };
    }
  >;

const getUploadHandler = () =>
  upload as unknown as Handler<
    UploadIngestArgs,
    PersistIngestResult,
    TestActionCtx
  >;

const getActionCtx = (
  seed: Seed,
  blob: Blob | null = new Blob([k6Content])
) => {
  const { ctx, store } = getCtx(seed);
  const storageGet = vi.fn(async () => blob);
  const actionCtx: TestActionCtx = {
    runMutation: async (_ref, args) =>
      await getPersistHandler()._handler(ctx, args),
    runQuery: async (_ref, args) =>
      await getPrepareUploadHandler()._handler(ctx, args),
    storage: {
      get: storageGet,
    },
  };

  return { actionCtx, store, storageGet };
};

const getArgs = (
  override: Partial<PersistIngestArgs> = {}
): PersistIngestArgs => ({
  authId: AUTH_OWNER_ID,
  projectId: ids.project,
  artifact,
  result: {
    ok: true,
    output,
  },
  ...override,
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("ingest persistence", () => {
  it("ingests an authorized uploaded k6 artifact through storage, worker, and persisted rows", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const response = {
      ok: true,
      data: output,
    };
    const fetchWorker = vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        name: string;
        payload: {
          content: string;
          kind: string;
        };
        source: string;
      };

      expect(body).toMatchObject({
        name: "quickpizza.jsonl",
        payload: {
          content: k6Content,
          kind: "inline",
        },
        source: "k6",
      });

      return new Response(JSON.stringify(response), {
        headers: { "content-type": "application/json" },
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchWorker);

    const { actionCtx, store, storageGet } = getActionCtx(
      getSeed(),
      new Blob([k6Content], { type: "application/jsonl" })
    );
    const result = await getUploadHandler()._handler(actionCtx, {
      projectId: ids.project,
      storageId: ids.storage,
      name: "quickpizza.jsonl",
      connectionId: ids.connection,
    });

    const artifacts = getRows(store, "artifacts");
    const runs = getRows(store, "runs");
    const metrics = getRows(store, "metrics");
    const series = getRows(store, "series");
    const extracts = getRows(store, "extracts");

    expect(storageGet).toHaveBeenCalledWith(ids.storage);
    expect(fetchWorker).toHaveBeenCalledWith(
      "http://worker.test/ingest",
      expect.objectContaining({ method: "POST" })
    );
    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 1,
      metrics: 3,
      series: 3,
      extracts: 4,
    });
    expect(artifacts[0]).toMatchObject({
      projectId: ids.project,
      connectionId: ids.connection,
      storageId: ids.storage,
      source: "k6",
      kind: "upload",
      name: "quickpizza.jsonl",
      contentType: "application/jsonl",
      checksum: `sha256:${k6Sha256}`,
      size: 2304,
      status: "ready",
    });
    expect(runs[0]).toMatchObject({
      projectId: ids.project,
      connectionId: ids.connection,
      artifactId: result.artifactId,
      source: "k6",
      status: "ready",
    });
    expect(metrics).toHaveLength(3);
    expect(series).toHaveLength(3);
    expect(extracts).toHaveLength(4);
  });

  it("rejects unauthorized upload before storage read and worker call", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const fetchWorker = vi.fn();
    vi.stubGlobal("fetch", fetchWorker);

    const { actionCtx, store, storageGet } = getActionCtx(getSeed());

    await expect(
      getUploadHandler()._handler(actionCtx, {
        projectId: ids.otherProject,
        storageId: ids.storage,
        name: "quickpizza.jsonl",
      })
    ).rejects.toThrow("Unauthorized");

    expect(storageGet).not.toHaveBeenCalled();
    expect(fetchWorker).not.toHaveBeenCalled();
    expect(getRows(store, "artifacts")).toHaveLength(0);
    expect(getRows(store, "runs")).toHaveLength(0);
  });

  it("rejects cross-project upload connections before storage read and worker call", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const fetchWorker = vi.fn();
    vi.stubGlobal("fetch", fetchWorker);

    const { actionCtx, store, storageGet } = getActionCtx(getSeed());

    await expect(
      getUploadHandler()._handler(actionCtx, {
        projectId: ids.project,
        connectionId: ids.otherConnection,
        storageId: ids.storage,
        name: "quickpizza.jsonl",
      })
    ).rejects.toThrow("Connection not found");

    expect(storageGet).not.toHaveBeenCalled();
    expect(fetchWorker).not.toHaveBeenCalled();
    expect(getRows(store, "artifacts")).toHaveLength(0);
    expect(getRows(store, "runs")).toHaveLength(0);
  });

  it("rejects invalid worker JSON before persistence", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("{", {
            headers: { "content-type": "application/json" },
            status: 200,
          })
      )
    );

    const { actionCtx, store, storageGet } = getActionCtx(getSeed());
    await expect(
      getUploadHandler()._handler(actionCtx, {
        projectId: ids.project,
        storageId: ids.storage,
        name: "quickpizza.jsonl",
      })
    ).rejects.toThrow("Worker response JSON is invalid");

    expect(storageGet).toHaveBeenCalledWith(ids.storage);
    expect(getRows(store, "artifacts")).toHaveLength(0);
    expect(getRows(store, "runs")).toHaveLength(0);
    expect(getRows(store, "metrics")).toHaveLength(0);
    expect(getRows(store, "series")).toHaveLength(0);
    expect(getRows(store, "extracts")).toHaveLength(0);
  });

  it("persists safe failed state for worker parse failures", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: false,
              error: {
                code: "parse_error",
                message: "artifact could not be parsed",
                detail:
                  "signed_url=https://user:pass@files.test/k6 Authorization Bearer raw payload cookie user-agent",
              },
            }),
            {
              headers: { "content-type": "application/json" },
              status: 400,
            }
          )
      )
    );

    const { actionCtx, store } = getActionCtx(getSeed());
    const result = await getUploadHandler()._handler(actionCtx, {
      projectId: ids.project,
      storageId: ids.storage,
      name: "quickpizza.jsonl",
    });
    const artifacts = getRows(store, "artifacts");
    const stored = JSON.stringify(artifacts);

    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 0,
      metrics: 0,
      series: 0,
      extracts: 0,
    });
    expect(artifacts[0]).toMatchObject({
      status: "failed",
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
      },
    });
    expect(artifacts[0]?.error).not.toHaveProperty("detail");
    expect(stored).not.toContain("signed_url");
    expect(stored).not.toContain("Authorization");
    expect(stored).not.toContain("Bearer");
    expect(stored).not.toContain("cookie");
    expect(stored).not.toContain("user-agent");
    expect(stored).not.toContain("raw payload");
    expect(stored).not.toContain("user:pass");
    expect(getRows(store, "runs")).toHaveLength(0);
    expect(getRows(store, "metrics")).toHaveLength(0);
    expect(getRows(store, "series")).toHaveLength(0);
    expect(getRows(store, "extracts")).toHaveLength(0);
  });

  it("persists a validated worker fixture into artifact, run, metric, series, and extract rows", async () => {
    const { ctx, store } = getCtx(getSeed());
    const result = await getPersistHandler()._handler(ctx, getArgs());

    const artifacts = getRows(store, "artifacts");
    const runs = getRows(store, "runs");
    const metrics = getRows(store, "metrics");
    const series = getRows(store, "series");
    const extracts = getRows(store, "extracts");

    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 1,
      metrics: 3,
      series: 3,
      extracts: 4,
    });
    expect(artifacts[0]).toMatchObject({
      projectId: ids.project,
      storageId: ids.storage,
      status: "ready",
    });
    expect(runs[0]).toMatchObject({
      projectId: ids.project,
      artifactId: result.artifactId,
      source: "k6",
      status: "ready",
      summary: output.run.summary,
    });
    expect(metrics.map((metric) => metric.kind)).toEqual([
      "latency",
      "throughput",
      "errorRate",
    ]);
    expect(series.map((chunk) => chunk.metricId)).toEqual(
      metrics.map((metric) => metric._id)
    );
    expect(extracts.map((extract) => extract.index)).toEqual([0, 1, 2, 3]);
  });

  it("rejects invalid worker output before writing database rows", async () => {
    const { ctx, store } = getCtx(getSeed());
    const invalid = {
      ...output,
      series: [
        {
          ...output.series[0],
          metricIndex: 99,
        },
      ],
    } satisfies IngestOutput;

    await expect(
      getPersistHandler()._handler(
        ctx,
        getArgs({ result: { ok: true, output: invalid } })
      )
    ).rejects.toThrow("series metricIndex");

    expect(getRows(store, "artifacts")).toHaveLength(0);
    expect(getRows(store, "runs")).toHaveLength(0);
    expect(getRows(store, "metrics")).toHaveLength(0);
    expect(getRows(store, "series")).toHaveLength(0);
    expect(getRows(store, "extracts")).toHaveLength(0);
  });

  it("marks failed ingest state without persisting raw worker details", async () => {
    const { ctx, store } = getCtx(getSeed());
    const result = await getPersistHandler()._handler(
      ctx,
      getArgs({
        result: {
          ok: false,
          run: output.run,
          error: {
            code: "ParseError",
            message: "Could not parse k6 JSON",
            detail: "raw payload line 12 contains user_agent=secret",
          },
        },
      })
    );

    const artifacts = getRows(store, "artifacts");
    const runs = getRows(store, "runs");

    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 1,
      metrics: 0,
      series: 0,
      extracts: 0,
    });
    expect(artifacts[0]).toMatchObject({
      status: "failed",
      error: {
        code: "ParseError",
        message: "Could not parse k6 JSON",
      },
    });
    expect(artifacts[0]?.error).not.toHaveProperty("detail");
    expect(runs[0]).toMatchObject({
      status: "failed",
      artifactId: result.artifactId,
      error: {
        code: "ParseError",
        message: "Could not parse k6 JSON",
      },
    });
    expect(runs[0]?.error).not.toHaveProperty("detail");
    expect(getRows(store, "metrics")).toHaveLength(0);
    expect(getRows(store, "extracts")).toHaveLength(0);
  });

  it("rejects cross-project child references before writing", async () => {
    const { ctx, store } = getCtx(getSeed());

    await expect(
      getPersistHandler()._handler(
        ctx,
        getArgs({
          artifact: {
            ...artifact,
            connectionId: ids.otherConnection,
          },
        })
      )
    ).rejects.toThrow("Connection not found");

    expect(getRows(store, "artifacts")).toHaveLength(0);
    expect(getRows(store, "runs")).toHaveLength(0);
  });

  it("enforces deterministic bounds for series chunks and extracts", async () => {
    const { ctx: seriesCtx } = getCtx(getSeed());
    const tooManyPoints = {
      ...output,
      series: [
        {
          ...output.series[0],
          points: Array.from({ length: MAX_SERIES_POINTS + 1 }, (_, index) => ({
            t: output.run.startedAt + index,
            v: index,
          })),
        },
      ],
    } satisfies IngestOutput;

    await expect(
      getPersistHandler()._handler(
        seriesCtx,
        getArgs({ result: { ok: true, output: tooManyPoints } })
      )
    ).rejects.toThrow(`${MAX_SERIES_POINTS} points`);

    const { ctx: extractCtx } = getCtx(getSeed());
    const tooManyExtracts = {
      ...output,
      extracts: Array.from({ length: MAX_EXTRACTS + 1 }, (_, index) => ({
        ...output.extracts[0],
        index,
      })),
    } satisfies IngestOutput;

    await expect(
      getPersistHandler()._handler(
        extractCtx,
        getArgs({ result: { ok: true, output: tooManyExtracts } })
      )
    ).rejects.toThrow(`${MAX_EXTRACTS} items`);

    const { ctx: textCtx } = getCtx(getSeed());
    const oversizedExtract = {
      ...output,
      extracts: [
        {
          ...output.extracts[0],
          text: "x".repeat(MAX_EXTRACT_TEXT + 1),
        },
      ],
    } satisfies IngestOutput;

    await expect(
      getPersistHandler()._handler(
        textCtx,
        getArgs({ result: { ok: true, output: oversizedExtract } })
      )
    ).rejects.toThrow(`${MAX_EXTRACT_TEXT} chars`);
  });
});
