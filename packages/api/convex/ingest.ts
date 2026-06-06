import { makeFunctionReference } from "convex/server";
import { type Infer, v } from "convex/values";
import type { Id } from "@/_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  type QueryCtx,
} from "@/_generated/server";
import { requireProject, requireUser } from "@/access/auth.access";
import { persistIngest } from "@/report/ingest.report";
import {
  artifactKind,
  error,
  errorStats,
  extractKind,
  infraStats,
  labels,
  latencyStats,
  point,
  runSource,
  runSummary,
  throughputStats,
} from "@/tables/validators.table";
import {
  ingest as ingestWorker,
  type WorkerConfig,
  type WorkerError,
} from "@/worker/client.worker";

const DEFAULT_CONTENT_TYPE = "application/octet-stream";
// Cap on the stored (gzip-compressed) blob size — the transfer ceiling, kept
// equal to the client cap (upload/schema.ts MAX_BYTES). A 1-2 GB raw artifact
// fits because it is gzipped before upload; the worker enforces the real raw
// ceiling via its decompressed-size guard (crates/worker MAX_DECOMPRESSED_BYTES).
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
const WORKER_URL_ENV = "CRUIZE_WORKER_URL";

const runInput = v.object({
  source: runSource,
  name: v.string(),
  startedAt: v.number(),
  endedAt: v.number(),
  summary: runSummary,
});

const metricInput = v.union(
  v.object({
    name: v.string(),
    kind: v.literal("latency"),
    unit: v.literal("ms"),
    labels,
    stats: latencyStats,
  }),
  v.object({
    name: v.string(),
    kind: v.literal("throughput"),
    unit: v.literal("req/s"),
    labels,
    stats: throughputStats,
  }),
  v.object({
    name: v.string(),
    kind: v.literal("errorRate"),
    unit: v.literal("ratio"),
    labels,
    stats: errorStats,
  }),
  v.object({
    name: v.string(),
    kind: v.literal("infra"),
    unit: v.union(v.literal("percent"), v.literal("bytes"), v.literal("count")),
    labels,
    stats: infraStats,
  })
);

const seriesInput = v.object({
  metricIndex: v.number(),
  index: v.number(),
  points: v.array(point),
});

const extractInput = v.object({
  kind: extractKind,
  text: v.string(),
  lineStart: v.optional(v.number()),
  lineEnd: v.optional(v.number()),
  path: v.optional(v.string()),
  index: v.number(),
});

const ingestOutput = v.object({
  run: runInput,
  metrics: v.array(metricInput),
  series: v.array(seriesInput),
  extracts: v.array(extractInput),
});

const artifactInput = v.object({
  connectionId: v.optional(v.id("connections")),
  storageId: v.id("_storage"),
  source: runSource,
  kind: artifactKind,
  name: v.string(),
  contentType: v.string(),
  checksum: v.string(),
  size: v.number(),
});

const ingestResult = v.union(
  v.object({
    ok: v.literal(true),
    output: ingestOutput,
  }),
  v.object({
    ok: v.literal(false),
    error,
    run: v.optional(runInput),
  })
);

const persistResult = v.object({
  artifactId: v.id("artifacts"),
  runId: v.union(v.id("runs"), v.null()),
  counts: v.object({
    artifacts: v.number(),
    runs: v.number(),
    metrics: v.number(),
    series: v.number(),
    extracts: v.number(),
  }),
});

const prepareUploadResult = v.object({
  authId: v.string(),
  metadata: v.object({
    sha256: v.string(),
    size: v.number(),
    contentType: v.optional(v.string()),
  }),
});

export type IngestRun = Infer<typeof runInput>;
export type IngestMetric = Infer<typeof metricInput>;
export type IngestSeries = Infer<typeof seriesInput>;
export type IngestExtract = Infer<typeof extractInput>;
export type IngestOutput = Infer<typeof ingestOutput>;
export type UploadIngestArgs = {
  projectId: Id<"projects">;
  connectionId?: Id<"connections">;
  storageId: Id<"_storage">;
  name: string;
};
export type PersistIngestArgs = {
  authId: string;
  projectId: Id<"projects">;
  artifact: Infer<typeof artifactInput>;
  result: Infer<typeof ingestResult>;
};
export type PersistIngestResult = Infer<typeof persistResult>;

type PrepareUploadArgs = Pick<
  UploadIngestArgs,
  "connectionId" | "projectId" | "storageId"
>;

type StorageMetadata = {
  sha256: string;
  size: number;
  contentType?: string;
};

type StorageMetadataCtx = Pick<QueryCtx, "db">;

const persistMutation = makeFunctionReference<
  "mutation",
  PersistIngestArgs,
  PersistIngestResult
>("ingest:persist");

const prepareUploadQuery = makeFunctionReference<
  "query",
  PrepareUploadArgs,
  Infer<typeof prepareUploadResult>
>("ingest:prepareUpload");

const getWorkerConfig = (): WorkerConfig => ({
  url: process.env[WORKER_URL_ENV],
});

const getStorageMetadata = async (
  ctx: StorageMetadataCtx,
  storageId: Id<"_storage">
): Promise<StorageMetadata> => {
  const metadata = await ctx.db.system.get("_storage", storageId);

  if (metadata === null) {
    throw new Error("Storage file not found");
  }

  return metadata;
};

const validateUploadSize = (size: number) => {
  if (size > MAX_UPLOAD_BYTES) {
    throw new Error("Upload exceeds maximum allowed size");
  }
};

const getContentType = (metadata: StorageMetadata) =>
  metadata.contentType ?? DEFAULT_CONTENT_TYPE;

const getChecksum = (metadata: StorageMetadata) => `sha256:${metadata.sha256}`;

const toArtifactInput = (
  args: UploadIngestArgs,
  metadata: StorageMetadata
): Infer<typeof artifactInput> => ({
  ...(args.connectionId === undefined
    ? {}
    : { connectionId: args.connectionId }),
  storageId: args.storageId,
  source: "k6",
  kind: "upload",
  name: args.name,
  contentType: getContentType(metadata),
  checksum: getChecksum(metadata),
  size: metadata.size,
});

const toIngestError = (error: WorkerError): Infer<typeof ingestResult> => ({
  ok: false,
  error: {
    code: error.code,
    message: error.message,
  },
});

const toIngestResult = (
  result: Awaited<ReturnType<typeof ingestWorker>>
): Infer<typeof ingestResult> => {
  if (result.isOk()) {
    return { ok: true, output: result.value };
  }

  // Persist a `failed` artifact for every worker-error kind (including
  // config/contentType/json/schema, which previously threw and left no record).
  // persistFailed sanitizes the message via toSafeError.
  return toIngestError(result.error);
};

export const prepareUpload = internalQuery({
  args: {
    projectId: v.id("projects"),
    connectionId: v.optional(v.id("connections")),
    storageId: v.id("_storage"),
  },
  returns: prepareUploadResult,
  handler: async (ctx, args) => {
    const { authId } = await requireProject(ctx, args.projectId);

    if (args.connectionId !== undefined) {
      const connection = await ctx.db.get(args.connectionId);

      if (!connection || connection.projectId !== args.projectId) {
        throw new Error("Connection not found");
      }
    }

    const metadata = await getStorageMetadata(ctx, args.storageId);

    validateUploadSize(metadata.size);

    return {
      authId,
      metadata: {
        sha256: metadata.sha256,
        size: metadata.size,
        ...(metadata.contentType === undefined
          ? {}
          : { contentType: metadata.contentType }),
      },
    };
  },
});

export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireUser(ctx);

    return await ctx.storage.generateUploadUrl();
  },
});

export const persist = internalMutation({
  args: {
    authId: v.string(),
    projectId: v.id("projects"),
    artifact: artifactInput,
    result: ingestResult,
  },
  returns: persistResult,
  handler: async (ctx, args) => await persistIngest(ctx, args),
});

export const upload = action({
  args: {
    projectId: v.id("projects"),
    connectionId: v.optional(v.id("connections")),
    storageId: v.id("_storage"),
    name: v.string(),
  },
  returns: persistResult,
  handler: async (ctx, args) => {
    const access = await ctx.runQuery(prepareUploadQuery, {
      projectId: args.projectId,
      ...(args.connectionId === undefined
        ? {}
        : { connectionId: args.connectionId }),
      storageId: args.storageId,
    });
    validateUploadSize(access.metadata.size);
    // Hand the worker a signed download URL instead of buffering the whole blob
    // into this action's heap (a Convex action caps at 64MB; a single inline
    // copy plus the worker request body OOMs on large uploads). The worker
    // streams the artifact itself via its `url` payload.
    const url = await ctx.storage.getUrl(args.storageId);
    if (!url) {
      throw new Error("Storage file not found");
    }

    const result = await ingestWorker(getWorkerConfig(), {
      source: "k6",
      name: args.name,
      payload: {
        url,
        kind: "url",
      },
    });
    return await ctx.runMutation(persistMutation, {
      authId: access.authId,
      projectId: args.projectId,
      artifact: toArtifactInput(args, access.metadata),
      result: toIngestResult(result),
    });
  },
});
