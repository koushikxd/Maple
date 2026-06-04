import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";
import type { Preloaded } from "convex/react";
import type {
  FunctionReference,
  FunctionReturnType,
  OptionalRestArgs,
} from "convex/server";
import { env } from "@/lib/env";

type ServerAuth = ReturnType<typeof convexBetterAuthNextJs>;
type Handler = ServerAuth["handler"];
type Token = ServerAuth["getToken"];
type AuthStatus = ServerAuth["isAuthenticated"];
type AuthQuery = <Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgs<Query>
) => Promise<FunctionReturnType<Query>>;
type PreloadAuthQuery = <Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgs<Query>
) => Promise<Preloaded<Query>>;
type AuthMutation = <Mutation extends FunctionReference<"mutation">>(
  mutation: Mutation,
  ...args: OptionalRestArgs<Mutation>
) => Promise<FunctionReturnType<Mutation>>;
type AuthAction = <Action extends FunctionReference<"action">>(
  action: Action,
  ...args: OptionalRestArgs<Action>
) => Promise<FunctionReturnType<Action>>;

const auth = convexBetterAuthNextJs({
  convexUrl: env.NEXT_PUBLIC_CONVEX_URL,
  convexSiteUrl: env.NEXT_PUBLIC_CONVEX_SITE_URL,
});

export const preloadAuthQuery: PreloadAuthQuery = auth.preloadAuthQuery;
export const isAuthenticated: AuthStatus = auth.isAuthenticated;
export const getToken: Token = auth.getToken;
export const fetchAuthQuery: AuthQuery = auth.fetchAuthQuery;
export const fetchAuthMutation: AuthMutation = auth.fetchAuthMutation;
export const fetchAuthAction: AuthAction = auth.fetchAuthAction;

export const { GET, POST }: Handler = auth.handler;
