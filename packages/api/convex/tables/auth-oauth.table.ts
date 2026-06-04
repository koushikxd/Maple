import { defineTable } from "convex/server";
import {
  nullableBoolean,
  nullableNumber,
  nullableString,
} from "@/tables/auth-validators.table";

export const oauthApplication = defineTable({
  name: nullableString,
  icon: nullableString,
  metadata: nullableString,
  clientId: nullableString,
  clientSecret: nullableString,
  redirectUrls: nullableString,
  type: nullableString,
  disabled: nullableBoolean,
  userId: nullableString,
  createdAt: nullableNumber,
  updatedAt: nullableNumber,
})
  .index("clientId", ["clientId"])
  .index("userId", ["userId"]);

export const oauthAccessToken = defineTable({
  accessToken: nullableString,
  refreshToken: nullableString,
  accessTokenExpiresAt: nullableNumber,
  refreshTokenExpiresAt: nullableNumber,
  clientId: nullableString,
  userId: nullableString,
  scopes: nullableString,
  createdAt: nullableNumber,
  updatedAt: nullableNumber,
})
  .index("accessToken", ["accessToken"])
  .index("refreshToken", ["refreshToken"])
  .index("clientId", ["clientId"])
  .index("userId", ["userId"]);

export const oauthConsent = defineTable({
  clientId: nullableString,
  userId: nullableString,
  scopes: nullableString,
  createdAt: nullableNumber,
  updatedAt: nullableNumber,
  consentGiven: nullableBoolean,
})
  .index("clientId_userId", ["clientId", "userId"])
  .index("userId", ["userId"]);
