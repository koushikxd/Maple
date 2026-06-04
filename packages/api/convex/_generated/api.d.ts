/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as artifacts from "../artifacts.js";
import type * as assistant from "../assistant.js";
import type * as auth from "../auth.js";
import type * as connections from "../connections.js";
import type * as findings from "../findings.js";
import type * as http from "../http.js";
import type * as ingest from "../ingest.js";
import type * as jobs from "../jobs.js";
import type * as projects from "../projects.js";
import type * as reports from "../reports.js";
import type * as runs from "../runs.js";
import type * as search from "../search.js";
import type * as secrets from "../secrets.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  artifacts: typeof artifacts;
  assistant: typeof assistant;
  auth: typeof auth;
  connections: typeof connections;
  findings: typeof findings;
  http: typeof http;
  ingest: typeof ingest;
  jobs: typeof jobs;
  projects: typeof projects;
  reports: typeof reports;
  runs: typeof runs;
  search: typeof search;
  secrets: typeof secrets;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("../auth/_generated/component.js").ComponentApi<"auth">;
};
