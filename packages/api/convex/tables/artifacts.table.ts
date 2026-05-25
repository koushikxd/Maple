import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  artifactKind,
  artifactStatus,
  error,
  extractKind,
  runSource,
} from "./validators.table";

export const artifacts = defineTable({
  projectId: v.id("projects"),
  connectionId: v.optional(v.id("connections")),
  storageId: v.id("_storage"),
  source: runSource,
  kind: artifactKind,
  name: v.string(),
  contentType: v.string(),
  checksum: v.string(),
  size: v.number(),
  status: artifactStatus,
  error: v.optional(error),
  deletedAt: v.optional(v.number()),
})
  .index("by_projectId", ["projectId"])
  .index("by_storageId", ["storageId"]);

export const extracts = defineTable({
  projectId: v.id("projects"),
  artifactId: v.id("artifacts"),
  kind: extractKind,
  text: v.string(),
  lineStart: v.optional(v.number()),
  lineEnd: v.optional(v.number()),
  path: v.optional(v.string()),
  index: v.number(),
})
  .index("by_artifactId_index", ["artifactId", "index"])
  .index("by_projectId", ["projectId"])
  .searchIndex("search_text", {
    searchField: "text",
    filterFields: ["projectId", "artifactId", "kind"],
  });
