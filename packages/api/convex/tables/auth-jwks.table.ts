import { defineTable } from "convex/server";
import { v } from "convex/values";
import { nullableNumber } from "@/tables/auth-validators.table";

export const jwks = defineTable({
  publicKey: v.string(),
  privateKey: v.string(),
  createdAt: v.number(),
  expiresAt: nullableNumber,
});
