import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  connectionConfig,
  connectionKind,
  connectionStatus,
  error,
  secretKind,
} from "./validators.table";

export const connections = defineTable({
  projectId: v.id("projects"),
  kind: connectionKind,
  name: v.string(),
  status: connectionStatus,
  config: connectionConfig,
  checkedAt: v.optional(v.number()),
  error: v.optional(error),
  updatedAt: v.number(),
}).index("by_projectId", ["projectId"]);

export const secrets = defineTable(
  v.union(
    v.object({
      projectId: v.id("projects"),
      connectionId: v.id("connections"),
      kind: secretKind,
      method: v.literal("bearer"),
      token: v.string(),
      fingerprint: v.optional(v.string()),
      updatedAt: v.number(),
    }),
    v.object({
      projectId: v.id("projects"),
      connectionId: v.id("connections"),
      kind: secretKind,
      method: v.literal("basic"),
      username: v.string(),
      password: v.string(),
      fingerprint: v.optional(v.string()),
      updatedAt: v.number(),
    }),
    v.object({
      projectId: v.id("projects"),
      connectionId: v.id("connections"),
      kind: secretKind,
      method: v.literal("header"),
      headerName: v.string(),
      headerValue: v.string(),
      fingerprint: v.optional(v.string()),
      updatedAt: v.number(),
    })
  )
)
  .index("by_connectionId", ["connectionId"])
  .index("by_projectId", ["projectId"]);
