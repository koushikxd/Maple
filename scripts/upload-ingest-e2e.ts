import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import type { DocumentByName, SystemDataModel } from "convex/server";
import type {
  Doc,
  Id,
  TableNames,
} from "../packages/api/convex/_generated/dataModel";
import type {
  PersistIngestArgs,
  PersistIngestResult,
  UploadIngestArgs,
} from "../packages/api/convex/ingest";
import { persist, prepareUpload, upload } from "../packages/api/convex/ingest";
import {
  AUTH_OWNER_ID,
  type AuthDoc,
  type AuthIdentity,
  type AuthQueryArgs,
  type AuthSeed,
  getAuthDoc,
  getIdentity,
} from "../packages/api/convex/tests/auth.fixture";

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
  "_creationTime" | "_id"
>;
type PatchDoc<T extends TableNames> = Partial<InsertDoc<T>>;
type StorageDoc = DocumentByName<SystemDataModel, "_storage"> & {
  bytes: Buffer;
};
type Filter = {
  field: string;
  op: "eq" | "gte";
  value: unknown;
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
  system: {
    get: (table: "_storage", id: Id<"_storage">) => Promise<StorageDoc | null>;
  };
  query: <T extends TableNames>(table: T) => QueryBuilder<T>;
  insert: <T extends TableNames>(
    table: T,
    value: InsertDoc<T>
  ) => Promise<Id<T>>;
  patch: <T extends TableNames>(id: Id<T>, value: PatchDoc<T>) => Promise<void>;
};
type TestCtx = {
  auth: {
    getUserIdentity: () => Promise<AuthIdentity | null>;
  };
  db: TestDb;
  runQuery: (
    reference: unknown,
    args: AuthQueryArgs
  ) => Promise<AuthDoc | null>;
};
type PrepareUploadHandler = (typeof prepareUpload)["_handler"];
type PrepareUploadArgs = Parameters<PrepareUploadHandler>[1];
type PrepareUploadResult = Awaited<ReturnType<PrepareUploadHandler>>;
type TestActionCtx = {
  runMutation: (
    ref: unknown,
    args: PersistIngestArgs
  ) => Promise<PersistIngestResult>;
  runQuery: (
    ref: unknown,
    args: PrepareUploadArgs
  ) => Promise<PrepareUploadResult>;
  storage: {
    generateUploadUrl: () => Promise<string>;
    get: (id: Id<"_storage">) => Promise<Blob | null>;
    getUrl: (id: Id<"_storage">) => Promise<string | null>;
  };
};
type Handler<Args, Result, Ctx = TestCtx> = {
  _handler: (ctx: Ctx, args: Args) => Promise<Result>;
};
type Seed = AuthSeed & {
  identity?: AuthIdentity | null;
  projects?: ProjectDoc[];
  connections?: ConnectionDoc[];
  artifacts?: ArtifactDoc[];
  extracts?: ExtractDoc[];
  runs?: RunDoc[];
  metrics?: MetricDoc[];
  series?: SeriesDoc[];
};
type ArtifactResponse = {
  body: Buffer | string;
  headers?: Record<string, string>;
  status: number;
};
type ArtifactServer = {
  close: () => Promise<void>;
  url: string;
};

const exec = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;
const MAX_ARTIFACT_BYTES = 250 * 1024 * 1024;
const SECRET_STRINGS = [
  "signed_url",
  "token=abc123",
  "Authorization",
  "Bearer",
  "cookie",
  "raw payload",
  "user-agent",
  "user:pass",
] as const;

const ids = {
  project: "projects:upload-e2e" as Id<"projects">,
  connection: "connections:upload-e2e" as Id<"connections">,
} as const;

const project = {
  _id: ids.project,
  _creationTime: 1,
  userId: AUTH_OWNER_ID,
  name: "Upload E2E",
  slug: "upload-e2e",
  updatedAt: 1,
} satisfies ProjectDoc;

const connection = {
  _id: ids.connection,
  _creationTime: 1,
  projectId: ids.project,
  kind: "upload",
  name: "Upload E2E",
  status: "active",
  config: {
    kind: "upload",
  },
  updatedAt: 1,
} satisfies ConnectionDoc;

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const getTableId = (doc: DbDoc) => doc._id.split(":")[0];

const getField = (doc: DbDoc, field: string) =>
  (doc as unknown as Record<string, unknown>)[field];

const matches = (doc: DbDoc, filters: readonly Filter[]) =>
  filters.every((filter) => {
    const value = getField(doc, filter.field);

    if (filter.op === "gte") {
      return (
        typeof value === "number" &&
        typeof filter.value === "number" &&
        value >= filter.value
      );
    }

    return value === filter.value;
  });

const getStore = (seed: Seed) =>
  [
    ...(seed.projects ?? []),
    ...(seed.connections ?? []),
    ...(seed.artifacts ?? []),
    ...(seed.extracts ?? []),
    ...(seed.runs ?? []),
    ...(seed.metrics ?? []),
    ...(seed.series ?? []),
  ] as DbDoc[];

const getRows = <T extends TableNames>(store: DbDoc[], table: T) =>
  store.filter((doc) => getTableId(doc) === table) as TableDoc<T>[];

const getQuery = <T extends TableNames>(
  store: DbDoc[],
  table: T
): QueryBuilder<T> => {
  const filters: Filter[] = [];
  let direction: "asc" | "desc" = "asc";
  const query: QueryBuilder<T> = {
    withIndex: (_index, filter) => {
      const builder: FilterBuilder = {
        eq: (field, value) => {
          filters.push({ field, op: "eq", value });

          return builder;
        },
        gte: (field, value) => {
          filters.push({ field, op: "gte", value });

          return builder;
        },
      };

      filter(builder);

      return query;
    },
    order: (nextDirection) => {
      direction = nextDirection;

      return query;
    },
    unique: () =>
      Promise.resolve(
        (store.find(
          (doc) => getTableId(doc) === table && matches(doc, filters)
        ) ?? null) as TableDoc<T> | null
      ),
    take: (limit) => {
      const rows = store
        .filter((doc) => getTableId(doc) === table && matches(doc, filters))
        .slice(0, limit);

      if (direction === "desc") {
        rows.reverse();
      }

      return Promise.resolve(rows as TableDoc<T>[]);
    },
  };

  return query;
};

const getCtx = (seed: Seed, storage: Map<Id<"_storage">, StorageDoc>) => {
  const store = getStore(seed);
  const db: TestDb = {
    get: (id) =>
      Promise.resolve(
        (store.find((doc) => doc._id === id) ?? null) as TableDoc<
          typeof id extends Id<infer T> ? T : never
        > | null
      ),
    system: {
      get: (_table, id) => Promise.resolve(storage.get(id) ?? null),
    },
    query: (table) => getQuery(store, table),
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

const getPersistHandler = () =>
  persist as unknown as Handler<PersistIngestArgs, PersistIngestResult>;

const getPrepareUploadHandler = () =>
  prepareUpload as unknown as Handler<PrepareUploadArgs, PrepareUploadResult>;

const getUploadHandler = () =>
  upload as unknown as Handler<
    UploadIngestArgs,
    PersistIngestResult,
    TestActionCtx
  >;

const getFreeAddress = () =>
  new Promise<string>((resolve, reject) => {
    const server = createTcpServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      if (typeof address !== "object" || address === null) {
        server.close();
        reject(new Error("failed to allocate local port"));
        return;
      }

      server.close(() => {
        resolve(`127.0.0.1:${address.port}`);
      });
    });
  });

const waitForWorker = async (baseUrl: string) => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/health`);

      if (response.ok) {
        return;
      }
    } catch {
      await wait(500);
    }
  }

  throw new Error("worker did not become ready");
};

const startWorker = async () => {
  const addr = await getFreeAddress();
  const baseUrl = `http://${addr}`;

  await exec(
    "cargo",
    [
      "build",
      "--quiet",
      "--manifest-path",
      "crates/Cargo.toml",
      "-p",
      "cruize-worker",
    ],
    { cwd: ROOT }
  );

  const child = spawn(
    "cargo",
    [
      "run",
      "--quiet",
      "--manifest-path",
      "crates/Cargo.toml",
      "-p",
      "cruize-worker",
    ],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        CRUIZE_WORKER_ADDR: addr,
      },
      stdio: "ignore",
    }
  );

  await waitForWorker(baseUrl);

  return { baseUrl, child };
};

const stopWorker = async (worker: ChildProcess) => {
  if (worker.killed) {
    return;
  }

  await new Promise<void>((resolve) => {
    worker.once("exit", () => {
      resolve();
    });
    worker.kill();
    setTimeout(resolve, 1000);
  });
};

const closeServer = (server: Server) =>
  new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });

const serveArtifact = (response: ArtifactResponse): Promise<ArtifactServer> =>
  new Promise((resolve, reject) => {
    const server = createServer((_request, res) => {
      const body =
        typeof response.body === "string"
          ? Buffer.from(response.body)
          : response.body;
      const headers = {
        "content-length": String(body.byteLength),
        "content-type": "application/jsonl",
        ...(response.headers ?? {}),
      };

      res.writeHead(response.status, headers);
      res.end(body);
    });

    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      if (typeof address !== "object" || address === null) {
        server.close();
        reject(new Error("failed to allocate artifact server port"));
        return;
      }

      resolve({
        close: () => closeServer(server),
        url: `http://127.0.0.1:${address.port}/artifact?token=abc123`,
      });
    });
  });

const addStorage = (
  storage: Map<Id<"_storage">, StorageDoc>,
  id: Id<"_storage">,
  bytes: Buffer,
  size = bytes.byteLength
) => {
  storage.set(id, {
    _id: id,
    _creationTime: 1,
    bytes,
    contentType: "application/jsonl",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    size,
  });
};

const assertSafeStore = (store: DbDoc[]) => {
  const text = JSON.stringify(store);

  for (const secret of SECRET_STRINGS) {
    if (text.includes(secret)) {
      throw new Error(`persisted failure leaked ${secret}`);
    }
  }
};

const setWorkerUrl = async <T>(url: string, run: () => Promise<T>) => {
  const previous = process.env.CRUIZE_WORKER_URL;

  process.env.CRUIZE_WORKER_URL = url;

  try {
    return await run();
  } finally {
    if (previous === undefined) {
      delete process.env.CRUIZE_WORKER_URL;
    } else {
      process.env.CRUIZE_WORKER_URL = previous;
    }
  }
};

const uploadThroughApi = async (
  workerUrl: string,
  artifactUrl: string | null,
  storageId: Id<"_storage">,
  storage: Map<Id<"_storage">, StorageDoc>,
  name: string
) => {
  const { ctx, store } = getCtx(
    {
      projects: [project],
      connections: [connection],
    },
    storage
  );
  const actionCtx: TestActionCtx = {
    runMutation: (_ref, args) => getPersistHandler()._handler(ctx, args),
    runQuery: (_ref, args) => getPrepareUploadHandler()._handler(ctx, args),
    storage: {
      generateUploadUrl: async () => "http://127.0.0.1/upload",
      get: async (id) => {
        const doc = storage.get(id);

        return doc === undefined
          ? null
          : new Blob([Uint8Array.from(doc.bytes)]);
      },
      getUrl: async () => artifactUrl,
    },
  };

  const result = await setWorkerUrl(workerUrl, () =>
    getUploadHandler()._handler(actionCtx, {
      projectId: ids.project,
      connectionId: ids.connection,
      storageId,
      name,
    })
  );

  return { result, store };
};

const runSuccess = async (
  workerUrl: string,
  fixture: Buffer,
  label = "success",
  storageKey = "success"
): Promise<number> => {
  const server = await serveArtifact({ body: fixture, status: 200 });
  const storageId = `storage:upload-e2e-${storageKey}` as Id<"_storage">;
  const storage = new Map<Id<"_storage">, StorageDoc>();

  addStorage(storage, storageId, fixture);

  try {
    const { result, store } = await uploadThroughApi(
      workerUrl,
      server.url,
      storageId,
      storage,
      "k6-baseline.jsonl"
    );
    const artifacts = getRows(store, "artifacts");
    const runs = getRows(store, "runs");
    const metrics = getRows(store, "metrics");
    const series = getRows(store, "series");
    const extracts = getRows(store, "extracts");

    if (result.runId === null) {
      throw new Error("successful upload did not persist a run");
    }

    if (artifacts[0]?.status !== "ready") {
      throw new Error("successful upload did not persist a ready artifact");
    }

    if (
      runs.length !== 1 ||
      metrics.length === 0 ||
      series.length === 0 ||
      extracts.length === 0
    ) {
      throw new Error("successful upload did not persist complete evidence");
    }

    const requestCount = runs[0]?.summary.requestCount ?? 0;

    if (requestCount < 1000) {
      throw new Error(
        "captured k6 upload did not parse realistic request volume"
      );
    }

    console.log(
      `upload-e2e: ${label} artifacts=${artifacts.length} runs=${runs.length} metrics=${metrics.length} series=${series.length} extracts=${extracts.length} requestCount=${requestCount}`
    );

    return requestCount;
  } finally {
    await server.close();
  }
};

const runGzipRoundTrip = async (workerUrl: string, fixture: Buffer) => {
  const rawCount = await runSuccess(workerUrl, fixture, "raw", "raw");
  const gzCount = await runSuccess(
    workerUrl,
    gzipSync(fixture),
    "gzip",
    "gzip"
  );

  if (gzCount !== rawCount) {
    throw new Error(
      `gzip round-trip request count ${gzCount} != raw ${rawCount}`
    );
  }

  console.log(
    `upload-e2e: gzip round-trip matches raw requestCount=${gzCount}`
  );
};

const runFailure = async (
  workerUrl: string,
  label: string,
  response: ArtifactResponse
) => {
  const server = await serveArtifact(response);
  const body =
    typeof response.body === "string"
      ? Buffer.from(response.body)
      : response.body;
  const storageId = `storage:upload-e2e-${label}` as Id<"_storage">;
  const storage = new Map<Id<"_storage">, StorageDoc>();

  addStorage(storage, storageId, body);

  try {
    const { result, store } = await uploadThroughApi(
      workerUrl,
      server.url,
      storageId,
      storage,
      `${label}.jsonl`
    );
    const artifacts = getRows(store, "artifacts");

    if (result.runId !== null) {
      throw new Error(`${label} failure persisted a run`);
    }

    if (artifacts[0]?.status !== "failed") {
      throw new Error(`${label} failure did not persist failed artifact`);
    }

    if (artifacts[0].error === undefined) {
      throw new Error(`${label} failure did not persist safe error`);
    }

    assertSafeStore(store);
    console.log(`upload-e2e: failure ${label} code=${artifacts[0].error.code}`);
  } finally {
    await server.close();
  }
};

const runMissingWorkerFailure = async () => {
  const addr = await getFreeAddress();
  const fixture = Buffer.from("{}");
  const storageId = "storage:upload-e2e-missing-worker" as Id<"_storage">;
  const storage = new Map<Id<"_storage">, StorageDoc>();

  addStorage(storage, storageId, fixture);

  const { result, store } = await uploadThroughApi(
    `http://user:pass@${addr}?token=abc123`,
    "http://127.0.0.1/artifact?token=abc123",
    storageId,
    storage,
    "missing-worker.jsonl"
  );
  const artifacts = getRows(store, "artifacts");

  if (result.runId !== null || artifacts[0]?.status !== "failed") {
    throw new Error("missing worker did not persist a failed artifact only");
  }

  assertSafeStore(store);
  console.log(
    `upload-e2e: failure missing-worker code=${artifacts[0].error?.code}`
  );
};

const main = async () => {
  const fixture = await readFile(
    new URL(
      "../crates/ingest/fixtures/captured/k6-baseline.jsonl",
      import.meta.url
    )
  );
  const malformed = await readFile(
    new URL("../crates/ingest/fixtures/k6/malformed.jsonl", import.meta.url)
  );
  const worker = await startWorker();

  try {
    await runSuccess(worker.baseUrl, fixture);
    await runGzipRoundTrip(worker.baseUrl, fixture);
    await runFailure(worker.baseUrl, "404", {
      body: "missing",
      status: 404,
    });
    await runFailure(worker.baseUrl, "redirect", {
      body: "redirect",
      headers: {
        location: "http://127.0.0.1/redirected",
      },
      status: 302,
    });
    await runFailure(worker.baseUrl, "oversized", {
      body: "too large",
      headers: {
        "content-length": String(MAX_ARTIFACT_BYTES + 1),
      },
      status: 200,
    });
    await runFailure(worker.baseUrl, "invalid-utf8", {
      body: Buffer.from([0xff, 0xfe, 0xfd]),
      status: 200,
    });
    await runFailure(worker.baseUrl, "malformed-k6", {
      body: malformed,
      status: 200,
    });
    await runMissingWorkerFailure();
    console.log("upload-e2e: complete");
  } finally {
    await stopWorker(worker.child);
  }
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
