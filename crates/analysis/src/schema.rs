//! Public analysis request and response shapes.

use maple_ingest::{Metric, RunSource, Series};
use serde::{Deserialize, Serialize};

/// Input required to compare one candidate run against known baselines.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisRequest {
    /// Historical runs used as the deterministic baseline.
    pub baselines: Vec<NormalizedRun>,
    /// Candidate run under analysis.
    pub candidate: NormalizedRun,
}

/// Normalized run shape consumed by the deterministic analysis gate.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedRun {
    /// Stable run identifier from the API boundary.
    pub run_id: String,
    /// Source adapter that produced the normalized run.
    pub source: RunSource,
    /// Run start time in milliseconds since epoch.
    pub started_at: u64,
    /// Run end time in milliseconds since epoch.
    pub ended_at: u64,
    /// Normalized metrics extracted from the run.
    pub metrics: Vec<Metric>,
    /// Bounded time-series chunks for change-point and correlation analysis.
    pub series: Vec<Series>,
}

/// Deterministic analysis result returned by the Rust analysis crate.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisOutput {
    /// Final regression verdict.
    pub verdict: Verdict,
    /// Confidence assigned from deterministic gate quality and available evidence.
    pub confidence: Confidence,
    /// Primary metric that drove the verdict, when one exists.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub primary_metric: Option<String>,
    /// Evidence-backed findings that explain the verdict.
    pub findings: Vec<AnalysisFinding>,
    /// Candidate change points found in bounded series windows.
    pub change_points: Vec<ChangePoint>,
    /// Correlated app and infrastructure metric windows.
    pub correlations: Vec<Correlation>,
    /// Deterministic guard thresholds applied by this gate.
    pub guard: Guard,
}

/// Regression verdict for a candidate run.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Verdict {
    /// Candidate stayed within the accepted baseline envelope.
    Passed,
    /// Candidate exceeded one or more deterministic regression gates.
    Failed,
    /// Candidate lacked enough data for a stable verdict.
    Inconclusive,
}

/// Confidence level for the deterministic verdict.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Confidence {
    /// Enough evidence for a release-facing decision.
    High,
    /// Enough evidence to investigate, but with caveats.
    Medium,
    /// Evidence exists but is incomplete.
    Low,
}

/// Deterministic thresholds applied by the regression gate.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Guard {
    /// Configured statistical significance threshold.
    pub p_value: f64,
    /// Practical effect threshold as a ratio.
    pub practical_effect: f64,
    /// Minimum per-run sample count for gate decisions.
    pub min_samples: u64,
    /// Maximum baseline age in milliseconds.
    pub max_baseline_age_ms: u64,
}

/// One evidence-backed regression finding.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisFinding {
    /// Finding category.
    pub kind: FindingKind,
    /// Human-readable finding title.
    pub title: String,
    /// Finding severity.
    pub severity: Severity,
    /// Metric that produced the finding.
    pub metric_name: String,
    /// Candidate metric value used by the gate.
    pub candidate_value: f64,
    /// Baseline metric value used by the gate.
    pub baseline_value: f64,
    /// Relative effect size. Positive means worse.
    pub effect_size: f64,
    /// Statistical p-value when a valid candidate sample distribution is available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p_value: Option<f64>,
    /// Additional reported statistic that did not drive the decision.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reported: Option<ReportedValue>,
    /// Metric windows and values that support this finding.
    pub evidence: Vec<Evidence>,
}

/// Additional useful statistic reported alongside the gate decision.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportedValue {
    /// Statistic name.
    pub name: String,
    /// Candidate statistic value.
    pub candidate_value: f64,
    /// Baseline statistic value.
    pub baseline_value: f64,
}

/// Finding category returned by analysis.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FindingKind {
    /// Latency regression.
    Latency,
    /// Throughput regression.
    Throughput,
    /// Error-rate regression.
    ErrorRate,
    /// Infrastructure metric regression.
    Infra,
    /// Missing or insufficient baseline data.
    Baseline,
}

/// User-facing severity for a regression finding.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    /// Noticeable but not release-blocking.
    Low,
    /// Meaningful regression worth investigation.
    Medium,
    /// Serious regression likely to block release.
    High,
    /// Severe regression that should stop the release.
    Critical,
}

/// Metric evidence that API and report layers can cite without raw-array interpretation.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Evidence {
    /// Metric name.
    pub metric_name: String,
    /// Optional endpoint label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endpoint: Option<String>,
    /// Window start in milliseconds since epoch.
    pub window_start: u64,
    /// Window end in milliseconds since epoch.
    pub window_end: u64,
    /// Candidate value.
    pub candidate_value: f64,
    /// Baseline value.
    pub baseline_value: f64,
    /// Short evidence label.
    pub label: String,
}

/// Candidate point where a metric changed materially.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangePoint {
    /// Timestamp for the candidate change.
    pub timestamp: u64,
    /// Metric that changed.
    pub metric_name: String,
    /// Window start in milliseconds since epoch.
    pub window_start: u64,
    /// Window end in milliseconds since epoch.
    pub window_end: u64,
    /// Mean before the change point.
    pub before_value: f64,
    /// Mean after the change point.
    pub after_value: f64,
    /// Relative change-point effect.
    pub effect_size: f64,
    /// Detection score assigned by the analysis algorithm.
    pub score: f64,
}

/// Relationship between two metric windows.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Correlation {
    /// Primary regressed metric.
    pub metric_name: String,
    /// Related metric that moved in the same window.
    pub related_metric_name: String,
    /// Window start in milliseconds since epoch.
    pub window_start: u64,
    /// Window end in milliseconds since epoch.
    pub window_end: u64,
    /// Correlation score assigned by the analysis algorithm.
    pub score: f64,
    /// Evidence label for report citation.
    pub label: String,
}
