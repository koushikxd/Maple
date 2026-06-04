import { defineTable } from "convex/server";
import { v } from "convex/values";

export const projects = defineTable({
  userId: v.string(),
  name: v.string(),
  slug: v.string(),
  archivedAt: v.optional(v.number()),
  updatedAt: v.number(),
})
  .index("by_userId", ["userId"])
  .index("by_userId_slug", ["userId", "slug"]);
