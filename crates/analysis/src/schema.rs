//! Public analysis request and response shapes.

use serde::{Deserialize, Serialize};

/// Input required to compare one candidate run against known baselines.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisRequest {
    /// Run identifier for the candidate under analysis.
    pub candidate_run_id: String,
    /// Baseline run identifiers used for deterministic comparison.
    pub baseline_run_ids: Vec<String>,
}

/// Deterministic analysis result returned by the Rust analysis crate.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisOutput {
    /// Final regression verdict.
    pub verdict: Verdict,
    /// Evidence-backed findings that explain the verdict.
    pub findings: Vec<AnalysisFinding>,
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

/// One evidence-backed regression finding.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisFinding {
    /// Human-readable finding title.
    pub title: String,
    /// Finding severity.
    pub severity: Severity,
    /// Metric that produced the finding.
    pub metric_name: String,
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
