import { getFunctionName, makeFunctionReference } from "convex/server";
import type { Infer } from "convex/values";
import type { Id } from "@/_generated/dataModel";
import type { ActionCtx } from "@/_generated/server";
import type {
  searchExtractView,
  searchFindingView,
  searchMetricView,
  searchReportView,
  searchRunView,
} from "@/model/search.model";
import type { prometheusResultView } from "@/provider/prometheus.provider";
import type { evidence } from "@/tables/validators.table";

type AskArgs = {
  projectId: Id<"projects">;
  question: string;
};

type EvidenceRef = Infer<typeof evidence>;
type SearchRun = Infer<typeof searchRunView>;
type SearchMetric = Infer<typeof searchMetricView>;
type SearchReport = Infer<typeof searchReportView>;
type SearchFinding = Infer<typeof searchFindingView>;
type SearchExtract = Infer<typeof searchExtractView>;
type PrometheusResult = Infer<typeof prometheusResultView>;

type ListRunsArgs = {
  projectId: Id<"projects">;
  limit?: number;
};

type SearchMetricsArgs = {
  projectId: Id<"projects">;
  text?: string;
  limit?: number;
};

type ListReportsArgs = {
  projectId: Id<"projects">;
  limit?: number;
};

type ListFindingsArgs = {
  projectId: Id<"projects">;
  limit?: number;
};

type SearchExtractsArgs = {
  projectId: Id<"projects">;
  text: string;
  limit?: number;
};

type PrometheusArgs = {
  projectId: Id<"projects">;
  query: string;
};

const listRunsQuery = makeFunctionReference<"query", ListRunsArgs, SearchRun[]>(
  "search:listRuns"
);

const searchMetricsQuery = makeFunctionReference<
  "query",
  SearchMetricsArgs,
  SearchMetric[]
>("search:searchMetrics");

const listReportsQuery = makeFunctionReference<
  "query",
  ListReportsArgs,
  SearchReport[]
>("search:listReports");

const listFindingsQuery = makeFunctionReference<
  "query",
  ListFindingsArgs,
  SearchFinding[]
>("search:listFindings");

const searchExtractsQuery = makeFunctionReference<
  "query",
  SearchExtractsArgs,
  SearchExtract[]
>("search:searchExtracts");

const prometheusQuery = makeFunctionReference<
  "action",
  PrometheusArgs,
  PrometheusResult
>("search:queryPrometheus");

const PROMETHEUS_TERMS = ["prometheus", "live", "provider"] as const;

export const searchFunctionNames = {
  listRuns: getFunctionName(listRunsQuery),
  searchMetrics: getFunctionName(searchMetricsQuery),
  listReports: getFunctionName(listReportsQuery),
  listFindings: getFunctionName(listFindingsQuery),
  searchExtracts: getFunctionName(searchExtractsQuery),
  queryPrometheus: getFunctionName(prometheusQuery),
} as const;

export const askAssistant = async (ctx: ActionCtx, args: AskArgs) => {
  const question = args.question.trim();

  if (question.length === 0) {
    return {
      answer: "Ask a project evidence question.",
      citations: [],
    };
  }

  const [runs, metrics, reports, findings, extracts] = await Promise.all([
    ctx.runQuery(listRunsQuery, {
      projectId: args.projectId,
      limit: 3,
    }),
    ctx.runQuery(searchMetricsQuery, {
      projectId: args.projectId,
      text: question,
      limit: 5,
    }),
    ctx.runQuery(listReportsQuery, {
      projectId: args.projectId,
      limit: 3,
    }),
    ctx.runQuery(listFindingsQuery, {
      projectId: args.projectId,
      limit: 5,
    }),
    ctx.runQuery(searchExtractsQuery, {
      projectId: args.projectId,
      text: question,
      limit: 5,
    }),
  ]);
  const provider = shouldQueryPrometheus(question)
    ? await ctx.runAction(prometheusQuery, {
        projectId: args.projectId,
        query: question,
      })
    : undefined;
  const citations = uniqueEvidence([
    ...runs.map((item) => item.evidence),
    ...metrics.map((item) => item.evidence),
    ...reports.map((item) => item.evidence),
    ...findings.flatMap((item) => item.evidence),
    ...extracts.map((item) => item.evidence),
    ...(provider?.evidence ?? []),
  ]).slice(0, 12);
  const fallbackCitations = uniqueEvidence([
    ...runs.map((item) => item.evidence),
    ...reports.map((item) => item.evidence),
    ...findings.flatMap((item) => item.evidence),
  ]).slice(0, 5);

  return {
    answer: buildAnswer({
      question,
      runs,
      metrics,
      reports,
      findings,
      extracts,
      provider,
    }),
    citations: citations.length === 0 ? fallbackCitations : citations,
  };
};

const shouldQueryPrometheus = (question: string) => {
  const value = question.toLocaleLowerCase();

  return PROMETHEUS_TERMS.some((term) => value.includes(term));
};

type AnswerParts = {
  question: string;
  runs: SearchRun[];
  metrics: SearchMetric[];
  reports: SearchReport[];
  findings: SearchFinding[];
  extracts: SearchExtract[];
  provider?: PrometheusResult | false;
};

const buildAnswer = ({
  runs,
  metrics,
  reports,
  findings,
  extracts,
  provider,
}: AnswerParts) => {
  const lines = [
    "I checked the stored project evidence available to the PS-1 assistant.",
  ];

  if (findings.length > 0) {
    lines.push(
      `Stored findings include ${findings.length} finding(s): ${findings
        .map((item) => item.finding.title)
        .join("; ")}.`
    );
  }

  if (metrics.length > 0) {
    lines.push(
      `Matching metrics: ${metrics
        .map((item) => `${item.metric.name} (${item.metric.kind})`)
        .join("; ")}.`
    );
  }

  if (reports.length > 0) {
    lines.push(
      `Recent reports: ${reports.map((item) => item.report.title).join("; ")}.`
    );
  }

  if (extracts.length > 0) {
    lines.push(
      `Relevant artifact extracts: ${extracts
        .map((item) => item.extract.text)
        .join(" ")}`
    );
  }

  if (
    runs.length === 0 &&
    metrics.length === 0 &&
    reports.length === 0 &&
    findings.length === 0 &&
    extracts.length === 0
  ) {
    lines.push(
      "No stored runs, reports, findings, metrics, or extracts matched."
    );
  }

  if (provider) {
    lines.push(`${provider.provider} provider status: ${provider.reason}`);
  }

  lines.push(
    "This answer is deterministic and cites stored evidence only; no chat state was persisted."
  );

  return lines.join(" ");
};

const uniqueEvidence = (items: EvidenceRef[]) => {
  const seen = new Set<string>();

  return items.filter((item) => {
    const key = `${item.kind}:${item.id}:${JSON.stringify(item.highlight ?? {})}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    return true;
  });
};
