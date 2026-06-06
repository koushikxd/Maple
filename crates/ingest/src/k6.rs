//! k6 source adapter.

use std::{collections::BTreeMap, io::BufRead, str};

use serde::Deserialize;

use crate::{
    Extract, ExtractKind, IngestError, IngestOutput, Labels, Metric, MetricKind, MetricStats,
    Point, Run, RunSource, RunSummary, SourceAdapter, SourceInput,
    latency::LatencySummary,
    source::read_error_detail,
    summary::{SeriesReducer, push_extract, truncate_text},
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

/// Parses a k6 artifact's bytes into normalized ingest output.
///
/// # Errors
///
/// Returns [`IngestError`] when the artifact is not valid k6 JSONL or has no HTTP duration samples.
pub fn parse_k6(input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
    parse_k6_streaming(input.bytes, input.name)
}

/// Parses k6 JSONL from a line reader into normalized ingest output.
///
/// # Errors
///
/// Returns [`IngestError::InvalidArtifact`] when the reader fails,
/// [`IngestError::ParseError`] when a line is not valid k6 JSONL, or
/// [`IngestError::SchemaError`] when there are no HTTP duration samples.
pub fn parse_k6_streaming(
    mut reader: impl BufRead,
    name: &str,
) -> Result<IngestOutput, IngestError> {
    let mut extracts = Vec::new();
    let mut latency = LatencySummary::new();
    let mut latency_points = SeriesReducer::new();
    let mut throughput_points = SeriesReducer::new();
    let mut status_error_points = SeriesReducer::new();
    let mut failed_metric_points = SeriesReducer::new();
    let mut started_at: Option<u64> = None;
    let mut ended_at = 0_u64;
    let mut status_failed_count = 0_u64;
    let mut failed_metric_count = 0_u64;
    let mut saw_failed_metric = false;
    let mut raw = Vec::new();
    let mut line_number = 0_usize;

    loop {
        raw.clear();
        let read = reader
            .read_until(b'\n', &mut raw)
            .map_err(|error| IngestError::InvalidArtifact(read_error_detail(&error)))?;

        if read == 0 {
            break;
        }

        line_number += 1;
        let text = str::from_utf8(&raw).map_err(|error| IngestError::ParseError {
            source_kind: RunSource::K6,
            detail: format!("line {line_number}: {error}"),
        })?;
        let trimmed = text.trim();

        if trimmed.is_empty() {
            continue;
        }

        let record = parse_record(trimmed, line_number)?;

        match record.kind {
            K6RecordKind::Metric => push_metric_extract(&mut extracts, line_number, &record),
            K6RecordKind::Point => {
                let point = parse_point(&record, line_number)?;

                if record.metric == "http_req_duration" {
                    if point.v < 0.0 || !point.v.is_finite() {
                        return Err(k6_schema_error(
                            line_number,
                            "latency value must be finite and non-negative",
                        ));
                    }

                    let failed = record.data.tags.as_ref().is_some_and(is_failed);

                    if failed {
                        push_failure_extract(&mut extracts, line_number, &record, point.v);
                        status_failed_count += 1;
                    }

                    started_at = Some(started_at.map_or(point.t, |min| min.min(point.t)));
                    ended_at = ended_at.max(point.t);
                    latency.add(point.v);
                    latency_points.push(point);
                    throughput_points.push(Point { t: point.t, v: 1.0 });
                    status_error_points.push(Point {
                        t: point.t,
                        v: if failed { 1.0 } else { 0.0 },
                    });
                } else if record.metric == "http_req_failed" {
                    if !point.v.is_finite() {
                        return Err(k6_schema_error(line_number, "failure value must be finite"));
                    }

                    saw_failed_metric = true;

                    if point.v > 0.0 {
                        failed_metric_count += 1;
                    }

                    failed_metric_points.push(Point {
                        t: point.t,
                        v: if point.v > 0.0 { 1.0 } else { 0.0 },
                    });
                }
            }
        }
    }

    let request_count = latency.count();

    if request_count == 0 {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::K6,
            detail: "missing http_req_duration points".to_owned(),
        });
    }

    let started_at = started_at.ok_or_else(|| IngestError::SchemaError {
        source_kind: RunSource::K6,
        detail: "missing start timestamp".to_owned(),
    })?;
    let duration_ms = ended_at.saturating_sub(started_at);
    let failed_count = if saw_failed_metric {
        failed_metric_count
    } else {
        status_failed_count
    };
    let error_rate = failed_count as f64 / request_count as f64;
    let mean = latency.mean();
    let p50 = latency.quantile(0.50);
    let p95 = latency.quantile(0.95);
    let p99 = latency.quantile(0.99);
    let duration_seconds = f64::max(duration_ms as f64 / MILLISECONDS_PER_SECOND, 0.001);
    let throughput = request_count as f64 / duration_seconds;
    push_summary_extract(&mut extracts, request_count, started_at, ended_at);
    let mut series = latency_points.finish(LATENCY_METRIC_INDEX);
    series.extend(throughput_points.finish(THROUGHPUT_METRIC_INDEX));
    let error_points = if saw_failed_metric {
        failed_metric_points
    } else {
        status_error_points
    };
    series.extend(error_points.finish(ERROR_METRIC_INDEX));

    Ok(IngestOutput {
        run: Run {
            source: RunSource::K6,
            name: name.to_owned(),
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
    latency: f64,
) {
    let tags = record.data.tags.as_ref();
    let endpoint = tags
        .and_then(|tags| tags.get("name"))
        .map_or("unknown endpoint", String::as_str);
    let status = tags
        .and_then(|tags| tags.get("status"))
        .map_or("unknown status", String::as_str);
    let text = format!("k6 failed request `{endpoint}` status `{status}` latency `{latency}` ms");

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

fn push_summary_extract(
    extracts: &mut Vec<Extract>,
    request_count: u64,
    started_at: u64,
    ended_at: u64,
) {
    if !extracts.is_empty() {
        return;
    }

    let text = format!("k6 run `{request_count}` requests from `{started_at}` to `{ended_at}`");

    push_extract(
        extracts,
        Extract {
            kind: ExtractKind::Text,
            text: truncate_text(&text),
            line_start: None,
            line_end: None,
            path: Some("http_req_duration".to_owned()),
            index: 0,
        },
    );
}
