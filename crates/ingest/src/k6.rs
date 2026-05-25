//! k6 source adapter.

use std::collections::BTreeMap;

use serde::Deserialize;

use crate::{
    Extract, ExtractKind, IngestError, IngestOutput, Labels, Metric, MetricKind, MetricStats,
    Point, Run, RunSource, RunSummary, SourceAdapter, SourceInput,
    summary::{build_series, mean, percentile, push_extract, truncate_text},
    time::parse_millis,
};

const LATENCY_METRIC_INDEX: u64 = 0;
const THROUGHPUT_METRIC_INDEX: u64 = 1;
const ERROR_METRIC_INDEX: u64 = 2;
const MILLISECONDS_PER_SECOND: f64 = 1_000.0;

/// Parses k6 artifacts into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct K6Adapter;

impl SourceAdapter for K6Adapter {
    fn source(&self) -> RunSource {
        RunSource::K6
    }

    fn parse(&self, input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        parse_k6(input)
    }
}

#[derive(Debug, Deserialize)]
struct K6Record {
    #[serde(rename = "type")]
    kind: K6RecordKind,
    metric: String,
    data: K6Data,
}

#[derive(Debug, Deserialize)]
enum K6RecordKind {
    Metric,
    Point,
}

#[derive(Debug, Default, Deserialize)]
struct K6Data {
    time: Option<String>,
    value: Option<f64>,
    tags: Option<BTreeMap<String, String>>,
    #[serde(rename = "type")]
    metric_type: Option<String>,
    contains: Option<String>,
}

#[derive(Clone, Debug)]
struct RequestPoint {
    t: u64,
    latency: f64,
    failed: bool,
}

/// Parses k6 JSONL into normalized ingest output.
///
/// # Errors
///
/// Returns [`IngestError`] when the artifact is not valid k6 JSONL or has no HTTP duration samples.
pub fn parse_k6(input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
    let text = std::str::from_utf8(input.bytes).map_err(|error| IngestError::ParseError {
        source_kind: RunSource::K6,
        detail: error.to_string(),
    })?;
    let mut requests = Vec::new();
    let mut extracts = Vec::new();
    let mut all_points = Vec::new();

    for (line, raw) in text.lines().enumerate() {
        let trimmed = raw.trim();

        if trimmed.is_empty() {
            continue;
        }

        let record = parse_record(trimmed, line + 1)?;

        match record.kind {
            K6RecordKind::Metric => push_metric_extract(&mut extracts, line + 1, &record),
            K6RecordKind::Point => {
                let point = parse_point(&record, line + 1)?;
                all_points.push(point.t);

                if record.metric == "http_req_duration" {
                    let failed = record.data.tags.as_ref().is_some_and(is_failed);
                    let request = RequestPoint {
                        t: point.t,
                        latency: point.v,
                        failed,
                    };

                    if failed {
                        push_failure_extract(&mut extracts, line + 1, &record, &request);
                    }

                    requests.push(request);
                }
            }
        }
    }

    if requests.is_empty() {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::K6,
            detail: "missing http_req_duration points".to_owned(),
        });
    }

    let started_at =
        requests
            .iter()
            .map(|point| point.t)
            .min()
            .ok_or_else(|| IngestError::SchemaError {
                source_kind: RunSource::K6,
                detail: "missing start timestamp".to_owned(),
            })?;
    let ended_at = all_points.iter().copied().max().unwrap_or(started_at);
    let duration_ms = ended_at.saturating_sub(started_at);
    let latencies = requests
        .iter()
        .map(|point| point.latency)
        .collect::<Vec<_>>();
    let request_count = requests.len() as u64;
    let failed_count = requests.iter().filter(|point| point.failed).count() as u64;
    let error_rate = failed_count as f64 / request_count as f64;
    let p50 = percentile(&latencies, 50.0);
    let p95 = percentile(&latencies, 95.0);
    let p99 = percentile(&latencies, 99.0);
    let mean = mean(&latencies);
    let duration_seconds = f64::max(duration_ms as f64 / MILLISECONDS_PER_SECOND, 0.001);
    let throughput = request_count as f64 / duration_seconds;
    let latency_points = requests
        .iter()
        .map(|point| Point {
            t: point.t,
            v: point.latency,
        })
        .collect::<Vec<_>>();
    let throughput_points = requests
        .iter()
        .map(|point| Point { t: point.t, v: 1.0 })
        .collect::<Vec<_>>();
    let error_points = requests
        .iter()
        .map(|point| Point {
            t: point.t,
            v: if point.failed { 1.0 } else { 0.0 },
        })
        .collect::<Vec<_>>();
    let mut series = Vec::new();
    series.extend(build_series(LATENCY_METRIC_INDEX, latency_points));
    series.extend(build_series(THROUGHPUT_METRIC_INDEX, throughput_points));
    series.extend(build_series(ERROR_METRIC_INDEX, error_points));

    Ok(IngestOutput {
        run: Run {
            source: RunSource::K6,
            name: input.name.to_owned(),
            started_at,
            ended_at,
            summary: RunSummary {
                duration_ms,
                request_count,
                error_rate,
                p95,
            },
        },
        metrics: vec![
            Metric {
                name: "http_req_duration".to_owned(),
                kind: MetricKind::Latency,
                unit: "ms".to_owned(),
                labels: Labels::default(),
                stats: MetricStats::Latency {
                    count: request_count,
                    p50,
                    p95,
                    p99,
                    mean,
                },
            },
            Metric {
                name: "http_reqs".to_owned(),
                kind: MetricKind::Throughput,
                unit: "req/s".to_owned(),
                labels: Labels::default(),
                stats: MetricStats::Throughput {
                    count: request_count,
                    rate: throughput,
                },
            },
            Metric {
                name: "http_req_failed".to_owned(),
                kind: MetricKind::ErrorRate,
                unit: "ratio".to_owned(),
                labels: Labels::default(),
                stats: MetricStats::ErrorRate {
                    count: request_count,
                    rate: error_rate,
                },
            },
        ],
        series,
        extracts,
    })
}

fn parse_record(line: &str, line_number: usize) -> Result<K6Record, IngestError> {
    serde_json::from_str::<K6Record>(line).map_err(|error| IngestError::ParseError {
        source_kind: RunSource::K6,
        detail: format!("line {line_number}: {error}"),
    })
}

fn parse_point(record: &K6Record, line_number: usize) -> Result<Point, IngestError> {
    let time = record
        .data
        .time
        .as_deref()
        .ok_or_else(|| k6_schema_error(line_number, "point is missing time"))?;
    let value = record
        .data
        .value
        .ok_or_else(|| k6_schema_error(line_number, "point is missing value"))?;

    Ok(Point {
        t: parse_millis(RunSource::K6, time)?,
        v: value,
    })
}

fn k6_schema_error(line_number: usize, detail: &str) -> IngestError {
    IngestError::SchemaError {
        source_kind: RunSource::K6,
        detail: format!("line {line_number}: {detail}"),
    }
}

fn is_failed(tags: &BTreeMap<String, String>) -> bool {
    tags.get("status")
        .and_then(|status| status.parse::<u16>().ok())
        .is_some_and(|status| status >= 400)
}

fn push_metric_extract(extracts: &mut Vec<Extract>, line_number: usize, record: &K6Record) {
    let metric_type = record.data.metric_type.as_deref().unwrap_or("unknown");
    let contains = record.data.contains.as_deref().unwrap_or("unknown");
    let text = format!(
        "k6 metric `{}` type `{metric_type}` contains `{contains}`",
        record.metric
    );

    push_extract(
        extracts,
        Extract {
            kind: ExtractKind::Json,
            text: truncate_text(&text),
            line_start: Some(line_number as u64),
            line_end: Some(line_number as u64),
            path: Some(record.metric.clone()),
            index: extracts.len() as u64,
        },
    );
}

fn push_failure_extract(
    extracts: &mut Vec<Extract>,
    line_number: usize,
    record: &K6Record,
    point: &RequestPoint,
) {
    let tags = record.data.tags.as_ref();
    let endpoint = tags
        .and_then(|tags| tags.get("name"))
        .map_or("unknown endpoint", String::as_str);
    let status = tags
        .and_then(|tags| tags.get("status"))
        .map_or("unknown status", String::as_str);
    let text = format!(
        "k6 failed request `{endpoint}` status `{status}` latency `{}` ms",
        point.latency
    );

    push_extract(
        extracts,
        Extract {
            kind: ExtractKind::Log,
            text: truncate_text(&text),
            line_start: Some(line_number as u64),
            line_end: Some(line_number as u64),
            path: Some(record.metric.clone()),
            index: extracts.len() as u64,
        },
    );
}
