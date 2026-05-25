import { defineTable } from "convex/server";
import { v } from "convex/values";

export const users = defineTable({
  authId: v.string(),
  email: v.string(),
  name: v.optional(v.string()),
  image: v.optional(v.string()),
  updatedAt: v.number(),
})
  .index("by_authId", ["authId"])
  .index("by_email", ["email"]);

export const projects = defineTable({
  userId: v.id("users"),
  name: v.string(),
  slug: v.string(),
  archivedAt: v.optional(v.number()),
  updatedAt: v.number(),
})
  .index("by_userId", ["userId"])
  .index("by_userId_slug", ["userId", "slug"]);
