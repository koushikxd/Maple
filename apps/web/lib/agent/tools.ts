import { createTool } from "@mastra/core/tools";
import { makeFunctionReference } from "convex/server";
import { z } from "zod";
import { chatVisualSchema } from "@/lib/assistant/visual";
import { fetchAuthAction, fetchAuthQuery } from "@/lib/auth-server";

const metricKind = z.enum(["latency", "throughput", "errorRate", "infra"]);
const findingStatus = z.enum(["open", "acknowledged", "resolved"]);

const queries = {
  listRuns: makeFunctionReference<"query">("search:listRuns"),
  getRun: makeFunctionReference<"query">("search:getRun"),
  searchMetrics: makeFunctionReference<"query">("search:searchMetrics"),
  readSeries: makeFunctionReference<"query">("search:readSeries"),
  listFindings: makeFunctionReference<"query">("search:listFindings"),
  searchExtracts: makeFunctionReference<"query">("search:searchExtracts"),
  readArtifact: makeFunctionReference<"query">("search:readArtifact"),
  listReports: makeFunctionReference<"query">("search:listReports"),
  getReport: makeFunctionReference<"query">("search:getReport"),
  readSteps: makeFunctionReference<"query">("search:readSteps"),
};

const actions = {
  queryPrometheus: makeFunctionReference<"action">("search:queryPrometheus"),
};

/**
 * Read tools for the Q&A agent, ordered as a cohesive read-chain:
 *   run-list → run-get / metric-search → series-read
 *   report-list → report-get → report-steps
 *   extract-search → artifact-read
 *   visualization-show (UI-only, opt-in)
 *   prometheus-query (live, opt-in)
 *
 * Every result is project-scoped: `projectId` is captured here via closure, so
 * the model can never reach another project's data even if it passes one in the
 * tool input. Tool ids use resource-noun prefixes, and object keys stay camelCase so
 * callers and tests reference them stably.
 *
 * Definitions are static (no per-request interpolation) so the agent's
 * instructions + tool schemas form a byte-identical prefix that OpenAI's
 * automatic prompt cache can reuse across turns.
 */
export const createQaTools = (projectId: string) => ({
  listRuns: createTool({
    id: "run-list",
    description: `List load-test runs for this project, newest first.
Call this first whenever a question references "the latest run", "recent runs", a run by name, or compares runs. Runs are the root of almost every read-chain.
Returns: array of { run: { _id, name, status, source, startedAt, endedAt, summary }, evidence }. Use run._id as the runId for run-get and metric-search.
Do not call this when you already hold a run._id from an earlier result. Go straight to run-get or metric-search.`,
    inputSchema: z.object({
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max runs to return (1–20). Defaults to 10."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ limit }) =>
      await fetchAuthQuery(queries.listRuns, { projectId, limit }),
  }),

  getRun: createTool({
    id: "run-get",
    description: `Fetch one run's detail plus its metrics, by run id.
Call this when you have a run._id and need its status, start/end time, run summary, or the metrics captured in that run.
Returns: { run: { _id, name, status, source, startedAt, endedAt, summary }, metrics: [{ _id, name, kind, unit, stats }], evidence }.
Prefer metric-search instead when you want metrics across several runs or filtered by kind/text. Requires a run._id from run-list. Never invent one.`,
    inputSchema: z.object({
      runId: z.string().describe("A run._id returned by run-list."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ runId }) =>
      await fetchAuthQuery(queries.getRun, { projectId, runId }),
  }),

  searchMetrics: createTool({
    id: "metric-search",
    description: `Search metric summaries in this project.
Call this for latency percentiles, throughput, error rates, or infra metrics, either within one run (pass runId) or across the most recent runs (omit runId).
Returns: array of { metric: { _id, runId, name, kind, unit, stats }, evidence }, where stats depend on kind:
  latency (unit ms) has { p50, p95, p99, mean }, throughput (req/s) has { rate }, errorRate (ratio 0 to 1) has { rate }, infra (percent/bytes/count) has { mean, max? }.
Use metric._id with series-read to see how that metric moved over time.
Use metric-search for summary values. For raw log lines use extract-search instead.`,
    inputSchema: z.object({
      runId: z
        .string()
        .optional()
        .describe(
          "Restrict to one run (a run._id from run-list). Omit to search the latest runs."
        ),
      kind: metricKind
        .optional()
        .describe(
          'Filter by category: "latency", "throughput", "errorRate", or "infra". Omit to include all.'
        ),
      text: z
        .string()
        .optional()
        .describe(
          'Case-insensitive substring match on metric name/labels, e.g. "http_req_duration" or "/owners".'
        ),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max metrics to return (1–20)."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ runId, kind, text, limit }) =>
      await fetchAuthQuery(queries.searchMetrics, {
        projectId,
        runId,
        kind,
        text,
        limit,
      }),
  }),

  readSeries: createTool({
    id: "series-read",
    description: `Read the time-series points behind a single metric.
Call this after metric-search when the question is about a trend, spike, or how a metric changed over time. Do not call it for a single summary value, which is already in the metric's stats.
Returns: { metric: { _id, name, kind, unit, stats }, chunks: [{ index, points: [{ t, v }] }], evidence }, where t is an epoch-ms timestamp and v the value. Points are chronological across chunks.
Requires a metric._id from metric-search (or run-get's metrics). Page large series with startIndex + limit.`,
    inputSchema: z.object({
      metricId: z
        .string()
        .describe("A metric._id from metric-search or run-get."),
      startIndex: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Zero-based chunk index to start from (for pagination)."),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max series chunks to return (1–20)."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ metricId, startIndex, limit }) =>
      await fetchAuthQuery(queries.readSeries, {
        projectId,
        metricId,
        startIndex,
        limit,
      }),
  }),

  listFindings: createTool({
    id: "finding-list",
    description: `List analysis findings (regressions, anomalies, correlations) for this project, newest first.
Call this when the question is about regressions, anomalies, issues, or "what's wrong". Findings are the deterministic engine's verdict rows.
Returns: array of { finding: { _id, reportId, runId, metricId?, type, severity, status, title, summary }, evidence }.
  type is one of "regression", "anomaly", "correlation", "warning", "baseline", "ingest". severity is one of "critical", "high", "medium", "low".
Follow finding.reportId into report-get for the full narrative, or finding.metricId into series-read for the underlying trend.`,
    inputSchema: z.object({
      status: findingStatus
        .optional()
        .describe(
          'Filter by lifecycle status: "open", "acknowledged", or "resolved". Omit for all.'
        ),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max findings to return (1–50)."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ status, limit }) =>
      await fetchAuthQuery(queries.listFindings, { projectId, status, limit }),
  }),

  searchExtracts: createTool({
    id: "extract-search",
    description: `Full-text search the raw artifact text such as k6/test output, log lines, and metric labels.
Call this when the question quotes a specific error message, endpoint path, status code, or any raw detail that would not appear in a metric summary.
Returns: array of { extract: { _id, artifactId, kind, text, lineStart?, lineEnd?, path?, index }, evidence }, where evidence.highlight marks the matched span. Use the verbatim extract.text when citing raw output.
Follow extract.artifactId into artifact-read for surrounding context. This is exact full-text search, not semantic, so use concrete terms.`,
    inputSchema: z.object({
      text: z
        .string()
        .min(1)
        .describe(
          'Search terms: an error string, endpoint path, status code, or metric name. Concrete terms match best, e.g. "ECONNRESET" or "/owners".'
        ),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max extracts to return (1–10)."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ text, limit }) =>
      await fetchAuthQuery(queries.searchExtracts, { projectId, text, limit }),
  }),

  readArtifact: createTool({
    id: "artifact-read",
    description: `Read an artifact's metadata and paginated extract content, by artifact id.
Call this after extract-search to read the lines surrounding a match, or when the question names a specific uploaded file.
Returns: { artifact: { _id, name, contentType, size, status }, extracts: [{ extract: { text, index, ... }, evidence }], evidence }.
Requires an artifact._id from an extract-search result. Page large artifacts with startIndex + limit.`,
    inputSchema: z.object({
      artifactId: z
        .string()
        .describe("An artifact._id (extract.artifactId from extract-search)."),
      startIndex: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Zero-based extract index to start from (for pagination)."),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max extracts to return (1–20)."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ artifactId, startIndex, limit }) =>
      await fetchAuthQuery(queries.readArtifact, {
        projectId,
        artifactId,
        startIndex,
        limit,
      }),
  }),

  listReports: createTool({
    id: "report-list",
    description: `List completed analysis reports for this project.
Call this when the question is about past reports, report history, or to find a report before reading it.
Returns: array of { report: { _id, runId, baselineIds, jobId?, status, verdict?, title, summary?, recommendation? }, evidence }.
  verdict: "passed" | "failed" | "inconclusive".
Use report._id with report-get for the full narrative + findings, and report.jobId with report-steps for the trace. Call this before report-get/report-steps whenever you lack the ids.`,
    inputSchema: z.object({
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max reports to return (1–20). Defaults to 10."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ limit }) =>
      await fetchAuthQuery(queries.listReports, { projectId, limit }),
  }),

  getReport: createTool({
    id: "report-get",
    description: `Fetch one report's full narrative and its findings, by report id.
Call this when the question asks for a specific report's summary, recommendation, verdict explanation, or the findings it produced.
Returns: { report: { _id, runId, jobId?, status, verdict?, title, summary?: { headline, body }, recommendation?: { title, body } }, findings: [{ _id, type, severity, status, title, summary, metricId? }], evidence }.
The returned report.jobId is the input for report-steps (the step-by-step trace). Requires a report._id from report-list. Never guess one.`,
    inputSchema: z.object({
      reportId: z.string().describe("A report._id from report-list."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ reportId }) =>
      await fetchAuthQuery(queries.getReport, { projectId, reportId }),
  }),

  readSteps: createTool({
    id: "report-steps",
    description: `List the workflow steps a report's job executed, in order, as the audit trail of how a report was produced.
Call this when the question asks what the analysis did, wants a step-by-step breakdown, or is debugging why a report reached its verdict.
Returns: { job: { _id, status, step?, startedAt?, endedAt? }, steps: [{ step: { title, summary?, kind, status, agent?, order }, evidence }] }.
  step.kind describes the stage (e.g. "stage", "challenge"), and step.status is "succeeded" or "failed".
Keyed by the job, not the report: pass the jobId from report-get's report.jobId (run report-list → report-get first to obtain it). Page with startOrder + limit.`,
    inputSchema: z.object({
      jobId: z
        .string()
        .describe(
          "A job id from a report's report.jobId (via report-get). Steps belong to the report's job, not the report directly."
        ),
      startOrder: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Zero-based step order to start from (for pagination)."),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Max steps to return (1–50)."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ jobId, startOrder, limit }) =>
      await fetchAuthQuery(queries.readSteps, {
        projectId,
        jobId,
        startOrder,
        limit,
      }),
  }),

  showVisualization: createTool({
    id: "visualization-show",
    description: `Request a trusted in-chat dashboard visualization for this project.
Call this only when the user explicitly asks to show, plot, chart, visualize, graph, or render a dashboard-style view in chat. Use it after or alongside the evidence read that explains what the visual means.
Input visual kinds: performanceTrend shows p95/throughput/error trend, verdictMix shows report verdict counts, throughput shows request volume, recentRuns shows a compact recent-run table. range is "7d", "30d", or "all". recentRuns limit is 1 to 10.
Returns: { visual: { kind, range, limit? } }. This is a UI request only and contains no metric values, chart points, verdicts, or evidence.
Do not call this for ordinary textual explanations. Do not invent chart data. The client renders the visual from project-scoped dashboard data after the tool returns.`,
    inputSchema: z.object({
      visual: chatVisualSchema.describe(
        'The visualization to render: performanceTrend, verdictMix, throughput, or recentRuns. Use range "30d" unless the user asks otherwise.'
      ),
    }),
    outputSchema: z.object({ visual: chatVisualSchema }),
    execute: async ({ visual }) => ({ visual }),
  }),

  queryPrometheus: createTool({
    id: "prometheus-query",
    description: `Run a read-only Prometheus range query against this project's connected monitoring source, the only live (non-stored) data the agent can reach.
Call this ONLY when the user explicitly asks for live/current Prometheus data (e.g. "check live CPU now"). For any stored run/metric question use metric-search and series-read instead.
Returns a provider-status envelope: { provider: "prometheus", status: "ready" | "unsupported" | "error", reason, evidence }. It never returns raw series rows or secrets. A "ready" status means the bounded query succeeded and evidence cites the fetched series.
Limitations: it requires a configured connection whose host is on the server allowlist plus a stored credential, the window is server-bounded, and non-allowlisted hosts, redirects, oversized, or malformed responses return status "error" with a safe reason. Omit connectionId to use the project's default connection.`,
    inputSchema: z.object({
      query: z
        .string()
        .min(1)
        .describe('A PromQL expression, e.g. "rate(http_requests_total[5m])".'),
      connectionId: z
        .string()
        .optional()
        .describe(
          "A connection id to target a specific source. Omit to use the project's default Prometheus connection."
        ),
      start: z
        .number()
        .int()
        .optional()
        .describe("Range start as an epoch-ms timestamp."),
      end: z
        .number()
        .int()
        .optional()
        .describe("Range end as an epoch-ms timestamp."),
    }),
    outputSchema: z.unknown(),
    execute: async ({ query, connectionId, start, end }) =>
      await fetchAuthAction(actions.queryPrometheus, {
        projectId,
        connectionId,
        query,
        start,
        end,
      }),
  }),
});
