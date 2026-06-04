import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "@/_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  query,
} from "@/_generated/server";
import { requireProject } from "@/access/auth.access";
import { getConnection } from "@/model/connections.model";
import {
  getSecretView,
  getStoredSecret,
  type SecretCredential,
  type SecretView,
  type StoredSecret,
  setSecret,
} from "@/model/secrets.model";

const secretCredential = v.union(
  v.object({
    method: v.literal("bearer"),
    token: v.string(),
  }),
  v.object({
    method: v.literal("basic"),
    username: v.string(),
    password: v.string(),
  }),
  v.object({
    method: v.literal("header"),
    headerName: v.string(),
    headerValue: v.string(),
  })
);

const secretView = v.object({
  _id: v.id("secrets"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  connectionId: v.id("connections"),
  kind: v.union(v.literal("prometheus"), v.literal("otlp")),
  method: v.union(v.literal("bearer"), v.literal("basic"), v.literal("header")),
  fingerprint: v.string(),
  updatedAt: v.number(),
});

type SecretCryptoError = {
  code: string;
  message: string;
};

type SecretSealResult =
  | {
      ok: true;
      value: {
        stored: StoredSecret;
        fingerprint: string;
      };
    }
  | {
      ok: false;
      error: SecretCryptoError;
    };

type ConnectionForSecret = Doc<"connections">;

type SealSecretArgs = {
  credential: SecretCredential;
};

type GetConnectionForSecretArgs = {
  connectionId: Id<"connections">;
};

type SetSecretArgs = {
  connectionId: Id<"connections">;
  stored: StoredSecret;
  fingerprint: string;
};

const sealSecretAction = makeFunctionReference<
  "action",
  SealSecretArgs,
  SecretSealResult
>("secret/crypto.secret:seal");

const getConnectionForSecretQuery = makeFunctionReference<
  "query",
  GetConnectionForSecretArgs,
  ConnectionForSecret
>("secrets:getConnectionForSecret");

const setSecretMutation = makeFunctionReference<
  "mutation",
  SetSecretArgs,
  SecretView
>("secrets:save");

export const get = query({
  args: {
    connectionId: v.id("connections"),
  },
  returns: v.union(secretView, v.null()),
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection) {
      throw new Error("Connection not found");
    }

    await requireProject(ctx, connection.projectId);

    return await getSecretView(ctx, args.connectionId);
  },
});

export const set = action({
  args: {
    connectionId: v.id("connections"),
    credential: secretCredential,
  },
  returns: secretView,
  handler: async (ctx, args) => {
    await ctx.runQuery(getConnectionForSecretQuery, {
      connectionId: args.connectionId,
    });
    const sealed = await ctx.runAction(sealSecretAction, {
      credential: args.credential,
    });

    if (!sealed.ok) {
      throw new Error(sealed.error.message);
    }

    return await ctx.runMutation(setSecretMutation, {
      connectionId: args.connectionId,
      stored: sealed.value.stored,
      fingerprint: sealed.value.fingerprint,
    });
  },
});

export const getConnectionForSecret = internalQuery({
  args: {
    connectionId: v.id("connections"),
  },
  returns: v.object({
    _id: v.id("connections"),
    _creationTime: v.number(),
    projectId: v.id("projects"),
    kind: v.union(
      v.literal("upload"),
      v.literal("prometheus"),
      v.literal("otlp")
    ),
    name: v.string(),
    status: v.union(
      v.literal("active"),
      v.literal("disabled"),
      v.literal("error")
    ),
    config: v.union(
      v.object({
        kind: v.literal("upload"),
      }),
      v.object({
        kind: v.literal("prometheus"),
        endpoint: v.string(),
      }),
      v.object({
        kind: v.literal("otlp"),
        endpoint: v.string(),
      })
    ),
    checkedAt: v.optional(v.number()),
    error: v.optional(
      v.object({
        code: v.string(),
        message: v.string(),
      })
    ),
    updatedAt: v.number(),
  }),
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection) {
      throw new Error("Connection not found");
    }

    await requireProject(ctx, connection.projectId);

    if (connection.kind !== "prometheus" && connection.kind !== "otlp") {
      throw new Error("Connection does not accept callable credentials");
    }

    return connection;
  },
});

export const save = internalMutation({
  args: {
    connectionId: v.id("connections"),
    stored: secretCredential,
    fingerprint: v.string(),
  },
  returns: secretView,
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection) {
      throw new Error("Connection not found");
    }

    await requireProject(ctx, connection.projectId);

    if (connection.kind !== "prometheus" && connection.kind !== "otlp") {
      throw new Error("Connection does not accept callable credentials");
    }

    return await setSecret(ctx, connection, args.stored, args.fingerprint);
  },
});

export const read = internalQuery({
  args: {
    projectId: v.id("projects"),
    connectionId: v.id("connections"),
  },
  returns: v.union(secretCredential, v.null()),
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection || connection.projectId !== args.projectId) {
      throw new Error("Connection not found");
    }

    return await getStoredSecret(ctx, args.connectionId);
  },
});
