//! Adapter contract tests.

use std::fs;
use std::path::{Path, PathBuf};

use maple_ingest::{
    ExtractKind, GatlingAdapter, IngestError, JmeterAdapter, K6Adapter, LATENCY_EXACT_LIMIT,
    LATENCY_RELATIVE_ERROR, MetricKind, MetricStats, OtlpAdapter, PrometheusAdapter, RunSource,
    SourceAdapter, SourceInput, detect_source, parse_source_streaming,
};

const K6_FIXTURE: &[u8] = include_bytes!("../fixtures/k6/quickpizza.jsonl");
const K6_MALFORMED: &[u8] = include_bytes!("../fixtures/k6/malformed.jsonl");
const PROMETHEUS_FIXTURE: &[u8] = include_bytes!("../fixtures/prometheus/query-range.json");
const JMETER_FUTURE: &[u8] = include_bytes!("../fixtures/jmeter/future.csv");
const GATLING_FUTURE: &[u8] = include_bytes!("../fixtures/gatling/future.log");
const OTLP_FUTURE: &[u8] = include_bytes!("../fixtures/otlp/future.json");
const CAPTURED_K6_BASELINE: &[u8] = include_bytes!("../fixtures/captured/k6-baseline.jsonl");
const CAPTURED_K6_REGRESSION: &[u8] = include_bytes!("../fixtures/captured/k6-regression.jsonl");
const CAPTURED_PROMETHEUS_BASELINE: &[u8] =
    include_bytes!("../fixtures/captured/prometheus-baseline.json");
const CAPTURED_PROMETHEUS_REGRESSION: &[u8] =
    include_bytes!("../fixtures/captured/prometheus-regression.json");
const INVENTORY: &[(&str, FixtureStatus)] = &[
    ("README.md", FixtureStatus::Documented),
    ("captured/README.md", FixtureStatus::Documented),
    ("captured/k6-baseline.jsonl", FixtureStatus::Covered),
    ("captured/k6-regression.jsonl", FixtureStatus::Covered),
    ("captured/prometheus-baseline.json", FixtureStatus::Covered),
    (
        "captured/prometheus-regression.json",
        FixtureStatus::Covered,
    ),
    ("gatling/future.log", FixtureStatus::Unsupported),
    ("jmeter/default.csv", FixtureStatus::Unsupported),
    ("jmeter/future.csv", FixtureStatus::Unsupported),
    ("k6/malformed.jsonl", FixtureStatus::Covered),
    ("k6/quickpizza.jsonl", FixtureStatus::Covered),
    ("otlp/future.json", FixtureStatus::Unsupported),
    ("prometheus/query-range.json", FixtureStatus::Covered),
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum FixtureStatus {
    Covered,
    Documented,
    Unsupported,
}

type PrometheusLabels<'a> = &'a [(&'a str, &'a str)];
type PrometheusSamples<'a> = &'a [(f64, &'a str)];
type PrometheusFixture<'a> = (&'a str, PrometheusLabels<'a>, PrometheusSamples<'a>);

#[test]
fn k6_fixture_creates_run_metrics_series_and_extracts() -> Result<(), IngestError> {
    let output = K6Adapter.parse(SourceInput {
        bytes: K6_FIXTURE,
        name: "quickpizza.jsonl",
    })?;

    assert_eq!(output.run.source, RunSource::K6);
    assert_eq!(output.run.name, "quickpizza.jsonl");
    assert_eq!(output.run.started_at, 1_779_876_000_000);
    assert_eq!(output.run.ended_at, 1_779_876_004_000);
    assert_eq!(output.run.summary.duration_ms, 4_000);
    assert_eq!(output.run.summary.request_count, 5);
    assert_eq!(output.run.summary.error_rate, 0.2);
    assert_close(output.run.summary.p95, 573.22);

    assert_eq!(output.metrics.len(), 3);
    assert_eq!(output.metrics[0].name, "http_req_duration");
    assert_eq!(output.metrics[0].kind, MetricKind::Latency);
    assert_eq!(output.metrics[0].unit, "ms");
    match &output.metrics[0].stats {
        MetricStats::Latency {
            count: 5,
            p50: Some(141.2),
            p95,
            p99,
            mean: Some(283.3),
        } => {
            assert_close(*p95, 573.22);
            assert_close(*p99, 603.684);
        }
        _ => {
            return Err(IngestError::InvalidArtifact(
                "expected latency stats".to_owned(),
            ));
        }
    }
    assert_eq!(output.metrics[1].kind, MetricKind::Throughput);
    assert_eq!(
        output.metrics[2].stats,
        MetricStats::ErrorRate {
            count: 5,
            rate: 0.2,
        }
    );
    assert_eq!(output.series.len(), 3);
    assert_eq!(output.series[0].metric_index, 0);
    assert_eq!(output.series[0].points.len(), 5);
    assert!(output.series[2].points.iter().any(|point| point.v == 1.0));
    assert!(output.extracts.len() >= 4);
    assert!(output.extracts.iter().any(
        |extract| extract.kind == ExtractKind::Log && extract.text.contains("POST /api/pizza")
    ));

    Ok(())
}

fn assert_close(actual: Option<f64>, expected: f64) {
    assert!(actual.is_some_and(|value| (value - expected).abs() < 0.000_001));
}

#[test]
fn malformed_k6_fixture_returns_typed_parse_error() {
    let result = K6Adapter.parse(SourceInput {
        bytes: K6_MALFORMED,
        name: "malformed.jsonl",
    });

    assert!(matches!(
        result,
        Err(IngestError::ParseError {
            source_kind: RunSource::K6,
            ..
        })
    ));
}

#[test]
fn k6_edge_cases_are_deterministic() -> Result<(), IngestError> {
    let healthy = K6Adapter.parse(SourceInput {
        bytes: k6_fixture(
            &[
                ("2026-05-27T10:00:00Z", 120.0, "GET", "200", "GET /owners"),
                (
                    "2026-05-27T10:00:01Z",
                    140.0,
                    "GET",
                    "200",
                    "GET /owners/{id}",
                ),
                ("2026-05-27T10:00:02Z", 180.0, "POST", "201", "POST /visits"),
                (
                    "2026-05-27T10:00:03Z",
                    170.0,
                    "GET",
                    "200",
                    "GET /api/search",
                ),
            ],
            &[("checks", "rate", "default")],
        )
        .as_bytes(),
        name: "healthy.jsonl",
    })?;
    assert_eq!(healthy.run.summary.request_count, 4);
    assert_eq!(healthy.run.summary.error_rate, 0.0);
    assert_eq!(healthy.metrics[1].kind, MetricKind::Throughput);

    let error_spike = K6Adapter.parse(SourceInput {
        bytes: k6_fixture(
            &[
                ("2026-05-27T10:00:00Z", 120.0, "GET", "200", "GET /owners"),
                ("2026-05-27T10:00:01Z", 610.0, "GET", "500", "GET /owners"),
                ("2026-05-27T10:00:02Z", 620.0, "GET", "502", "GET /owners"),
                ("2026-05-27T10:00:03Z", 130.0, "GET", "200", "GET /owners"),
            ],
            &[("http_req_blocked", "trend", "time")],
        )
        .as_bytes(),
        name: "error-spike.jsonl",
    })?;
    assert_eq!(error_spike.run.summary.error_rate, 0.5);
    assert_eq!(
        error_spike.metrics[2].stats,
        MetricStats::ErrorRate {
            count: 4,
            rate: 0.5
        }
    );
    assert!(error_spike.extracts.iter().any(|extract| {
        extract.kind == ExtractKind::Log
            && extract.text.contains("status `500`")
            && extract.text.contains("GET /owners")
    }));

    let out_of_order = K6Adapter.parse(SourceInput {
        bytes: k6_fixture(
            &[
                ("2026-05-27T10:00:03Z", 160.0, "GET", "200", "GET /owners"),
                ("2026-05-27T10:00:01Z", 150.0, "GET", "200", "GET /owners"),
                ("2026-05-27T10:00:02Z", 155.0, "GET", "200", "GET /owners"),
            ],
            &[],
        )
        .as_bytes(),
        name: "out-of-order.jsonl",
    })?;
    assert_eq!(out_of_order.run.started_at, 1_779_876_001_000);
    assert_eq!(out_of_order.run.ended_at, 1_779_876_003_000);

    let cold_start = K6Adapter.parse(SourceInput {
        bytes: k6_fixture(
            &[
                ("2026-05-27T10:00:00Z", 1_200.0, "GET", "200", "GET /owners"),
                ("2026-05-27T10:00:01Z", 130.0, "GET", "200", "GET /owners"),
                ("2026-05-27T10:00:02Z", 128.0, "GET", "200", "GET /owners"),
                ("2026-05-27T10:00:03Z", 126.0, "GET", "200", "GET /owners"),
            ],
            &[("jvm_gc_pause_seconds", "trend", "time")],
        )
        .as_bytes(),
        name: "cold-start.jsonl",
    })?;
    assert!(
        cold_start
            .run
            .summary
            .p95
            .is_some_and(|value| value > 1_000.0)
    );
    assert!(
        cold_start
            .extracts
            .iter()
            .any(|extract| extract.path.as_deref() == Some("jvm_gc_pause_seconds"))
    );

    Ok(())
}

#[test]
fn k6_bad_inputs_return_typed_errors() {
    assert!(matches!(
        K6Adapter.parse(SourceInput {
            bytes: b"{\"type\":\"Point\",\"metric\":\"http_req_duration\",\"data\":{\"time\":\"not-a-time\",\"value\":10}}",
            name: "bad-time.jsonl",
        }),
        Err(IngestError::ParseError {
            source_kind: RunSource::K6,
            ..
        })
    ));
    assert!(matches!(
        K6Adapter.parse(SourceInput {
            bytes: b"{\"type\":\"Point\",\"metric\":\"http_req_duration\",\"data\":{\"value\":10}}",
            name: "missing-time.jsonl",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::K6,
            ..
        })
    ));
    assert!(matches!(
        K6Adapter.parse(SourceInput {
            bytes: b"{\"type\":\"Point\",\"metric\":\"http_req_duration\",\"data\":{\"time\":\"2026-05-27T10:00:00Z\",\"value\":\"slow\"}}",
            name: "wrong-type.jsonl",
        }),
        Err(IngestError::ParseError {
            source_kind: RunSource::K6,
            ..
        })
    ));
    assert!(matches!(
        K6Adapter.parse(SourceInput {
            bytes: b"{\"type\":\"Metric\",\"metric\":\"custom_counter\",\"data\":{\"type\":\"counter\",\"contains\":\"default\"}}\n{\"type\":\"Point\",\"metric\":\"custom_counter\",\"data\":{\"time\":\"2026-05-27T10:00:00Z\",\"value\":1}}",
            name: "unknown-only.jsonl",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::K6,
            ..
        })
    ));
}

#[test]
fn k6_failure_metric_drives_error_rate_without_status() -> Result<(), IngestError> {
    let fixture = [
        r#"{"type":"Point","data":{"time":"2026-05-27T10:00:00Z","value":100,"tags":{"name":"GET /api/tools"}},"metric":"http_req_duration"}"#,
        r#"{"type":"Point","data":{"time":"2026-05-27T10:00:01Z","value":110,"tags":{"name":"GET /api/tools"}},"metric":"http_req_duration"}"#,
        r#"{"type":"Point","data":{"time":"2026-05-27T10:00:00Z","value":0},"metric":"http_req_failed"}"#,
        r#"{"type":"Point","data":{"time":"2026-05-27T10:00:01Z","value":1},"metric":"http_req_failed"}"#,
    ]
    .join("\n");
    let output = K6Adapter.parse(SourceInput {
        bytes: fixture.as_bytes(),
        name: "failed-without-status.jsonl",
    })?;

    assert_eq!(output.run.summary.error_rate, 0.5);
    assert_eq!(
        output.metrics[2].stats,
        MetricStats::ErrorRate {
            count: 2,
            rate: 0.5,
        }
    );

    Ok(())
}

#[test]
fn k6_rejects_invalid_latency_values() {
    assert!(matches!(
        K6Adapter.parse(SourceInput {
            bytes: b"{\"type\":\"Point\",\"metric\":\"http_req_duration\",\"data\":{\"time\":\"2026-05-27T10:00:00Z\",\"value\":-1}}",
            name: "negative-latency.jsonl",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::K6,
            ..
        })
    ));
}

#[test]
fn prometheus_query_range_fixture_creates_infra_metrics() -> Result<(), IngestError> {
    let output = PrometheusAdapter.parse(SourceInput {
        bytes: PROMETHEUS_FIXTURE,
        name: "query-range.json",
    })?;

    assert_eq!(output.run.source, RunSource::Prometheus);
    assert_eq!(output.run.started_at, 1_779_876_000_000);
    assert_eq!(output.run.ended_at, 1_779_876_045_000);
    assert_eq!(output.run.summary.duration_ms, 45_000);
    assert_eq!(output.run.summary.request_count, 0);
    assert_eq!(output.metrics.len(), 2);
    assert_eq!(output.series.len(), 2);
    assert_eq!(output.series[0].points.len(), 4);
    assert!(
        output
            .metrics
            .iter()
            .all(|metric| metric.kind == MetricKind::Infra)
    );
    assert_eq!(
        output.metrics[0].labels.service.as_deref(),
        Some("petclinic")
    );
    assert_eq!(
        output.metrics[0].labels.host.as_deref(),
        Some("localhost:8080")
    );
    assert_eq!(output.metrics[1].unit, "bytes");

    Ok(())
}

#[test]
fn prometheus_edge_cases_are_deterministic() -> Result<(), IngestError> {
    let output = PrometheusAdapter.parse(SourceInput {
        bytes: prometheus_fixture(&[
            (
                "process_cpu_seconds_total",
                &[("job", "petclinic"), ("instance", "app:8080")],
                &[(1_779_876_000.0, "0.71"), (1_779_876_015.0, "0.92")],
            ),
            (
                "jvm_memory_used_bytes",
                &[
                    ("job", "petclinic"),
                    ("instance", "app:8080"),
                    ("area", "heap"),
                ],
                &[(1_779_876_000.0, "73400320"), (1_779_876_015.0, "93400320")],
            ),
            (
                "jdbc_connections_active",
                &[("job", "petclinic"), ("instance", "app:8080")],
                &[(1_779_876_000.0, "7"), (1_779_876_015.0, "12")],
            ),
            (
                "hikaricp_connections_pending",
                &[("job", "petclinic"), ("instance", "app:8080")],
                &[(1_779_876_000.0, "1"), (1_779_876_015.0, "8")],
            ),
            (
                "http_server_requests_seconds_count",
                &[
                    ("job", "petclinic"),
                    ("instance", "app:8080"),
                    ("uri", "/owners"),
                ],
                &[(1_779_876_000.0, "100"), (1_779_876_015.0, "240")],
            ),
            (
                "http_server_requests_seconds_sum",
                &[
                    ("job", "petclinic"),
                    ("instance", "app:8080"),
                    ("uri", "/owners"),
                ],
                &[(1_779_876_000.0, "4.2"), (1_779_876_015.0, "14.8")],
            ),
        ])
        .as_bytes(),
        name: "pressure.json",
    })?;

    assert_eq!(output.metrics.len(), 6);
    assert!(
        output
            .metrics
            .iter()
            .any(|metric| metric.name == "process_cpu_seconds_total" && metric.unit == "percent")
    );
    assert!(
        output
            .metrics
            .iter()
            .any(|metric| metric.name == "jvm_memory_used_bytes" && metric.unit == "bytes")
    );
    assert!(output.metrics.iter().any(|metric| {
        metric.name == "jdbc_connections_active"
            && metric
                .labels
                .service
                .as_ref()
                .is_some_and(|service| service == "petclinic")
    }));
    assert!(
        output
            .metrics
            .iter()
            .any(|metric| metric.name == "hikaricp_connections_pending")
    );
    assert!(output.metrics.iter().any(|metric| {
        metric.name == "http_server_requests_seconds_count"
            && metric
                .labels
                .extra
                .as_ref()
                .and_then(|extra| extra.get("uri"))
                .is_some_and(|uri| uri == "/owners")
    }));

    let sparse = PrometheusAdapter.parse(SourceInput {
        bytes: prometheus_fixture(&[(
            "jvm_gc_pause_seconds_count",
            &[("job", "petclinic"), ("instance", "app:8080")],
            &[(1_779_876_000.0, "1")],
        )])
        .as_bytes(),
        name: "sparse.json",
    })?;
    assert_eq!(sparse.run.started_at, sparse.run.ended_at);
    assert_eq!(sparse.series[0].points.len(), 1);

    Ok(())
}

#[test]
fn prometheus_bad_inputs_return_typed_errors() {
    assert!(matches!(
        PrometheusAdapter.parse(SourceInput {
            bytes: br#"{"status":"success","data":{"resultType":"matrix","result":[]}}"#,
            name: "empty.json",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            ..
        })
    ));
    assert!(matches!(
        PrometheusAdapter.parse(SourceInput {
            bytes: br#"{"status":"error","data":{"resultType":"matrix","result":[]}}"#,
            name: "error.json",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            ..
        })
    ));
    assert!(matches!(
        PrometheusAdapter.parse(SourceInput {
            bytes: br#"{"status":"success","data":{"resultType":"matrix","result":[{"metric":{"__name__":"cpu"},"values":[[1779876000]]}]}}"#,
            name: "bad-tuple.json",
        }),
        Err(IngestError::ParseError {
            source_kind: RunSource::Prometheus,
            ..
        })
    ));
    assert!(matches!(
        PrometheusAdapter.parse(SourceInput {
            bytes: br#"{"status":"success","data":{"resultType":"matrix","result":[{"metric":{"__name__":"cpu"},"values":[[1779876000,"not-a-number"]]}]}}"#,
            name: "non-number.json",
        }),
        Err(IngestError::ParseError {
            source_kind: RunSource::Prometheus,
            ..
        })
    ));
    assert!(matches!(
        PrometheusAdapter.parse(SourceInput {
            bytes: br#"{"status":"success","data":{"resultType":"matrix","result":[{"metric":{"__name__":"cpu"},"values":[[-1,"1"]]}]}}"#,
            name: "negative-timestamp.json",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            ..
        })
    ));
    assert!(matches!(
        PrometheusAdapter.parse(SourceInput {
            bytes: br#"{"status":"success","data":{"resultType":"matrix","result":[{"metric":{"__name__":"cpu"},"values":[[1779876000,"NaN"]]}]}}"#,
            name: "nan-sample.json",
        }),
        Err(IngestError::SchemaError {
            source_kind: RunSource::Prometheus,
            ..
        })
    ));

    let unnamed = PrometheusAdapter.parse(SourceInput {
        bytes: br#"{"status":"success","data":{"resultType":"matrix","result":[{"metric":{"job":"petclinic","instance":"app:8080"},"values":[[1779876000,"1"]]}]}}"#,
        name: "unnamed.json",
    });
    assert!(unnamed.is_ok_and(|output| output.metrics[0].name == "prometheus_metric"));
}

#[test]
fn prometheus_accepts_result_before_result_type() -> Result<(), IngestError> {
    let output = PrometheusAdapter.parse(SourceInput {
        bytes: br#"{"status":"success","data":{"result":[{"metric":{"__name__":"cpu"},"values":[[1779876000,"1"]]}],"resultType":"matrix"}}"#,
        name: "result-first.json",
    })?;

    assert_eq!(output.metrics[0].name, "cpu");
    Ok(())
}

#[test]
fn captured_budget_should_stay_bounded() -> Result<(), Box<dyn std::error::Error>> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures/captured");
    let files = collect_files(&root)?;
    let mut total = 0u64;
    let mut largest = 0u64;

    for file in files {
        let size = fs::metadata(file)?.len();
        total += size;
        largest = largest.max(size);
    }

    println!("captured bytes: total={total}, largest={largest}");
    assert!((5 * 1024 * 1024..=25 * 1024 * 1024).contains(&total));
    assert!(largest <= 5 * 1024 * 1024);

    let baseline = K6Adapter.parse(SourceInput {
        bytes: CAPTURED_K6_BASELINE,
        name: "k6-baseline.jsonl",
    })?;
    let regression = K6Adapter.parse(SourceInput {
        bytes: CAPTURED_K6_REGRESSION,
        name: "k6-regression.jsonl",
    })?;
    assert_eq!(baseline.run.source, RunSource::K6);
    assert_eq!(regression.run.source, RunSource::K6);
    assert!(baseline.run.summary.request_count >= 1_000);
    assert!(regression.run.summary.request_count >= 1_000);

    let baseline = PrometheusAdapter.parse(SourceInput {
        bytes: CAPTURED_PROMETHEUS_BASELINE,
        name: "prometheus-baseline.json",
    })?;
    let regression = PrometheusAdapter.parse(SourceInput {
        bytes: CAPTURED_PROMETHEUS_REGRESSION,
        name: "prometheus-regression.json",
    })?;
    assert_eq!(baseline.run.source, RunSource::Prometheus);
    assert_eq!(regression.run.source, RunSource::Prometheus);
    assert!(!baseline.metrics.is_empty());
    assert!(!regression.metrics.is_empty());

    Ok(())
}

#[test]
fn scaffold_adapters_fail_with_typed_errors() {
    assert_eq!(
        JmeterAdapter.parse(SourceInput {
            bytes: JMETER_FUTURE,
            name: "future.csv",
        }),
        Err(IngestError::NotImplemented(RunSource::Jmeter))
    );
    assert_eq!(
        GatlingAdapter.parse(SourceInput {
            bytes: GATLING_FUTURE,
            name: "future.log",
        }),
        Err(IngestError::NotImplemented(RunSource::Gatling))
    );
    assert_eq!(
        OtlpAdapter.parse(SourceInput {
            bytes: OTLP_FUTURE,
            name: "future.json",
        }),
        Err(IngestError::NotImplemented(RunSource::Otlp))
    );
}

#[test]
fn streaming_scaffold_adapters_fail_before_reading() {
    let bytes = std::io::Cursor::new(Vec::<u8>::new());

    assert_eq!(
        parse_source_streaming(RunSource::Jmeter, bytes, "future.csv"),
        Err(IngestError::NotImplemented(RunSource::Jmeter))
    );
}

#[test]
fn detect_source_classifies_supported_fixtures() {
    assert_eq!(detect_source(K6_FIXTURE), Some(RunSource::K6));
    assert_eq!(
        detect_source(PROMETHEUS_FIXTURE),
        Some(RunSource::Prometheus)
    );
}

#[test]
fn detect_source_works_on_a_truncated_head() {
    let head = &PROMETHEUS_FIXTURE[..PROMETHEUS_FIXTURE.len().min(256)];
    assert_eq!(detect_source(head), Some(RunSource::Prometheus));

    let line_end = K6_FIXTURE.iter().position(|&b| b == b'\n').unwrap_or(0) + 1;
    assert_eq!(detect_source(&K6_FIXTURE[..line_end]), Some(RunSource::K6));
}

#[test]
fn detect_source_rejects_unknown_and_invalid_bytes() {
    assert_eq!(detect_source(JMETER_FUTURE), None);
    assert_eq!(detect_source(b"not json at all"), None);
    assert_eq!(detect_source(&[0xff, 0xfe]), None);
}

fn collect_files(root: &Path) -> Result<Vec<PathBuf>, std::io::Error> {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];

    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(dir)? {
            let path = entry?.path();
            if path.is_dir() {
                stack.push(path);
            } else {
                files.push(path);
            }
        }
    }

    Ok(files)
}

#[test]
fn extract_and_series_bounds_are_enforced() -> Result<(), IngestError> {
    let mut lines = vec![
        r#"{"type":"Metric","data":{"type":"trend","contains":"time"},"metric":"http_req_duration"}"#
            .to_owned(),
    ];

    for index in 0..33_000 {
        let hour = 10 + index / 3_600;
        let minute = index % 3_600 / 60;
        let second = index % 60;

        lines.push(format!(
            r#"{{"type":"Point","data":{{"time":"2026-05-27T{hour:02}:{minute:02}:{second:02}Z","value":{},"tags":{{"method":"GET","status":"200","name":"GET /api/tools"}}}},"metric":"http_req_duration"}}"#,
            if index == 1 { 1_000_000 } else { 1 }
        ));
    }

    let fixture = lines.join("\n");
    let output = K6Adapter.parse(SourceInput {
        bytes: fixture.as_bytes(),
        name: "bounded.jsonl",
    })?;

    assert!(output.extracts.len() <= 8);
    assert_eq!(output.run.summary.request_count, 33_000);
    assert!(output.series.len() <= 384);
    assert!(
        output
            .series
            .iter()
            .all(|series| series.points.len() <= 256)
    );
    assert!(
        output
            .series
            .iter()
            .filter(|series| series.metric_index == 0)
            .flat_map(|series| series.points.iter())
            .any(|point| point.v == 1_000_000.0 && point.t == 1_779_876_001_000)
    );

    Ok(())
}

#[test]
fn k6_duration_ignores_unrelated_late_points() -> Result<(), IngestError> {
    let fixture = [
        r#"{"type":"Point","data":{"time":"2026-05-27T10:00:00Z","value":100,"tags":{"status":"200","name":"GET /api/tools"}},"metric":"http_req_duration"}"#,
        r#"{"type":"Point","data":{"time":"2026-05-27T10:00:01Z","value":110,"tags":{"status":"200","name":"GET /api/tools"}},"metric":"http_req_duration"}"#,
        r#"{"type":"Point","data":{"time":"2026-05-27T11:00:00Z","value":99},"metric":"cpu_usage"}"#,
    ]
    .join("\n");
    let output = K6Adapter.parse(SourceInput {
        bytes: fixture.as_bytes(),
        name: "duration.jsonl",
    })?;

    assert_eq!(output.run.summary.duration_ms, 1_000);
    assert_eq!(
        output.metrics[1].stats,
        MetricStats::Throughput {
            count: 2,
            rate: 2.0,
        }
    );

    Ok(())
}

#[test]
fn point_only_k6_output_keeps_contract_extract() -> Result<(), IngestError> {
    let fixture = r#"{"type":"Point","data":{"time":"2026-05-27T10:00:00Z","value":100,"tags":{"status":"200","name":"GET /api/tools"}},"metric":"http_req_duration"}"#;
    let output = K6Adapter.parse(SourceInput {
        bytes: fixture.as_bytes(),
        name: "point-only.jsonl",
    })?;

    assert!(!output.extracts.is_empty());
    assert_eq!(
        output.extracts[0].path.as_deref(),
        Some("http_req_duration")
    );

    Ok(())
}

#[test]
fn serialized_ingest_output_uses_api_contract_shape() -> Result<(), Box<dyn std::error::Error>> {
    let output = K6Adapter.parse(SourceInput {
        bytes: K6_FIXTURE,
        name: "quickpizza.jsonl",
    })?;
    let value = serde_json::to_value(output)?;
    let object = value.as_object().ok_or("output must be a JSON object")?;

    assert!(object.contains_key("run"));
    assert!(object.contains_key("metrics"));
    assert!(object.contains_key("series"));
    assert!(object.contains_key("extracts"));
    assert!(!object.contains_key("source"));
    assert_eq!(value["run"]["source"], "k6");
    assert_eq!(value["run"]["summary"]["durationMs"], 4_000);
    assert_eq!(value["metrics"][0]["kind"], "latency");
    assert_eq!(value["series"][0]["metricIndex"], 0);
    assert!(value["extracts"][0]["lineStart"].is_number());

    Ok(())
}

#[test]
fn fixture_inventory_is_explicitly_covered_or_unsupported() -> Result<(), Box<dyn std::error::Error>>
{
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures");
    let mut files = collect_files(&root)?
        .into_iter()
        .map(|file| {
            file.strip_prefix(&root)
                .map(|path| path.to_string_lossy().replace('\\', "/"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    files.sort();

    let mut expected = INVENTORY
        .iter()
        .map(|(path, _)| (*path).to_owned())
        .collect::<Vec<_>>();
    expected.sort();

    assert_eq!(files, expected);
    assert!(
        INVENTORY
            .iter()
            .any(|(_, status)| *status == FixtureStatus::Unsupported)
    );

    Ok(())
}

/// Builds a k6 artifact with `count` http_req_duration points whose latencies are
/// `1.0, 2.0, ... count` ms, so the exact percentiles are known in closed form.
fn k6_ramp_fixture(count: usize) -> String {
    let mut lines = vec![
        r#"{"type":"Metric","metric":"http_req_duration","data":{"type":"trend","contains":"time"}}"#
            .to_owned(),
    ];

    for index in 0..count {
        let seconds = index;
        let value = (index + 1) as f64;
        let hour = 10 + seconds / 3_600;
        let minute = seconds % 3_600 / 60;
        let second = seconds % 60;

        lines.push(format!(
            r#"{{"type":"Point","metric":"http_req_duration","data":{{"time":"2026-05-27T{hour:02}:{minute:02}:{second:02}Z","value":{value},"tags":{{"method":"GET","status":"200","name":"GET /owners"}}}}}}"#,
        ));
    }

    lines.join("\n")
}

/// Exact linear-interpolated percentile of the ramp `1.0 ..= count`.
fn ramp_percentile(count: usize, q: f64) -> f64 {
    let rank = q * (count - 1) as f64;
    1.0 + rank
}

#[test]
fn large_run_latency_percentiles_stay_within_the_sketch_error_bound() -> Result<(), IngestError> {
    // Past LATENCY_EXACT_LIMIT (4096) the summary switches to the DDSketch, so a
    // ramp of 20_000 points exercises the approximate path.
    let count = 20_000;
    let output = K6Adapter.parse(SourceInput {
        bytes: k6_ramp_fixture(count).as_bytes(),
        name: "ramp.jsonl",
    })?;

    let MetricStats::Latency {
        count: parsed_count,
        p50: Some(p50),
        p95: Some(p95),
        p99: Some(p99),
        mean: Some(mean),
    } = output.metrics[0].stats
    else {
        return Err(IngestError::InvalidArtifact(
            "expected populated latency stats".to_owned(),
        ));
    };

    assert_eq!(parsed_count, count as u64);
    // Mean is tracked exactly even on the sketch path: average of 1..=count.
    let exact_mean = (count + 1) as f64 / 2.0;
    assert!((mean - exact_mean).abs() < 0.000_001);

    for (estimate, q) in [(p50, 0.50), (p95, 0.95), (p99, 0.99)] {
        let exact = ramp_percentile(count, q);

        assert!(
            (estimate - exact).abs() / exact <= 0.01,
            "q{q}: estimate {estimate} exceeds 1% of exact {exact}"
        );
    }

    Ok(())
}

#[test]
fn small_run_latency_percentiles_stay_exact() -> Result<(), IngestError> {
    // Below the exact limit, percentiles must be exact, not approximate.
    let count = 1_000;
    let output = K6Adapter.parse(SourceInput {
        bytes: k6_ramp_fixture(count).as_bytes(),
        name: "small-ramp.jsonl",
    })?;

    let MetricStats::Latency { p50: Some(p50), .. } = output.metrics[0].stats else {
        return Err(IngestError::InvalidArtifact(
            "expected populated latency stats".to_owned(),
        ));
    };

    assert!((p50 - ramp_percentile(count, 0.50)).abs() < 0.000_001);

    Ok(())
}

#[test]
fn latency_percentiles_are_exact_at_the_limit() -> Result<(), IngestError> {
    let count = LATENCY_EXACT_LIMIT;
    let output = K6Adapter.parse(SourceInput {
        bytes: k6_ramp_fixture(count).as_bytes(),
        name: "exact-limit.jsonl",
    })?;

    let MetricStats::Latency { p99: Some(p99), .. } = output.metrics[0].stats else {
        return Err(IngestError::InvalidArtifact(
            "expected populated latency stats".to_owned(),
        ));
    };

    assert!((p99 - ramp_percentile(count, 0.99)).abs() < 0.000_001);
    Ok(())
}

#[test]
fn latency_percentiles_keep_count_after_sketch_transition() -> Result<(), IngestError> {
    let count = LATENCY_EXACT_LIMIT + 1;
    let output = K6Adapter.parse(SourceInput {
        bytes: k6_ramp_fixture(count).as_bytes(),
        name: "sketch-transition.jsonl",
    })?;

    let MetricStats::Latency {
        count: parsed_count,
        p95: Some(p95),
        ..
    } = output.metrics[0].stats
    else {
        return Err(IngestError::InvalidArtifact(
            "expected populated latency stats".to_owned(),
        ));
    };
    let exact = ramp_percentile(count, 0.95);

    assert_eq!(parsed_count, count as u64);
    assert!((p95 - exact).abs() / exact <= LATENCY_RELATIVE_ERROR);
    Ok(())
}

#[test]
fn prometheus_streaming_matches_across_many_series() -> Result<(), IngestError> {
    // A wide matrix exercises the streaming series-by-series fold.
    let series: Vec<PrometheusFixture<'_>> = (0..16)
        .map(|_| {
            (
                "node_cpu_seconds_total",
                &[][..] as PrometheusLabels<'_>,
                &[
                    (1_700_000_000.0, "1"),
                    (1_700_000_001.0, "2"),
                    (1_700_000_002.0, "3"),
                ][..] as PrometheusSamples<'_>,
            )
        })
        .collect();
    let body = prometheus_fixture(&series);
    let output = PrometheusAdapter.parse(SourceInput {
        bytes: body.as_bytes(),
        name: "wide.json",
    })?;

    assert_eq!(output.metrics.len(), 16);
    assert!(matches!(
        output.metrics[0].stats,
        MetricStats::Infra {
            count: 3,
            max: Some(3.0),
            ..
        }
    ));

    Ok(())
}

fn k6_fixture(points: &[(&str, f64, &str, &str, &str)], metrics: &[(&str, &str, &str)]) -> String {
    let mut lines = vec![
        r#"{"type":"Metric","metric":"http_req_duration","data":{"type":"trend","contains":"time"}}"#
            .to_owned(),
        r#"{"type":"Metric","metric":"http_req_failed","data":{"type":"rate","contains":"default"}}"#
            .to_owned(),
        r#"{"type":"Metric","metric":"http_reqs","data":{"type":"counter","contains":"default"}}"#
            .to_owned(),
    ];

    lines.extend(metrics.iter().map(|(name, kind, contains)| {
        format!(
            r#"{{"type":"Metric","metric":"{name}","data":{{"type":"{kind}","contains":"{contains}"}}}}"#
        )
    }));
    lines.extend(points.iter().map(|(time, value, method, status, name)| {
        format!(
            r#"{{"type":"Point","metric":"http_req_duration","data":{{"time":"{time}","value":{value},"tags":{{"method":"{method}","status":"{status}","name":"{name}"}}}}}}"#
        )
    }));

    lines.join("\n")
}

fn prometheus_fixture(series: &[PrometheusFixture<'_>]) -> String {
    let results = series
        .iter()
        .map(|(name, labels, values)| {
            let mut labels = labels
                .iter()
                .map(|(key, value)| format!(r#""{key}":"{value}""#))
                .collect::<Vec<_>>();
            labels.insert(0, format!(r#""__name__":"{name}""#));
            let values = values
                .iter()
                .map(|(timestamp, value)| format!(r#"[{timestamp},"{value}"]"#))
                .collect::<Vec<_>>()
                .join(",");

            format!(
                r#"{{"metric":{{{labels}}},"values":[{values}]}}"#,
                labels = labels.join(",")
            )
        })
        .collect::<Vec<_>>()
        .join(",");

    format!(r#"{{"status":"success","data":{{"resultType":"matrix","result":[{results}]}}}}"#)
}
