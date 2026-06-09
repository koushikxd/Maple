/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as alert_send from "../alert/send.js";
import type * as alerts from "../alerts.js";
import type * as artifacts from "../artifacts.js";
import type * as assistant from "../assistant.js";
import type * as auth from "../auth.js";
import type * as connections from "../connections.js";
import type * as dashboard from "../dashboard.js";
import type * as findings from "../findings.js";
import type * as http from "../http.js";
import type * as ingest from "../ingest.js";
import type * as jobs from "../jobs.js";
import type * as projects from "../projects.js";
import type * as report_finding from "../report/finding.js";
import type * as report_finding_narrate from "../report/finding-narrate.js";
import type * as report_narrate from "../report/narrate.js";
import type * as report_pack from "../report/pack.js";
import type * as report_quote from "../report/quote.js";
import type * as report_redact from "../report/redact.js";
import type * as report_workflow from "../report/workflow.js";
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
  "alert/send": typeof alert_send;
  alerts: typeof alerts;
  artifacts: typeof artifacts;
  assistant: typeof assistant;
  auth: typeof auth;
  connections: typeof connections;
  dashboard: typeof dashboard;
  findings: typeof findings;
  http: typeof http;
  ingest: typeof ingest;
  jobs: typeof jobs;
  projects: typeof projects;
  "report/finding": typeof report_finding;
  "report/finding-narrate": typeof report_finding_narrate;
  "report/narrate": typeof report_narrate;
  "report/pack": typeof report_pack;
  "report/quote": typeof report_quote;
  "report/redact": typeof report_redact;
  "report/workflow": typeof report_workflow;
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
  workflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"workflow">;
};
