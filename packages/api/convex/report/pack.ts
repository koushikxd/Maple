import type { QueryCtx } from "@/_generated/server";
import { redact } from "./redact";
import type { AnalysisResult, EvidencePack } from "./validators.report";

export type { EvidencePack, EvidenceRef } from "./validators.report";

const DEFAULT_BUDGET = {
  maxRefs: 8,
  maxCharsPerRef: 400,
  maxSeries: 4,
  maxPointsPerSeries: 20,
} as const;

export type WorkerEvidenceRef = AnalysisResult["evidence"][number] & {
  relevance: number;
};

export type WorkerResult = {
  domain: "artifact" | "history" | "metrics";
  evidence: WorkerEvidenceRef[];
};

const formatNumber = (value: number) =>
  Number.isInteger(value) ? String(value) : value.toFixed(2);

const getFinite = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? null : value;

const getMetric = async (
  ctx: QueryCtx,
  ref: Extract<AnalysisResult["evidence"][number], { kind: "metric" }>
) => {
  const metric = await ctx.db.get(ref.id);

  if (!metric) {
    throw new Error("Evidence source not found");
  }

  return metric;
};

const limitQuote = (value: string) => {
  const quote = value.slice(0, DEFAULT_BUDGET.maxCharsPerRef);

  if (quote.length === 0) {
    throw new Error("Evidence source cannot be materialized");
  }

  return quote;
};

// Stat keys a metric can carry, in the order a reader expects them. We emit
// every present stat (not just the first match) so the percentile a finding is
// actually about — often p50 — is in the citable quote, not just p99.
const STAT_KEYS = ["p50", "p95", "p99", "mean", "rate", "max"] as const;

const getMetricQuote = async (
  ctx: QueryCtx,
  ref: Extract<AnalysisResult["evidence"][number], { kind: "metric" }>
) => {
  const metric = await getMetric(ctx, ref);
  const stats: Record<string, number | undefined> = metric.stats;

  const parts = STAT_KEYS.flatMap((key) => {
    const value = getFinite(stats[key]);

    return value === null
      ? []
      : [`${key} = ${formatNumber(value)}${metric.unit}`];
  });

  if (parts.length === 0) {
    throw new Error("Evidence source cannot be materialized");
  }

  return parts.join(", ");
};

const getQuote = async (
  ctx: QueryCtx,
  ref: AnalysisResult["evidence"][number]
) => {
  if (ref.kind === "run") {
    const run = await ctx.db.get(ref.id);

    if (!run) {
      throw new Error("Evidence source not found");
    }

    return limitQuote(
      `run ${run.name} started ${new Date(run.startedAt).toISOString()}`
    );
  }

  if (ref.kind === "metric") {
    return limitQuote(await getMetricQuote(ctx, ref));
  }

  if (ref.kind === "extract") {
    const extract = await ctx.db.get(ref.id);

    if (!extract) {
      throw new Error("Evidence source not found");
    }

    if (ref.highlight?.kind === "text") {
      return limitQuote(
        extract.text.slice(ref.highlight.start, ref.highlight.end)
      );
    }

    return limitQuote(extract.text);
  }

  if (ref.kind === "artifact") {
    const artifact = await ctx.db.get(ref.id);

    if (!artifact) {
      throw new Error("Evidence source not found");
    }

    return limitQuote(
      `artifact ${artifact.name} ${artifact.contentType} ${artifact.size} bytes`
    );
  }

  if (ref.kind === "report") {
    const report = await ctx.db.get(ref.id);

    if (!report) {
      throw new Error("Evidence source not found");
    }

    return limitQuote(
      report.summary === undefined
        ? report.title
        : `${report.title}: ${report.summary.headline}`
    );
  }

  if (ref.kind === "step") {
    const step = await ctx.db.get(ref.id);

    if (!step) {
      throw new Error("Evidence source not found");
    }

    return limitQuote(
      step.summary === undefined ? step.title : `${step.title}: ${step.summary}`
    );
  }

  if (ref.kind === "connection") {
    const connection = await ctx.db.get(ref.id);

    if (!connection) {
      throw new Error("Evidence source not found");
    }

    return limitQuote(`connection ${connection.name} is ${connection.status}`);
  }

  throw new Error("Evidence source cannot be materialized");
};

const getLabels = async (
  ctx: QueryCtx,
  ref: AnalysisResult["evidence"][number]
) => {
  if (ref.kind !== "metric") {
    return;
  }

  const metric = await getMetric(ctx, ref);

  return redact({
    ...metric.labels,
    ...(metric.labels.extra ?? {}),
  });
};

export const assembleFromAnalysis = async (
  ctx: QueryCtx,
  result: AnalysisResult
): Promise<EvidencePack> => ({
  verdict: result.verdict,
  summary: result.summary,
  ...(result.recommendation === undefined
    ? {}
    : { recommendation: result.recommendation }),
  evidence: await Promise.all(
    result.evidence.slice(0, DEFAULT_BUDGET.maxRefs).map(async (ref) => {
      const labels = await getLabels(ctx, ref);

      return {
        ...ref,
        ...(labels === undefined ? {} : { labels }),
        quote: await getQuote(ctx, ref),
      };
    })
  ),
  budget: DEFAULT_BUDGET,
});

export const assembleFromFindings = async (
  ctx: QueryCtx,
  result: AnalysisResult
): Promise<EvidencePack[]> =>
  await Promise.all(
    result.findings.map(async (finding) => ({
      verdict: result.verdict,
      summary: {
        headline: finding.title,
        body: finding.summary,
      },
      ...(finding.recommendation === undefined
        ? {}
        : { recommendation: finding.recommendation }),
      evidence: await Promise.all(
        finding.evidence.slice(0, DEFAULT_BUDGET.maxRefs).map(async (ref) => {
          const labels = await getLabels(ctx, ref);

          return {
            ...ref,
            ...(labels === undefined ? {} : { labels }),
            quote: await getQuote(ctx, ref),
          };
        })
      ),
      budget: DEFAULT_BUDGET,
    }))
  );

export const assembleFromWorkers = async (
  ctx: QueryCtx,
  results: WorkerResult[]
): Promise<EvidencePack> => ({
  verdict: "inconclusive",
  summary: {
    headline: "Project Q&A evidence",
    body: "Evidence gathered from project workers.",
  },
  evidence: await Promise.all(
    results
      .flatMap((result) => result.evidence)
      .sort((left, right) => right.relevance - left.relevance)
      .slice(0, DEFAULT_BUDGET.maxRefs)
      .map(async ({ relevance: _relevance, ...ref }) => {
        const labels = await getLabels(ctx, ref);

        return {
          ...ref,
          ...(labels === undefined ? {} : { labels }),
          quote: await getQuote(ctx, ref),
        };
      })
  ),
  budget: DEFAULT_BUDGET,
});
