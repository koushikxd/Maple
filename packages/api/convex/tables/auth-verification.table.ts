import { defineTable } from "convex/server";
import { v } from "convex/values";

export const verification = defineTable({
  identifier: v.string(),
  value: v.string(),
  expiresAt: v.number(),
  createdAt: v.number(),
  updatedAt: v.number(),
})
  .index("expiresAt", ["expiresAt"])
  .index("identifier", ["identifier"]);
