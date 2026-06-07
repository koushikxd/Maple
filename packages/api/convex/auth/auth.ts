import {
  type CreateAuth,
  createClient,
  type GenericCtx,
} from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { type BetterAuthOptions, betterAuth } from "better-auth/minimal";
import { bearer } from "better-auth/plugins/bearer";
import { oneTimeToken } from "better-auth/plugins/one-time-token";
import { components } from "@/_generated/api";
import type { DataModel } from "@/_generated/dataModel";
import authConfig from "@/auth.config";
import schema from "./schema";

export const authComponent = createClient<DataModel, typeof schema>(
  components.auth,
  {
    local: { schema },
    verbose: false,
  }
);

export const createAuthOptions = (
  ctx: GenericCtx<DataModel>
): BetterAuthOptions =>
  ({
    appName: "Maple",
    baseURL: process.env.SITE_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
    },
    // Disabled: the Convex runtime has no trusted client IP header, so Better
    // Auth can't rate-limit and logs a warning on every request. Local-only
    // deployment, so brute-force protection here is unnecessary.
    rateLimit: {
      enabled: false,
    },
    plugins: [bearer(), oneTimeToken(), convex({ authConfig })],
  }) satisfies BetterAuthOptions;

export const options: BetterAuthOptions = createAuthOptions(
  {} as GenericCtx<DataModel>
);

export const createAuth: CreateAuth<DataModel> = (ctx) =>
  betterAuth(createAuthOptions(ctx));
