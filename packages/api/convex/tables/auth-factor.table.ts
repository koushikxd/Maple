import { defineTable } from "convex/server";
import { v } from "convex/values";
import { nullableBoolean } from "@/tables/auth-validators.table";

export const twoFactor = defineTable({
  secret: v.string(),
  backupCodes: v.string(),
  userId: v.string(),
  verified: nullableBoolean,
}).index("userId", ["userId"]);
