//! Regression gate entry point.

use std::borrow::Cow;

use maple_ingest::{
    LATENCY_EXACT_LIMIT, LATENCY_RELATIVE_ERROR, Labels, Metric, MetricKind, MetricStats, Point,
};

use crate::{
    change, correlation,
    error::AnalysisError,
    schema::{
        AnalysisFinding, AnalysisOutput, AnalysisRequest, Confidence, Evidence, FindingKind, Guard,
        NormalizedRun, ReportedValue, Severity, Verdict,
    },
};

const P_VALUE_THRESHOLD: f64 = 0.05;
const PRACTICAL_EFFECT_THRESHOLD: f64 = 0.10;
const ERROR_RATE_ZERO_BASELINE_FLOOR: f64 = 0.02;
const MIN_SAMPLES: u64 = 3;
// Per-metric sample floor (MIN_SAMPLES) stays at 3 for statistical quality.
// Baseline-run floor is separate: 1 baseline yields a low-confidence verdict
// but lets reports generate. More runs -> higher confidence, not bigger files.
const MIN_BASELINE_RUNS: usize = 1;
const MAX_BASELINE_AGE_MS: u64 = 14 * 24 * 60 * 60 * 1_000;
// Half-width of the indecision band around PRACTICAL_EFFECT_THRESHOLD for
// sketch-derived percentiles. The candidate and baseline each can carry up to
// LATENCY_RELATIVE_ERROR, so the effect ratio near the threshold carries about
// 2x that. Inside this band the sketch error could flip the pass/fail call.
const EFFECT_BAND: f64 = 2.0 * LATENCY_RELATIVE_ERROR * (1.0 + PRACTICAL_EFFECT_THRESHOLD);

#[derive(Clone, Copy, Debug)]
struct MetricCandidate<'a> {
    metric: &'a Metric,
    value: f64,
    count: u64,
    p95: Option<f64>,
}

#[derive(Clone, Debug)]
struct MetricComparison<'a> {
    metric: &'a Metric,
    kind: FindingKind,
    candidate_value: f64,
    baseline_value: f64,
    effect_size: f64,
    p95: Option<(f64, f64)>,
    /// At least one compared latency percentile came from a large-run sketch.
    approximate: bool,
}

/// Analyzes a candidate run against one or more baselines.
///
/// Stale baselines produce an inconclusive output rather than a failed analysis.
///
/// # Errors
///
/// Returns [`AnalysisError`] when no baseline runs are provided, a compared metric has
/// insufficient samples, or a required metric contains non-finite values.
pub fn analyze(request: &AnalysisRequest) -> Result<AnalysisOutput, AnalysisError> {
    if request.baselines.is_empty() {
        return Err(AnalysisError::NotEnoughBaseline);
    }

    let guard = Guard {
        p_value: P_VALUE_THRESHOLD,
        practical_effect: PRACTICAL_EFFECT_THRESHOLD,
        min_samples: MIN_SAMPLES,
        max_baseline_age_ms: MAX_BASELINE_AGE_MS,
    };
    let stale = stale_baseline(&request.candidate, &request.baselines);

    if let Some(run_id) = stale {
        return Ok(inconclusive_output(
            guard,
            "stale baseline",
            format!("baseline `{run_id}` is older than the accepted window"),
            "baseline",
        ));
    }

    let mut findings = Vec::new();
    let mut inconclusive = Vec::new();

    for metric in &request.candidate.metrics {
        match compare_metric(metric, request) {
            Ok(Some(comparison)) => {
                if near_threshold(&comparison) {
                    inconclusive.push(baseline_finding(
                        &comparison.metric.name,
                        "near threshold",
                        "approximate percentile is within the sketch error band of the regression threshold",
                        &request.candidate,
                    ));
                } else if is_regression(&comparison) {
                    findings.push(finding_for_comparison(&comparison, &request.candidate));
                }
            }
            Ok(None) => {}
            Err(AnalysisError::InsufficientSamples(metric_name)) => {
                inconclusive.push(baseline_finding(
                    &metric_name,
                    "insufficient samples",
                    "metric did not have enough baseline or candidate samples",
                    &request.candidate,
                ));
            }
            Err(error) => return Err(error),
        }
    }

    if findings.is_empty() && !inconclusive.is_empty() {
        return Ok(AnalysisOutput {
            verdict: Verdict::Inconclusive,
            confidence: Confidence::Low,
            primary_metric: None,
            findings: inconclusive,
            change_points: Vec::new(),
            correlations: Vec::new(),
            guard,
        });
    }

    let primary_metric = findings
        .iter()
        .max_by(|left, right| left.effect_size.total_cmp(&right.effect_size))
        .map(|finding| finding.metric_name.clone());
    let primary_points = primary_metric
        .as_deref()
        .and_then(|metric_name| points_for_metric(&request.candidate, metric_name));
    let change_points = primary_metric
        .as_deref()
        .zip(primary_points.as_deref())
        .and_then(|(metric_name, points)| change::detect(metric_name, points).ok().flatten())
        .into_iter()
        .collect::<Vec<_>>();
    let correlations = primary_metric
        .as_deref()
        .zip(primary_points.as_deref())
        .map(|(metric_name, points)| {
            correlations_for_metric(metric_name, points, &request.candidate)
        })
        .unwrap_or_default();

    Ok(AnalysisOutput {
        verdict: if findings.is_empty() {
            Verdict::Passed
        } else {
            Verdict::Failed
        },
        confidence: confidence_for(&findings, &change_points, &correlations),
        primary_metric,
        findings,
        change_points,
        correlations,
        guard,
    })
}

fn compare_metric<'a>(
    metric: &'a Metric,
    request: &AnalysisRequest,
) -> Result<Option<MetricComparison<'a>>, AnalysisError> {
    let Some(candidate) = metric_candidate(metric)? else {
        return Ok(None);
    };

    if candidate.count < min_samples(candidate.metric.kind) {
        return Err(AnalysisError::InsufficientSamples(metric.name.clone()));
    }

    let mut baseline_values = Vec::with_capacity(request.baselines.len());
    let mut baseline_p95_values = Vec::new();
    let mut approximate = is_approximate(candidate.metric.kind, candidate.count);

    for baseline in &request.baselines {
        let Some(metric) = matching_metric(metric, baseline) else {
            continue;
        };
        let Some(baseline_metric) = metric_candidate(metric)? else {
            continue;
        };

        if baseline_metric.count < min_samples(baseline_metric.metric.kind) {
            return Err(AnalysisError::InsufficientSamples(
                candidate.metric.name.clone(),
            ));
        }

        baseline_values.push(baseline_metric.value);
        approximate |= is_approximate(baseline_metric.metric.kind, baseline_metric.count);

        if let Some(p95) = baseline_metric.p95 {
            baseline_p95_values.push(p95);
        }
    }

    if baseline_values.len() < MIN_BASELINE_RUNS {
        return Err(AnalysisError::InsufficientSamples(
            candidate.metric.name.clone(),
        ));
    }

    let baseline_value = mean(&baseline_values)?;
    let effect_size = effect_size(candidate.value, baseline_value, candidate.metric.kind);
    let p95 = candidate
        .p95
        .zip(mean(&baseline_p95_values).ok())
        .filter(|_| candidate.metric.kind == MetricKind::Latency);

    Ok(Some(MetricComparison {
        metric: candidate.metric,
        kind: finding_kind(candidate.metric.kind),
        candidate_value: candidate.value,
        baseline_value,
        effect_size,
        p95,
        approximate,
    }))
}

fn min_samples(kind: MetricKind) -> u64 {
    match kind {
        MetricKind::Infra => 1,
        _ => MIN_SAMPLES,
    }
}

fn metric_count(stats: &MetricStats) -> u64 {
    match *stats {
        MetricStats::Latency { count, .. }
        | MetricStats::Throughput { count, .. }
        | MetricStats::ErrorRate { count, .. }
        | MetricStats::Infra { count, .. } => count,
    }
}

fn metric_candidate(metric: &Metric) -> Result<Option<MetricCandidate<'_>>, AnalysisError> {
    // `MetricStats` is serde-untagged and the `Latency` variant has all-optional
    // fields, so an infra `{count, mean, max}` payload deserializes into `Latency`
    // (with `p50: None`) rather than `Infra`. Trust the explicit `kind` field and
    // pull the mean from whichever variant serde chose.
    if metric.kind == MetricKind::Infra {
        let value = match metric.stats {
            MetricStats::Infra { mean, .. } => Some(mean),
            MetricStats::Latency { mean, .. } => mean,
            _ => None,
        };
        let (Some(value), count) = (value, metric_count(&metric.stats)) else {
            return Ok(None);
        };
        if !value.is_finite() {
            return Err(AnalysisError::NonFiniteMetric(metric.name.clone()));
        }
        return Ok(Some(MetricCandidate {
            metric,
            value,
            count,
            p95: None,
        }));
    }

    let candidate = match metric.stats {
        MetricStats::Latency {
            count,
            p50: Some(value),
            p95,
            ..
        } => MetricCandidate {
            metric,
            value,
            count,
            p95,
        },
        MetricStats::Latency { p50: None, .. } => return Ok(None),
        MetricStats::Throughput { count, rate } => MetricCandidate {
            metric,
            value: rate,
            count,
            p95: None,
        },
        MetricStats::ErrorRate { count, rate } => MetricCandidate {
            metric,
            value: rate,
            count,
            p95: None,
        },
        MetricStats::Infra { count, mean, .. } => MetricCandidate {
            metric,
            value: mean,
            count,
            p95: None,
        },
    };

    if !candidate.value.is_finite() || candidate.p95.is_some_and(|value| !value.is_finite()) {
        return Err(AnalysisError::NonFiniteMetric(metric.name.clone()));
    }

    Ok(Some(candidate))
}

fn matching_metric<'a>(candidate: &Metric, run: &'a NormalizedRun) -> Option<&'a Metric> {
    run.metrics.iter().find(|metric| {
        metric.name == candidate.name
            && metric.kind == candidate.kind
            && metric.labels == candidate.labels
    })
}

fn is_regression(comparison: &MetricComparison<'_>) -> bool {
    has_practical_effect(comparison)
}

fn has_practical_effect(comparison: &MetricComparison<'_>) -> bool {
    if comparison.metric.kind == MetricKind::ErrorRate
        && comparison.baseline_value.abs() < f64::EPSILON
    {
        return comparison.candidate_value - comparison.baseline_value
            >= ERROR_RATE_ZERO_BASELINE_FLOOR;
    }

    // Infra direction varies per metric (GC up is bad, free memory up is good),
    // so any large move is worth surfacing for the narrator to judge.
    if comparison.metric.kind == MetricKind::Infra {
        return comparison.effect_size.abs() >= PRACTICAL_EFFECT_THRESHOLD;
    }

    comparison.effect_size >= PRACTICAL_EFFECT_THRESHOLD
}

/// A latency percentile is approximate once its run crossed the exact-sample
/// limit and switched to the streaming sketch. Throughput and error-rate values
/// are computed exactly from counts, so they are never approximate.
fn is_approximate(kind: MetricKind, count: u64) -> bool {
    kind == MetricKind::Latency && count as usize > LATENCY_EXACT_LIMIT
}

/// True when a sketch-derived effect lands within [`EFFECT_BAND`] of the regression
/// threshold, where sketch error could flip the pass/fail call.
fn near_threshold(comparison: &MetricComparison<'_>) -> bool {
    comparison.approximate
        && (comparison.effect_size - PRACTICAL_EFFECT_THRESHOLD).abs() <= EFFECT_BAND
}

fn finding_for_comparison(
    comparison: &MetricComparison<'_>,
    candidate: &NormalizedRun,
) -> AnalysisFinding {
    let endpoint = endpoint(&comparison.metric.labels);
    let metric_name = comparison.metric.name.clone();
    let title = match comparison.kind {
        FindingKind::Latency => format!("{metric_name} p50 regressed"),
        FindingKind::Throughput => format!("{metric_name} throughput regressed"),
        FindingKind::ErrorRate => format!("{metric_name} error rate regressed"),
        FindingKind::Infra => {
            let direction = if comparison.candidate_value >= comparison.baseline_value {
                "rose"
            } else {
                "dropped"
            };
            format!("{metric_name} {direction}")
        }
        FindingKind::Baseline => "baseline is incomplete".to_owned(),
    };

    AnalysisFinding {
        kind: comparison.kind,
        title,
        severity: severity_for(comparison.effect_size.abs()),
        metric_name: metric_name.clone(),
        candidate_value: comparison.candidate_value,
        baseline_value: comparison.baseline_value,
        effect_size: comparison.effect_size,
        p_value: None,
        reported: comparison
            .p95
            .map(|(candidate_value, baseline_value)| ReportedValue {
                name: "p95".to_owned(),
                candidate_value,
                baseline_value,
            }),
        evidence: vec![Evidence {
            metric_name,
            endpoint,
            window_start: candidate.started_at,
            window_end: candidate.ended_at,
            candidate_value: comparison.candidate_value,
            baseline_value: comparison.baseline_value,
            label: format!(
                "candidate {} vs baseline {}",
                comparison.candidate_value, comparison.baseline_value
            ),
        }],
    }
}

fn baseline_finding(
    metric_name: &str,
    title: &str,
    detail: &str,
    candidate: &NormalizedRun,
) -> AnalysisFinding {
    AnalysisFinding {
        kind: FindingKind::Baseline,
        title: title.to_owned(),
        severity: Severity::Low,
        metric_name: metric_name.to_owned(),
        candidate_value: 0.0,
        baseline_value: 0.0,
        effect_size: 0.0,
        p_value: None,
        reported: None,
        evidence: vec![Evidence {
            metric_name: metric_name.to_owned(),
            endpoint: None,
            window_start: candidate.started_at,
            window_end: candidate.ended_at,
            candidate_value: 0.0,
            baseline_value: 0.0,
            label: detail.to_owned(),
        }],
    }
}

fn inconclusive_output(
    guard: Guard,
    title: &str,
    detail: String,
    metric_name: &str,
) -> AnalysisOutput {
    AnalysisOutput {
        verdict: Verdict::Inconclusive,
        confidence: Confidence::Low,
        primary_metric: None,
        findings: vec![AnalysisFinding {
            kind: FindingKind::Baseline,
            title: title.to_owned(),
            severity: Severity::Low,
            metric_name: metric_name.to_owned(),
            candidate_value: 0.0,
            baseline_value: 0.0,
            effect_size: 0.0,
            p_value: None,
            reported: None,
            evidence: vec![Evidence {
                metric_name: metric_name.to_owned(),
                endpoint: None,
                window_start: 0,
                window_end: 0,
                candidate_value: 0.0,
                baseline_value: 0.0,
                label: detail,
            }],
        }],
        change_points: Vec::new(),
        correlations: Vec::new(),
        guard,
    }
}

fn effect_size(candidate: f64, baseline: f64, kind: MetricKind) -> f64 {
    if baseline.abs() < f64::EPSILON {
        return candidate - baseline;
    }

    match kind {
        MetricKind::Latency | MetricKind::ErrorRate | MetricKind::Infra => {
            (candidate - baseline) / baseline.abs()
        }
        MetricKind::Throughput => (baseline - candidate) / baseline.abs(),
    }
}

fn mean(values: &[f64]) -> Result<f64, AnalysisError> {
    if values.is_empty() {
        return Err(AnalysisError::InsufficientSamples("mean".to_owned()));
    }

    if values.iter().any(|value| !value.is_finite()) {
        return Err(AnalysisError::NonFiniteMetric("mean".to_owned()));
    }

    Ok(values.iter().sum::<f64>() / values.len() as f64)
}

fn stale_baseline(candidate: &NormalizedRun, baselines: &[NormalizedRun]) -> Option<String> {
    baselines
        .iter()
        .find(|baseline| {
            candidate
                .started_at
                .checked_sub(baseline.ended_at)
                .is_some_and(|age| age > MAX_BASELINE_AGE_MS)
        })
        .map(|baseline| baseline.run_id.clone())
}

fn points_for_metric<'a>(run: &'a NormalizedRun, metric_name: &str) -> Option<Cow<'a, [Point]>> {
    let metric_index = run
        .metrics
        .iter()
        .position(|metric| metric.name == metric_name)? as u64;
    points_for_metric_index(run, metric_index)
}

fn points_for_metric_index(run: &NormalizedRun, metric_index: u64) -> Option<Cow<'_, [Point]>> {
    let mut chunks = run
        .series
        .iter()
        .filter(|chunk| chunk.metric_index == metric_index)
        .map(|chunk| chunk.points.as_slice())
        .filter(|points| !points.is_empty());

    let first = chunks.next()?;

    if let Some(second) = chunks.next() {
        let mut points = Vec::with_capacity(first.len() + second.len());
        points.extend_from_slice(first);
        points.extend_from_slice(second);

        for chunk in chunks {
            points.extend_from_slice(chunk);
        }

        Some(Cow::Owned(points))
    } else {
        Some(Cow::Borrowed(first))
    }
}

fn correlations_for_metric(
    metric_name: &str,
    metric_points: &[Point],
    candidate: &NormalizedRun,
) -> Vec<crate::schema::Correlation> {
    candidate
        .metrics
        .iter()
        .enumerate()
        .filter(|(_, metric)| metric.kind == MetricKind::Infra)
        .filter_map(|(index, metric)| {
            points_for_metric_index(candidate, index as u64).and_then(|points| {
                correlation::correlate(metric_name, metric_points, &metric.name, &points)
                    .ok()
                    .flatten()
            })
        })
        .collect()
}

fn confidence_for(
    findings: &[AnalysisFinding],
    change_points: &[crate::schema::ChangePoint],
    correlations: &[crate::schema::Correlation],
) -> Confidence {
    if findings.is_empty() {
        return Confidence::High;
    }

    if !change_points.is_empty() || !correlations.is_empty() {
        Confidence::High
    } else {
        Confidence::Medium
    }
}

fn severity_for(effect_size: f64) -> Severity {
    if effect_size >= 1.0 {
        Severity::Critical
    } else if effect_size >= 0.5 {
        Severity::High
    } else if effect_size >= 0.2 {
        Severity::Medium
    } else {
        Severity::Low
    }
}

fn finding_kind(kind: MetricKind) -> FindingKind {
    match kind {
        MetricKind::Latency => FindingKind::Latency,
        MetricKind::Throughput => FindingKind::Throughput,
        MetricKind::ErrorRate => FindingKind::ErrorRate,
        MetricKind::Infra => FindingKind::Infra,
    }
}

fn endpoint(labels: &Labels) -> Option<String> {
    labels.endpoint.clone()
}

#[cfg(test)]
mod tests {
    use maple_ingest::{
        K6Adapter, LATENCY_EXACT_LIMIT, Labels, Metric, MetricKind, MetricStats, Point,
        PrometheusAdapter, RunSource, Series, SourceAdapter, SourceInput,
    };

    use super::{MAX_BASELINE_AGE_MS, analyze};
    use crate::{
        AnalysisError,
        schema::{AnalysisRequest, Confidence, FindingKind, NormalizedRun, Severity, Verdict},
    };

    const BASE_TIME: u64 = 1_779_876_000_000;
    const K6_FIXTURE: &[u8] = include_bytes!("../../ingest/fixtures/k6/quickpizza.jsonl");
    const PROMETHEUS_FIXTURE: &[u8] =
        include_bytes!("../../ingest/fixtures/prometheus/query-range.json");

    #[test]
    fn known_baseline_and_candidate_with_real_regression_fails()
    -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            Some(&[20.0, 21.0, 50.0, 52.0, 55.0, 58.0, 60.0, 62.0]),
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert_eq!(output.confidence, Confidence::High);
        assert_eq!(output.primary_metric.as_deref(), Some("http_req_duration"));
        assert_eq!(output.findings[0].kind, FindingKind::Latency);
        assert_eq!(output.findings[0].severity, Severity::High);
        assert!(output.findings[0].effect_size > 0.4);
        assert_eq!(output.findings[0].p_value, None);
        assert_eq!(
            output.findings[0]
                .reported
                .as_ref()
                .map(|value| value.name.as_str()),
            Some("p95")
        );
        assert!(!output.change_points.is_empty());
        assert!(!output.correlations.is_empty());
        Ok(())
    }

    #[test]
    fn practical_effect_regression_fails_without_significance()
    -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[134.0, 135.0, 136.0, 137.0, 138.0, 139.0],
            10.0,
            0.0,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(output.findings[0].effect_size >= 0.10);
        assert_eq!(output.findings[0].p_value, None);
        Ok(())
    }

    #[test]
    fn noisy_but_fine_input_passes() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[118.0, 122.0, 119.0, 123.0, 121.0, 120.0],
            9.8,
            0.01,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Passed);
        assert!(output.findings.is_empty());
        Ok(())
    }

    #[test]
    fn good_vs_good_input_passes() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 120.0, 120.0, 120.0, 120.0, 120.0],
            10.0,
            0.0,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Passed);
        assert_eq!(output.confidence, Confidence::High);
        Ok(())
    }

    #[test]
    fn insufficient_sample_size_is_inconclusive() -> Result<(), Box<dyn std::error::Error>> {
        let request = AnalysisRequest {
            baselines: vec![baseline_run("baseline_1", BASE_TIME, &[120.0], 10.0, 0.0)],
            candidate: candidate_run(
                "candidate",
                BASE_TIME + 60_000,
                &[200.0, 201.0],
                4.0,
                0.0,
                None,
            ),
        };

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Inconclusive);
        assert_eq!(output.findings[0].kind, FindingKind::Baseline);
        Ok(())
    }

    #[test]
    fn stale_baseline_is_inconclusive() -> Result<(), Box<dyn std::error::Error>> {
        let request = AnalysisRequest {
            baselines: vec![baseline_run(
                "old",
                BASE_TIME,
                &[120.0, 121.0, 119.0],
                10.0,
                0.0,
            )],
            candidate: candidate_run(
                "candidate",
                BASE_TIME + MAX_BASELINE_AGE_MS + 1_000_000,
                &[200.0, 201.0, 199.0],
                4.0,
                0.0,
                None,
            ),
        };

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Inconclusive);
        assert_eq!(output.findings[0].title, "stale baseline");
        Ok(())
    }

    #[test]
    fn latency_decides_on_p50_and_reports_p95() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[135.0, 136.0, 134.0, 133.0, 137.0, 260.0],
            8.0,
            0.0,
            None,
        ));

        let output = analyze(&request)?;
        let finding = output
            .findings
            .iter()
            .find(|finding| finding.kind == FindingKind::Latency)
            .ok_or("missing latency finding")?;

        assert!(finding.candidate_value < 140.0);
        assert!(
            finding
                .reported
                .as_ref()
                .is_some_and(|value| value.candidate_value > 225.0)
        );
        Ok(())
    }

    #[test]
    fn throughput_regression_fails() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 119.0, 118.0, 122.0, 120.0],
            6.0,
            0.0,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(
            output
                .findings
                .iter()
                .any(|finding| finding.kind == FindingKind::Throughput)
        );
        Ok(())
    }

    #[test]
    fn error_rate_regression_fails() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 119.0, 118.0, 122.0, 120.0],
            10.0,
            0.08,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(
            output
                .findings
                .iter()
                .any(|finding| finding.kind == FindingKind::ErrorRate)
        );
        Ok(())
    }

    #[test]
    fn cold_start_noise_does_not_trigger_regression() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[1_200.0, 119.0, 120.0, 121.0, 122.0, 120.0],
            10.0,
            0.0,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Passed);
        assert_eq!(output.confidence, Confidence::High);
        assert!(output.findings.is_empty());
        Ok(())
    }

    #[test]
    fn error_cluster_cites_metric_evidence() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 119.0, 118.0, 122.0, 120.0],
            10.0,
            0.08,
            None,
        ));

        let output = analyze(&request)?;
        let finding = output
            .findings
            .iter()
            .find(|finding| finding.kind == FindingKind::ErrorRate)
            .ok_or("missing error-rate finding")?;

        assert_eq!(finding.severity, Severity::Low);
        assert_eq!(finding.metric_name, "http_req_failed");
        assert_eq!(finding.evidence[0].metric_name, "http_req_failed");
        assert_eq!(finding.evidence[0].window_start, BASE_TIME + 60_000);
        assert!(finding.evidence[0].label.contains("candidate 0.08"));
        Ok(())
    }

    #[test]
    fn infra_metric_regression_fails() -> Result<(), Box<dyn std::error::Error>> {
        // A flat-latency run whose only movement is a memory metric rising 50%.
        // Baselines carry the same infra metric so the gate can compare means.
        let flat = &[120.0, 120.0, 120.0, 120.0, 120.0, 120.0];
        let request = AnalysisRequest {
            baselines: (0..3)
                .map(|index| {
                    candidate_run_with_infra_metric(
                        &format!("baseline_{index}"),
                        BASE_TIME + index as u64 * 1_000,
                        flat,
                        10.0,
                        0.0,
                        "jvm_memory_used_bytes",
                        &[100.0; 6],
                    )
                })
                .collect(),
            candidate: candidate_run_with_infra_metric(
                "candidate",
                BASE_TIME + 60_000,
                flat,
                10.0,
                0.0,
                "jvm_memory_used_bytes",
                &[150.0; 6],
            ),
        };

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        let finding = output
            .findings
            .iter()
            .find(|finding| finding.kind == FindingKind::Infra)
            .ok_or("expected an infra finding")?;
        assert_eq!(finding.metric_name, "jvm_memory_used_bytes");
        assert!((finding.effect_size - 0.5).abs() < 1e-9);
        assert_eq!(
            output.primary_metric.as_deref(),
            Some("jvm_memory_used_bytes")
        );
        Ok(())
    }

    #[test]
    fn infra_metric_survives_untagged_roundtrip() -> Result<(), Box<dyn std::error::Error>> {
        // An infra `{count, mean, max}` payload also fits the all-optional Latency
        // variant under serde-untagged. After a JSON round-trip the gate must still
        // treat it as infra (via `kind`), not silently skip it as p50-less latency.
        let metric = named_infra_metric("jvm_memory_used_bytes", &[150.0; 6]);
        let json = serde_json::to_string(&metric)?;
        let restored: Metric = serde_json::from_str(&json)?;

        let candidate = super::metric_candidate(&restored)?;
        assert!(
            candidate.is_some(),
            "infra metric was skipped after round-trip"
        );
        Ok(())
    }

    #[test]
    fn infra_metric_drop_is_flagged() -> Result<(), Box<dyn std::error::Error>> {
        // A 50% drop is a large change too; direction is left to the narrator.
        let flat = &[120.0, 120.0, 120.0, 120.0, 120.0, 120.0];
        let request = AnalysisRequest {
            baselines: (0..3)
                .map(|index| {
                    candidate_run_with_infra_metric(
                        &format!("baseline_{index}"),
                        BASE_TIME + index as u64 * 1_000,
                        flat,
                        10.0,
                        0.0,
                        "jvm_memory_used_bytes",
                        &[100.0; 6],
                    )
                })
                .collect(),
            candidate: candidate_run_with_infra_metric(
                "candidate",
                BASE_TIME + 60_000,
                flat,
                10.0,
                0.0,
                "jvm_memory_used_bytes",
                &[50.0; 6],
            ),
        };

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        let finding = output
            .findings
            .iter()
            .find(|finding| finding.kind == FindingKind::Infra)
            .ok_or("expected an infra finding")?;
        assert!(finding.title.contains("dropped"));
        Ok(())
    }

    #[test]
    fn infra_metric_within_threshold_passes() -> Result<(), Box<dyn std::error::Error>> {
        // A 5% move stays under the practical-effect threshold.
        let flat = &[120.0, 120.0, 120.0, 120.0, 120.0, 120.0];
        let request = AnalysisRequest {
            baselines: (0..3)
                .map(|index| {
                    candidate_run_with_infra_metric(
                        &format!("baseline_{index}"),
                        BASE_TIME + index as u64 * 1_000,
                        flat,
                        10.0,
                        0.0,
                        "jvm_memory_used_bytes",
                        &[100.0; 6],
                    )
                })
                .collect(),
            candidate: candidate_run_with_infra_metric(
                "candidate",
                BASE_TIME + 60_000,
                flat,
                10.0,
                0.0,
                "jvm_memory_used_bytes",
                &[105.0; 6],
            ),
        };

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Passed);
        assert!(
            output
                .findings
                .iter()
                .all(|finding| finding.kind != FindingKind::Infra)
        );
        Ok(())
    }

    #[test]
    fn db_latency_spike_correlates_without_causal_language()
    -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run_with_infra_metric(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            "jdbc_connections_active",
            &[1.0, 1.0, 6.0, 7.0, 8.0, 9.0, 9.0, 10.0],
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(output.correlations.iter().any(|correlation| {
            correlation.related_metric_name == "jdbc_connections_active"
                && correlation.label.contains("correlates")
                && !correlation.label.contains("caused")
        }));
        Ok(())
    }

    #[test]
    fn memory_pressure_appears_as_correlated_evidence() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run_with_infra_metric(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            "jvm_memory_used_bytes",
            &[
                73_400_320.0,
                74_448_896.0,
                88_118_912.0,
                90_934_656.0,
                95_934_656.0,
                99_934_656.0,
                103_934_656.0,
                108_934_656.0,
            ],
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(
            output
                .correlations
                .iter()
                .any(|correlation| { correlation.related_metric_name == "jvm_memory_used_bytes" })
        );
        Ok(())
    }

    #[test]
    fn cpu_pressure_appears_as_correlated_evidence() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            Some(&[20.0, 21.0, 50.0, 52.0, 55.0, 58.0, 60.0, 62.0]),
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(
            output.correlations.iter().any(|correlation| {
                correlation.related_metric_name == "process_cpu_seconds_total"
            })
        );
        Ok(())
    }

    #[test]
    fn missing_prometheus_degrades_to_k6_only_verdict() -> Result<(), Box<dyn std::error::Error>> {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            None,
        ));

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert_eq!(output.confidence, Confidence::High);
        assert!(output.primary_metric.is_some());
        assert!(output.correlations.is_empty());
        Ok(())
    }

    #[test]
    fn partial_k6_returns_bounded_inconclusive_verdict() -> Result<(), Box<dyn std::error::Error>> {
        let request = AnalysisRequest {
            baselines: vec![baseline_run("baseline_1", BASE_TIME, &[120.0], 10.0, 0.0)],
            candidate: candidate_run(
                "candidate",
                BASE_TIME + 60_000,
                &[200.0, 201.0],
                4.0,
                0.0,
                None,
            ),
        };

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Inconclusive);
        assert_eq!(output.confidence, Confidence::Low);
        assert!(output.findings.len() <= 3);
        assert!(
            output
                .findings
                .iter()
                .all(|finding| finding.kind == FindingKind::Baseline)
        );
        Ok(())
    }

    #[test]
    fn sparse_series_does_not_panic_or_fabricate_evidence() -> Result<(), Box<dyn std::error::Error>>
    {
        let mut candidate = candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0],
            8.0,
            0.0,
            None,
        );
        candidate.series.clear();
        let request = request_with_candidate(candidate);

        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(output.change_points.is_empty());
        assert!(output.correlations.is_empty());
        assert!(!output.findings[0].evidence.is_empty());
        Ok(())
    }

    #[test]
    fn missing_baseline_returns_error() {
        let request = AnalysisRequest {
            baselines: Vec::new(),
            candidate: candidate_run(
                "candidate",
                BASE_TIME,
                &[120.0, 121.0, 119.0],
                10.0,
                0.0,
                None,
            ),
        };

        assert_eq!(analyze(&request), Err(AnalysisError::NotEnoughBaseline));
    }

    #[test]
    fn serialized_analysis_output_uses_api_contract_shape() -> Result<(), Box<dyn std::error::Error>>
    {
        let request = request_with_candidate(candidate_run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
            Some(&[20.0, 21.0, 50.0, 52.0, 55.0, 58.0, 60.0, 62.0]),
        ));
        let output = analyze(&request)?;
        let value = serde_json::to_value(output)?;

        assert_eq!(value["verdict"], "failed");
        assert_eq!(value["confidence"], "high");
        assert_eq!(value["primaryMetric"], "http_req_duration");
        assert!(value["guard"]["practicalEffect"].is_number());
        assert!(value["findings"][0]["evidence"][0]["windowStart"].is_number());
        assert!(value["changePoints"][0]["metricName"].is_string());
        assert!(value["correlations"][0]["relatedMetricName"].is_string());
        Ok(())
    }

    #[test]
    fn ingest_fixture_output_feeds_analysis_contract() -> Result<(), Box<dyn std::error::Error>> {
        let ingest = K6Adapter.parse(SourceInput {
            bytes: K6_FIXTURE,
            name: "quickpizza.jsonl",
        })?;
        let infra = PrometheusAdapter.parse(SourceInput {
            bytes: PROMETHEUS_FIXTURE,
            name: "query-range.json",
        })?;
        let candidate = NormalizedRun {
            run_id: "candidate".to_owned(),
            source: ingest.run.source,
            started_at: ingest.run.started_at,
            ended_at: ingest.run.ended_at,
            metrics: ingest.metrics.into_iter().chain(infra.metrics).collect(),
            series: ingest.series.into_iter().chain(infra.series).collect(),
        };
        let baseline = baseline_run(
            "baseline_1",
            candidate.started_at.saturating_sub(60_000),
            &[120.0, 124.0, 141.0, 150.0, 151.0],
            1.5,
            0.0,
        );
        let output = analyze(&AnalysisRequest {
            baselines: vec![
                baseline.clone(),
                baseline_run(
                    "baseline_2",
                    baseline.started_at + 1_000,
                    &[118.0, 125.0, 140.0, 151.0, 153.0],
                    1.45,
                    0.0,
                ),
                baseline_run(
                    "baseline_3",
                    baseline.started_at + 2_000,
                    &[119.0, 126.0, 142.0, 152.0, 154.0],
                    1.4,
                    0.0,
                ),
            ],
            candidate,
        })?;

        assert_eq!(output.verdict, Verdict::Failed);
        assert!(output.primary_metric.is_some());
        Ok(())
    }

    #[test]
    fn approximate_latency_above_band_fails() -> Result<(), Box<dyn std::error::Error>> {
        // Effect ~0.20, well above threshold + band: a clear regression.
        let request = large_latency_request(120.0, 100.0);
        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Failed);
        Ok(())
    }

    #[test]
    fn approximate_latency_below_band_passes() -> Result<(), Box<dyn std::error::Error>> {
        // Effect ~0.05, below threshold - band: clearly not a regression.
        let request = large_latency_request(105.0, 100.0);
        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Passed);
        Ok(())
    }

    #[test]
    fn approximate_latency_inside_band_is_inconclusive() -> Result<(), Box<dyn std::error::Error>> {
        // Effect ~0.10, on the threshold and inside the sketch error band: the
        // approximation could flip the call, so the verdict must be inconclusive.
        let request = large_latency_request(110.0, 100.0);
        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Inconclusive);
        Ok(())
    }

    #[test]
    fn approximate_baseline_inside_band_is_inconclusive() -> Result<(), Box<dyn std::error::Error>>
    {
        let candidate = candidate_run(
            "candidate",
            BASE_TIME + 10_000,
            &[110.0; 6],
            10.0,
            0.0,
            None,
        );
        let request = AnalysisRequest {
            baselines: (0..3)
                .map(|index| {
                    large_latency_run(
                        &format!("baseline_{index}"),
                        BASE_TIME + index as u64 * 1_000,
                        100.0,
                    )
                })
                .collect(),
            candidate,
        };
        let output = analyze(&request)?;

        assert_eq!(output.verdict, Verdict::Inconclusive);
        Ok(())
    }

    #[test]
    fn exact_latency_inside_band_still_decides() -> Result<(), Box<dyn std::error::Error>> {
        // The same on-threshold effect from a small (exact) run is trusted: the
        // band applies only to approximate, sketch-derived percentiles.
        let candidate = candidate_run("candidate", BASE_TIME, &[132.2; 6], 10.0, 0.0, None);
        let output = analyze(&request_with_candidate(candidate))?;

        assert_eq!(output.verdict, Verdict::Failed);
        Ok(())
    }

    /// Builds a request whose candidate latency run reports a large sample count,
    /// forcing the gate's approximate path, at the given candidate vs baseline p50.
    fn large_latency_request(candidate_p50: f64, baseline_p50: f64) -> AnalysisRequest {
        AnalysisRequest {
            baselines: (0..3)
                .map(|index| {
                    large_latency_run(
                        &format!("baseline_{index}"),
                        BASE_TIME + index as u64 * 1_000,
                        baseline_p50,
                    )
                })
                .collect(),
            candidate: large_latency_run("candidate", BASE_TIME + 10_000, candidate_p50),
        }
    }

    /// A latency run whose count exceeds the exact-sample limit, so the gate treats
    /// its percentiles as approximate. Throughput and error rate are held flat so
    /// only latency drives the verdict.
    fn large_latency_run(run_id: &str, started_at: u64, p50: f64) -> NormalizedRun {
        let count = LATENCY_EXACT_LIMIT as u64 + 1;

        NormalizedRun {
            run_id: run_id.to_owned(),
            source: RunSource::K6,
            started_at,
            ended_at: started_at + count * 1_000,
            metrics: vec![
                Metric {
                    name: "http_req_duration".to_owned(),
                    kind: MetricKind::Latency,
                    unit: "ms".to_owned(),
                    labels: Labels::default(),
                    stats: MetricStats::Latency {
                        count,
                        p50: Some(p50),
                        p95: Some(p50),
                        p99: Some(p50),
                        mean: Some(p50),
                    },
                },
                throughput_metric(count, 10.0),
                error_rate_metric(count, 0.0),
            ],
            series: Vec::new(),
        }
    }

    fn request_with_candidate(candidate: NormalizedRun) -> AnalysisRequest {
        AnalysisRequest {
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
            candidate,
        }
    }

    fn baseline_run(
        run_id: &str,
        started_at: u64,
        latencies: &[f64],
        throughput: f64,
        error_rate: f64,
    ) -> NormalizedRun {
        candidate_run(run_id, started_at, latencies, throughput, error_rate, None)
    }

    fn candidate_run(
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

    fn candidate_run_with_infra_metric(
        run_id: &str,
        started_at: u64,
        latencies: &[f64],
        throughput: f64,
        error_rate: f64,
        infra_name: &str,
        infra: &[f64],
    ) -> NormalizedRun {
        let mut run = candidate_run(run_id, started_at, latencies, throughput, error_rate, None);
        run.metrics.push(named_infra_metric(infra_name, infra));
        run.series.push(Series {
            metric_index: 3,
            index: 0,
            points: points(started_at, infra),
        });
        run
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
        named_infra_metric("process_cpu_seconds_total", values)
    }

    fn named_infra_metric(name: &str, values: &[f64]) -> Metric {
        Metric {
            name: name.to_owned(),
            kind: MetricKind::Infra,
            unit: if name.ends_with("_bytes") {
                "bytes".to_owned()
            } else {
                "count".to_owned()
            },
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
        crate::stats::percentile(values, percentile)
            .ok()
            .map(|statistic| statistic.value)
    }
}
