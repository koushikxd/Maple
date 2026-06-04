import { defineTable } from "convex/server";
import { v } from "convex/values";
import { nullableString } from "@/tables/auth-validators.table";

export const session = defineTable({
  expiresAt: v.number(),
  token: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  ipAddress: nullableString,
  userAgent: nullableString,
  userId: v.string(),
})
  .index("expiresAt", ["expiresAt"])
  .index("expiresAt_userId", ["expiresAt", "userId"])
  .index("token", ["token"])
  .index("userId", ["userId"]);
