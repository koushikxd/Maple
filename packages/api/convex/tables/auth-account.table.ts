import { defineTable } from "convex/server";
import { v } from "convex/values";
import { nullableNumber, nullableString } from "@/tables/auth-validators.table";

export const account = defineTable({
  accountId: v.string(),
  providerId: v.string(),
  userId: v.string(),
  accessToken: nullableString,
  refreshToken: nullableString,
  idToken: nullableString,
  accessTokenExpiresAt: nullableNumber,
  refreshTokenExpiresAt: nullableNumber,
  scope: nullableString,
  password: nullableString,
  createdAt: v.number(),
  updatedAt: v.number(),
})
  .index("accountId", ["accountId"])
  .index("accountId_providerId", ["accountId", "providerId"])
  .index("providerId_userId", ["providerId", "userId"])
  .index("userId", ["userId"]);
