import { defineTable } from "convex/server";
import { v } from "convex/values";

export const rateLimit = defineTable({
  key: v.string(),
  count: v.number(),
  lastRequest: v.number(),
}).index("key", ["key"]);
