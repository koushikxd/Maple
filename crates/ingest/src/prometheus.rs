//! Prometheus source adapter.

use std::collections::BTreeMap;

use serde::Deserialize;

use crate::{
    Extract, ExtractKind, IngestError, IngestOutput, Labels, Metric, MetricKind, MetricStats,
    Point, Run, RunSource, RunSummary, SourceAdapter, SourceInput,
    summary::{build_series, push_extract, truncate_text},
};

const SECONDS_TO_MILLIS: f64 = 1_000.0;

/// Converts Prometheus snapshots into normalized ingest output.
#[derive(Clone, Copy, Debug, Default)]
pub struct PrometheusAdapter;

impl SourceAdapter for PrometheusAdapter {
    fn source(&self) -> RunSource {
        RunSource::Prometheus
    }

    fn parse(&self, input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
        parse_prometheus(input)
    }
}

#[derive(Debug, Deserialize)]
struct PrometheusResponse {
    status: String,
    data: PrometheusData,
}

#[derive(Debug, Deserialize)]
struct PrometheusData {
    #[serde(rename = "resultType")]
    result_type: String,
    result: Vec<PrometheusSeries>,
}

#[derive(Debug, Deserialize)]
struct PrometheusSeries {
    metric: BTreeMap<String, String>,
    values: Vec<(f64, String)>,
}

#[derive(Clone, Copy, Debug)]
struct PointStats {
    count: u64,
    mean: f64,
    max: Option<f64>,
}

/// Parses a recorded Prometheus `query_range` matrix response into normalized ingest output.
///
/// # Errors
///
/// Returns [`IngestError`] when the response is invalid JSON, not a success matrix, or has no samples.
pub fn parse_prometheus(input: SourceInput<'_>) -> Result<IngestOutput, IngestError> {
    let response = serde_json::from_slice::<PrometheusResponse>(input.bytes).map_err(|error| {
        IngestError::ParseError {
            source_kind: RunSource::Prometheus,
            detail: error.to_string(),
        }
    })?;

    if response.status != "success" {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            detail: "response status is not success".to_owned(),
        });
    }

    if response.data.result_type != "matrix" {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            detail: "response resultType is not matrix".to_owned(),
        });
    }

    let mut metrics = Vec::new();
    let mut series = Vec::new();
    let mut extracts = Vec::new();
    let mut started_at = u64::MAX;
    let mut ended_at = 0_u64;

    for result in response.data.result {
        if result.values.is_empty() {
            continue;
        }

        let metric_index = metrics.len() as u64;
        let name = result
            .metric
            .get("__name__")
            .cloned()
            .unwrap_or_else(|| "prometheus_metric".to_owned());
        let points = parse_values(&result.values)?;

        for point in &points {
            started_at = started_at.min(point.t);
            ended_at = ended_at.max(point.t);
        }

        let stats = point_stats(&points);
        let unit = unit_for_metric(&name);
        let labels = labels_for_metric(&result.metric);
        let extract_index = extracts.len() as u64;

        push_extract(
            &mut extracts,
            Extract {
                kind: ExtractKind::Json,
                text: truncate_text(&format!(
                    "prometheus metric `{name}` labels {:?} points {}",
                    result.metric,
                    points.len()
                )),
                line_start: None,
                line_end: None,
                path: Some(name.clone()),
                index: extract_index,
            },
        );

        metrics.push(Metric {
            name,
            kind: MetricKind::Infra,
            unit,
            labels,
            stats: MetricStats::Infra {
                count: stats.count,
                mean: stats.mean,
                max: stats.max,
            },
        });
        series.extend(build_series(metric_index, points));
    }

    if metrics.is_empty() || started_at == u64::MAX {
        return Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            detail: "response has no matrix samples".to_owned(),
        });
    }

    Ok(IngestOutput {
        run: Run {
            source: RunSource::Prometheus,
            name: input.name.to_owned(),
            started_at,
            ended_at,
            summary: RunSummary {
                duration_ms: ended_at.saturating_sub(started_at),
                request_count: 0,
                error_rate: 0.0,
                p95: None,
            },
        },
        metrics,
        series,
        extracts,
    })
}

fn point_stats(points: &[Point]) -> PointStats {
    let mut sum = 0.0;
    let mut max = None;

    for point in points {
        sum += point.v;
        max = Some(max.map_or(point.v, |value: f64| value.max(point.v)));
    }

    let count = points.len() as u64;
    let mean = if count == 0 { 0.0 } else { sum / count as f64 };

    PointStats { count, mean, max }
}

fn parse_values(values: &[(f64, String)]) -> Result<Vec<Point>, IngestError> {
    values
        .iter()
        .map(|(timestamp, value)| {
            let sample = value
                .parse::<f64>()
                .map_err(|error| IngestError::ParseError {
                    source_kind: RunSource::Prometheus,
                    detail: error.to_string(),
                })?;

            Ok(Point {
                t: (*timestamp * SECONDS_TO_MILLIS) as u64,
                v: sample,
            })
        })
        .collect()
}

fn labels_for_metric(metric: &BTreeMap<String, String>) -> Labels {
    let mut extra = metric.clone();
    let service = extra.remove("job");
    let host = extra.remove("instance");
    extra.remove("__name__");

    Labels {
        endpoint: None,
        method: None,
        service,
        host,
        extra: if extra.is_empty() { None } else { Some(extra) },
    }
}

fn unit_for_metric(name: &str) -> String {
    if name.ends_with("_bytes") {
        return "bytes".to_owned();
    }

    if name.contains("cpu") || name.ends_with("_ratio") || name.ends_with("_percent") {
        return "percent".to_owned();
    }

    "count".to_owned()
}
