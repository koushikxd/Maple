//! Exports a deterministic analysis fixture for API contract validation.

use std::process::ExitCode;

use cruize_analysis::{AnalysisRequest, NormalizedRun, analyze};
use cruize_ingest::{Labels, Metric, MetricKind, MetricStats, Point, RunSource, Series};

const BASE_TIME: u64 = 1_779_876_000_000;

fn main() -> ExitCode {
    match export() {
        Ok(output) => {
            println!("{output}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

fn export() -> Result<String, String> {
    let request = AnalysisRequest {
        baselines: vec![
            baseline_run(
                "baseline_1",
                BASE_TIME,
                &[118.0, 121.0, 119.0, 122.0, 120.0, 121.0],
                10.0,
                0.0,
            ),
            baseline_run(
                "baseline_2",
                BASE_TIME + 1_000,
                &[119.0, 120.0, 118.0, 121.0, 122.0, 120.0],
                10.2,
                0.0,
            ),
            baseline_run(
                "baseline_3",
                BASE_TIME + 2_000,
                &[120.0, 122.0, 119.0, 121.0, 118.0, 120.0],
                9.9,
                0.0,
            ),
        ],
        candidate: candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            &[20.0, 21.0, 50.0, 52.0, 55.0, 58.0, 60.0, 62.0],
        ),
    };
    let output = analyze(&request).map_err(|error| error.to_string())?;

    serde_json::to_string_pretty(&output).map_err(|error| error.to_string())
}

fn baseline_run(
    run_id: &str,
    started_at: u64,
    latencies: &[f64],
    throughput: f64,
    error_rate: f64,
) -> NormalizedRun {
    normalized_run(run_id, started_at, latencies, throughput, error_rate, None)
}

fn candidate_run(
    run_id: &str,
    started_at: u64,
    latencies: &[f64],
    throughput: f64,
    error_rate: f64,
    infra: &[f64],
) -> NormalizedRun {
    normalized_run(
        run_id,
        started_at,
        latencies,
        throughput,
        error_rate,
        Some(infra),
    )
}

fn normalized_run(
    run_id: &str,
    started_at: u64,
    latencies: &[f64],
    throughput: f64,
    error_rate: f64,
    infra: Option<&[f64]>,
) -> NormalizedRun {
    let mut metrics = vec![
        latency_metric(latencies),
        throughput_metric(latencies.len() as u64, throughput),
        error_rate_metric(latencies.len() as u64, error_rate),
    ];
    let mut series = vec![Series {
        metric_index: 0,
        index: 0,
        points: points(started_at, latencies),
    }];

    if let Some(values) = infra {
        metrics.push(infra_metric(values));
        series.push(Series {
            metric_index: 3,
            index: 0,
            points: points(started_at, values),
        });
    }

    NormalizedRun {
        run_id: run_id.to_owned(),
        source: RunSource::K6,
        started_at,
        ended_at: started_at + latencies.len() as u64 * 1_000,
        metrics,
        series,
    }
}

fn latency_metric(values: &[f64]) -> Metric {
    Metric {
        name: "http_req_duration".to_owned(),
        kind: MetricKind::Latency,
        unit: "ms".to_owned(),
        labels: Labels::default(),
        stats: MetricStats::Latency {
            count: values.len() as u64,
            p50: percentile(values, 50.0),
            p95: percentile(values, 95.0),
            p99: percentile(values, 99.0),
            mean: mean(values),
        },
    }
}

fn throughput_metric(count: u64, rate: f64) -> Metric {
    Metric {
        name: "http_reqs".to_owned(),
        kind: MetricKind::Throughput,
        unit: "req/s".to_owned(),
        labels: Labels::default(),
        stats: MetricStats::Throughput { count, rate },
    }
}

fn error_rate_metric(count: u64, rate: f64) -> Metric {
    Metric {
        name: "http_req_failed".to_owned(),
        kind: MetricKind::ErrorRate,
        unit: "ratio".to_owned(),
        labels: Labels::default(),
        stats: MetricStats::ErrorRate { count, rate },
    }
}

fn infra_metric(values: &[f64]) -> Metric {
    Metric {
        name: "process_cpu_seconds_total".to_owned(),
        kind: MetricKind::Infra,
        unit: "percent".to_owned(),
        labels: Labels {
            service: Some("petclinic".to_owned()),
            ..Labels::default()
        },
        stats: MetricStats::Infra {
            count: values.len() as u64,
            mean: mean(values).unwrap_or_default(),
            max: values.iter().copied().max_by(f64::total_cmp),
        },
    }
}

fn points(started_at: u64, values: &[f64]) -> Vec<Point> {
    values
        .iter()
        .enumerate()
        .map(|(index, value)| Point {
            t: started_at + index as u64 * 1_000,
            v: *value,
        })
        .collect()
}

fn mean(values: &[f64]) -> Option<f64> {
    if values.is_empty() {
        return None;
    }

    Some(values.iter().sum::<f64>() / values.len() as f64)
}

fn percentile(values: &[f64], percentile: f64) -> Option<f64> {
    cruize_analysis::percentile(values, percentile)
        .ok()
        .map(|statistic| statistic.value)
}
