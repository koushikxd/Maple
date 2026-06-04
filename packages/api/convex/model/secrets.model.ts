import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";

export type SecretCredential =
  | {
      method: "bearer";
      token: string;
    }
  | {
      method: "basic";
      username: string;
      password: string;
    }
  | {
      method: "header";
      headerName: string;
      headerValue: string;
    };

export type StoredSecret =
  | {
      method: "bearer";
      token: string;
    }
  | {
      method: "basic";
      username: string;
      password: string;
    }
  | {
      method: "header";
      headerName: string;
      headerValue: string;
    };

export type SecretView = {
  _id: Id<"secrets">;
  _creationTime: number;
  projectId: Id<"projects">;
  connectionId: Id<"connections">;
  kind: Doc<"secrets">["kind"];
  method: SecretCredential["method"];
  fingerprint: string;
  updatedAt: number;
};

const toView = (secret: Doc<"secrets">): SecretView => ({
  _id: secret._id,
  _creationTime: secret._creationTime,
  projectId: secret.projectId,
  connectionId: secret.connectionId,
  kind: secret.kind,
  method: secret.method,
  fingerprint: secret.fingerprint ?? "sha256:unknown",
  updatedAt: secret.updatedAt,
});

const getSecretByConnection = async (
  ctx: QueryCtx,
  connectionId: Id<"connections">
) =>
  await ctx.db
    .query("secrets")
    .withIndex("by_connectionId", (q) => q.eq("connectionId", connectionId))
    .unique();

export const getSecretView = async (
  ctx: QueryCtx,
  connectionId: Id<"connections">
) => {
  const secret = await getSecretByConnection(ctx, connectionId);

  return secret ? toView(secret) : null;
};

export const setSecret = async (
  ctx: MutationCtx,
  connection: Doc<"connections">,
  stored: StoredSecret,
  fingerprint: string
) => {
  const now = Date.now();
  const existing = await getSecretByConnection(ctx, connection._id);
  const kind = connection.kind === "otlp" ? "otlp" : "prometheus";
  const value = {
    projectId: connection.projectId,
    connectionId: connection._id,
    kind,
    fingerprint,
    updatedAt: now,
    ...stored,
  } satisfies Omit<Doc<"secrets">, "_creationTime" | "_id">;

  if (existing) {
    await ctx.db.replace(existing._id, value);

    return toView({
      ...existing,
      ...value,
    } as Doc<"secrets">);
  }

  const secretId = await ctx.db.insert("secrets", value);
  const secret = await ctx.db.get(secretId);

  if (!secret) {
    throw new Error("Secret not found");
  }

  return toView(secret);
};

export const getStoredSecret = async (
  ctx: QueryCtx,
  connectionId: Id<"connections">
): Promise<StoredSecret | null> => {
  const secret = await getSecretByConnection(ctx, connectionId);

  if (!secret) {
    return null;
  }

  if (secret.method === "bearer") {
    return {
      method: "bearer",
      token: secret.token,
    };
  }

  if (secret.method === "basic") {
    return {
      method: "basic",
      username: secret.username,
      password: secret.password,
    };
  }

  return {
    method: "header",
    headerName: secret.headerName,
    headerValue: secret.headerValue,
  };
};
