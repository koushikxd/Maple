import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type CreateArtifact = {
  projectId: Id<"projects">;
  connectionId?: Id<"connections">;
  storageId: Id<"_storage">;
  source: Doc<"artifacts">["source"];
  kind: Doc<"artifacts">["kind"];
  name: string;
  contentType: string;
  checksum: string;
  size: number;
  status?: Doc<"artifacts">["status"];
  error?: Doc<"artifacts">["error"];
};

type CreateExtract = {
  projectId: Id<"projects">;
  artifactId: Id<"artifacts">;
  kind: Doc<"extracts">["kind"];
  text: string;
  lineStart?: number;
  lineEnd?: number;
  path?: string;
  index: number;
};

export const listArtifacts = async (ctx: QueryCtx, projectId: Id<"projects">) =>
  await ctx.db
    .query("artifacts")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(20);

export const getArtifact = async (ctx: QueryCtx, artifactId: Id<"artifacts">) =>
  await ctx.db.get(artifactId);

export const createArtifact = async (
  ctx: MutationCtx,
  artifact: CreateArtifact
) =>
  await ctx.db.insert("artifacts", {
    projectId: artifact.projectId,
    ...(artifact.connectionId === undefined
      ? {}
      : { connectionId: artifact.connectionId }),
    storageId: artifact.storageId,
    source: artifact.source,
    kind: artifact.kind,
    name: artifact.name,
    contentType: artifact.contentType,
    checksum: artifact.checksum,
    size: artifact.size,
    status: artifact.status ?? "ready",
    ...(artifact.error === undefined ? {} : { error: artifact.error }),
  });

export const createExtract = async (ctx: MutationCtx, extract: CreateExtract) =>
  await ctx.db.insert("extracts", {
    projectId: extract.projectId,
    artifactId: extract.artifactId,
    kind: extract.kind,
    text: extract.text,
    ...(extract.lineStart === undefined
      ? {}
      : { lineStart: extract.lineStart }),
    ...(extract.lineEnd === undefined ? {} : { lineEnd: extract.lineEnd }),
    ...(extract.path === undefined ? {} : { path: extract.path }),
    index: extract.index,
  });
