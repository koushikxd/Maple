import { defineSchema } from "convex/server";
import { account } from "@/tables/auth-account.table";
import { twoFactor } from "@/tables/auth-factor.table";
import { jwks } from "@/tables/auth-jwks.table";
import { rateLimit } from "@/tables/auth-limit.table";
import {
  oauthAccessToken,
  oauthApplication,
  oauthConsent,
} from "@/tables/auth-oauth.table";
import { session } from "@/tables/auth-session.table";
import { user } from "@/tables/auth-user.table";
import { verification } from "@/tables/auth-verification.table";

export const tables = {
  user,
  session,
  account,
  verification,
  twoFactor,
  oauthApplication,
  oauthAccessToken,
  oauthConsent,
  jwks,
  rateLimit,
} as const;

const schema = defineSchema(tables);

export default schema;
