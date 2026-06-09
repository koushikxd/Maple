import { v } from "convex/values";
import { query } from "@/_generated/server";
import { requireProject } from "@/access/auth.access";
import {
  dashboardRange,
  dashboardView,
  toProjectView,
} from "@/access/view.access";
import { listOpenFindingsSince } from "@/model/findings.model";
import { listReportsSince } from "@/model/reports.model";
import { hasAnyRun, listRunsSince } from "@/model/runs.model";

const DAY_MS = 86_400_000;
const RANGE_DAYS = { "7d": 7, "30d": 30 } as const;
const RUNS_SCAN = 500;
const REPORTS_SCAN = 200;
const FINDINGS_SCAN = 500;
const TREND_MAX = 60;
const RUNS_DISPLAY = 6;
const FINDINGS_DISPLAY = 6;
const REPORTS_DISPLAY = 6;

type Range = "7d" | "30d" | "all";

const sinceFor = (range: Range, now: number) =>
  range === "all" ? 0 : now - RANGE_DAYS[range] * DAY_MS;

const delta = (current: number | undefined, previous: number | undefined) => {
  if (current === undefined) {
    return {};
  }
  if (previous === undefined || previous === 0) {
    return { value: current };
  }
  return { value: current, deltaPct: ((current - previous) / previous) * 100 };
};

export const summary = query({
  args: {
    projectId: v.id("projects"),
    range: dashboardRange,
  },
  returns: dashboardView,
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    const range = args.range as Range;
    const now = Date.now();
    const since = sinceFor(range, now);

    const rangeRuns = await listRunsSince(
      ctx,
      args.projectId,
      since,
      RUNS_SCAN
    );
    const readyRuns = rangeRuns.filter((run) => run.status === "ready");
    const [latest, previous] = readyRuns; // newest first

    const rangeReports = await listReportsSince(
      ctx,
      args.projectId,
      since,
      REPORTS_SCAN
    );
    const openFindings = await listOpenFindingsSince(
      ctx,
      args.projectId,
      since,
      FINDINGS_SCAN
    );

    const recentRuns = rangeRuns.slice(0, RUNS_DISPLAY);
    const recentReports = [...rangeReports].sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
    const latestReport = recentReports[0];

    const severity = { low: 0, medium: 0, high: 0, critical: 0 };
    const findingsByType = {
      regression: 0,
      anomaly: 0,
      correlation: 0,
      warning: 0,
      baseline: 0,
      ingest: 0,
    };
    for (const finding of openFindings) {
      severity[finding.severity] += 1;
      findingsByType[finding.type] += 1;
    }

    const verdicts = { passed: 0, failed: 0, inconclusive: 0 };
    for (const report of rangeReports) {
      if (report.verdict) {
        verdicts[report.verdict] += 1;
      }
    }

    const sourceCounts = new Map<
      (typeof rangeRuns)[number]["source"],
      number
    >();
    for (const run of rangeRuns) {
      sourceCounts.set(run.source, (sourceCounts.get(run.source) ?? 0) + 1);
    }
    const sources = [...sourceCounts.entries()]
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count);

    const trend = [...readyRuns]
      .reverse() // oldest → newest
      .slice(-TREND_MAX)
      .map((run) => ({
        runId: run._id,
        startedAt: run.startedAt,
        name: run.name,
        source: run.source,
        ...(run.summary.p95 === undefined ? {} : { p95: run.summary.p95 }),
        errorRate: run.summary.errorRate,
        requestCount: run.summary.requestCount,
        durationMs: run.summary.durationMs,
      }));

    return {
      project: toProjectView(project),
      range,
      hasRuns: await hasAnyRun(ctx, args.projectId),
      kpis: {
        ...(latestReport?.verdict ? { verdict: latestReport.verdict } : {}),
        ...(latestReport ? { reportStatus: latestReport.status } : {}),
        p95: delta(latest?.summary.p95, previous?.summary.p95),
        errorRate: delta(
          latest?.summary.errorRate,
          previous?.summary.errorRate
        ),
        throughput: delta(
          latest?.summary.requestCount,
          previous?.summary.requestCount
        ),
        openFindings: openFindings.length,
      },
      trend,
      severity,
      verdicts,
      findingsByType,
      sources,
      totals: {
        runs: rangeRuns.length,
        reports: rangeReports.length,
        openFindings: openFindings.length,
      },
      runs: recentRuns.slice(0, RUNS_DISPLAY),
      findings: openFindings.slice(0, FINDINGS_DISPLAY),
      reports: recentReports.slice(0, REPORTS_DISPLAY),
    };
  },
});
