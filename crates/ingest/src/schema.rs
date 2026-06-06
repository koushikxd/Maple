//! Normalized ingest contract shared by Rust adapters and the worker.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Normalized output produced by a source adapter.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestOutput {
    /// Run envelope for persistence.
    pub run: Run,
    /// Normalized metrics extracted from the artifact.
    pub metrics: Vec<Metric>,
    /// Bounded time-series chunks for charting and correlation.
    pub series: Vec<Series>,
    /// Searchable evidence extracted from the artifact.
    pub extracts: Vec<Extract>,
}

/// Normalized run envelope.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    /// Source adapter that produced this output.
    pub source: RunSource,
    /// Stable display name for the ingested run.
    pub name: String,
    /// Run start time in milliseconds since epoch.
    pub started_at: u64,
    /// Run end time in milliseconds since epoch.
    pub ended_at: u64,
    /// Bounded run-level summary.
    pub summary: RunSummary,
}

/// Supported ingest sources.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RunSource {
    /// k6 result artifact.
    K6,
    /// JMeter JTL artifact.
    Jmeter,
    /// Gatling result artifact.
    Gatling,
    /// Prometheus snapshot or query output.
    Prometheus,
    /// OpenTelemetry payload.
    Otlp,
}

/// Bounded summary for one ingested performance run.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSummary {
    /// Run duration in milliseconds.
    pub duration_ms: u64,
    /// Total request count.
    pub request_count: u64,
    /// Error rate as a ratio from `0.0` to `1.0`.
    pub error_rate: f64,
    /// p95 latency when the source can provide or derive it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p95: Option<f64>,
}

/// Normalized metric with labels, statistics, and optional points.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Metric {
    /// Metric name.
    pub name: String,
    /// Metric category.
    pub kind: MetricKind,
    /// Metric unit.
    pub unit: String,
    /// Stable labels used for grouping and correlation.
    pub labels: Labels,
    /// Metric statistics.
    pub stats: MetricStats,
}

/// Metric category used by the analysis layer.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum MetricKind {
    /// Latency metric.
    Latency,
    /// Throughput metric.
    Throughput,
    /// Error-rate metric.
    ErrorRate,
    /// Infrastructure metric.
    Infra,
}

/// Labels attached to a normalized metric.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Labels {
    /// HTTP endpoint or route when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endpoint: Option<String>,
    /// HTTP method when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub method: Option<String>,
    /// Service name when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub service: Option<String>,
    /// Host name when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub host: Option<String>,
    /// Additional source labels preserved for scoped correlation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra: Option<BTreeMap<String, String>>,
}

/// Statistics for one metric.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", untagged)]
pub enum MetricStats {
    /// Latency distribution.
    Latency {
        /// Sample count.
        count: u64,
        /// p50 latency.
        #[serde(skip_serializing_if = "Option::is_none")]
        p50: Option<f64>,
        /// p95 latency.
        #[serde(skip_serializing_if = "Option::is_none")]
        p95: Option<f64>,
        /// p99 latency.
        #[serde(skip_serializing_if = "Option::is_none")]
        p99: Option<f64>,
        /// Mean latency.
        #[serde(skip_serializing_if = "Option::is_none")]
        mean: Option<f64>,
    },
    /// Throughput summary.
    Throughput {
        /// Sample count.
        count: u64,
        /// Throughput rate.
        rate: f64,
    },
    /// Error-rate summary.
    ErrorRate {
        /// Sample count.
        count: u64,
        /// Error rate as a ratio from `0.0` to `1.0`.
        rate: f64,
    },
    /// Infrastructure summary.
    Infra {
        /// Sample count.
        count: u64,
        /// Mean value.
        mean: f64,
        /// Maximum value when available.
        #[serde(skip_serializing_if = "Option::is_none")]
        max: Option<f64>,
    },
}

/// Bounded point chunk for one metric.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Series {
    /// Zero-based index into [`IngestOutput::metrics`].
    pub metric_index: u64,
    /// Stable chunk order within the metric.
    pub index: u64,
    /// Bounded points in this chunk.
    pub points: Vec<Point>,
}

/// One bounded time-series point.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Point {
    /// Timestamp in milliseconds since epoch.
    pub t: u64,
    /// Point value.
    pub v: f64,
}

/// Searchable evidence extracted from a source artifact.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Extract {
    /// Extract content type.
    pub kind: ExtractKind,
    /// Extracted text.
    pub text: String,
    /// First source line when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_start: Option<u64>,
    /// Last source line when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_end: Option<u64>,
    /// Source path when available.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    /// Stable extract order within the artifact.
    pub index: u64,
}

/// Extract content type.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ExtractKind {
    /// Plain text extract.
    Text,
    /// JSON extract.
    Json,
    /// Log extract.
    Log,
}
