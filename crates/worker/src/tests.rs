use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode, header::CONTENT_TYPE},
    response::Response,
};
use bytes::Bytes;
use maple_analysis::AnalysisRequest;
use maple_ingest::{
    Labels, Metric, MetricKind, MetricStats, Point, RunSource, Series, parse_source_streaming,
};
use serde_json::{Value, json};
use tower::ServiceExt;

use flate2::{Compression, write::GzEncoder};
use std::io::{BufReader, Cursor, Read, Write};

use super::{
    app,
    route::{LimitedReader, MAX_ARTIFACT_BYTES, decoded_reader, is_allowed_artifact_addr},
};

const BASE_TIME: u64 = 1_779_876_000_000;
const K6_FIXTURE: &str = include_str!("../../ingest/fixtures/k6/quickpizza.jsonl");
const K6_MALFORMED: &str = include_str!("../../ingest/fixtures/k6/malformed.jsonl");
const PROMETHEUS_FIXTURE: &str = include_str!("../../ingest/fixtures/prometheus/query-range.json");

#[tokio::test]
async fn health_returns_ready_status() -> Result<(), Box<dyn std::error::Error>> {
    let response = app()
        .oneshot(Request::builder().uri("/health").body(Body::empty())?)
        .await?;

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await?;

    assert_eq!(body, json!({ "ok": true, "status": "ready" }));
    Ok(())
}

#[tokio::test]
async fn ingest_k6_fixture_returns_typed_output() -> Result<(), Box<dyn std::error::Error>> {
    let body = json!({
        "source": "k6",
        "name": "quickpizza.jsonl",
        "payload": {
            "kind": "fixture",
            "content": K6_FIXTURE
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], true);
    assert_eq!(body["data"]["run"]["source"], "k6");
    assert_eq!(body["data"]["run"]["summary"]["requestCount"], 5);
    assert_eq!(body["data"]["metrics"][0]["name"], "http_req_duration");
    assert_eq!(body["data"]["extracts"][1]["kind"], "log");
    Ok(())
}

#[tokio::test]
async fn ingest_without_source_detects_prometheus() -> Result<(), Box<dyn std::error::Error>> {
    let body = json!({
        "name": "query-range.json",
        "payload": {
            "kind": "inline",
            "content": PROMETHEUS_FIXTURE
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], true);
    assert_eq!(body["data"]["run"]["source"], "prometheus");
    Ok(())
}

#[tokio::test]
async fn ingest_without_source_rejects_undetectable_content()
-> Result<(), Box<dyn std::error::Error>> {
    let body = json!({
        "name": "mystery.bin",
        "payload": {
            "kind": "inline",
            "content": "not a known artifact"
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "invalid_artifact");
    Ok(())
}

#[tokio::test]
async fn ingest_malformed_payload_returns_safe_error() -> Result<(), Box<dyn std::error::Error>> {
    let body = json!({
        "source": "k6",
        "name": "malformed.jsonl",
        "payload": {
            "kind": "inline",
            "content": K6_MALFORMED
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "parse_error");
    assert_eq!(body["error"]["message"], "artifact could not be parsed");
    assert!(
        body["error"]["detail"]
            .as_str()
            .is_some_and(|detail| detail.contains("line 1"))
    );
    Ok(())
}

#[tokio::test]
async fn ingest_url_payload_rejects_non_http_urls() -> Result<(), Box<dyn std::error::Error>> {
    let body = json!({
        "source": "k6",
        "name": "quickpizza.jsonl",
        "payload": {
            "kind": "url",
            "url": "file:///tmp/quickpizza.jsonl"
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "invalid_artifact");
    assert_eq!(body["error"]["message"], "artifact is invalid");
    assert_eq!(
        body["error"]["detail"],
        "artifact URL must use http or https"
    );
    Ok(())
}

#[tokio::test]
async fn ingest_url_payload_rejects_private_hosts() -> Result<(), Box<dyn std::error::Error>> {
    let cases = ["http://10.0.0.1/artifact", "http://169.254.169.254/latest"];

    for url in cases {
        let body = json!({
            "source": "k6",
            "name": "quickpizza.jsonl",
            "payload": {
                "kind": "url",
                "url": url
            }
        });
        let response = post_json("/ingest", body).await?;

        assert_eq!(response.status(), StatusCode::BAD_REQUEST);

        let body = json_body(response).await?;

        assert_eq!(body["ok"], false);
        assert_eq!(body["error"]["code"], "invalid_artifact");
        assert_eq!(body["error"]["message"], "artifact is invalid");
        assert_eq!(body["error"]["detail"], "artifact URL host is not allowed");
    }

    Ok(())
}

#[test]
fn artifact_host_filter_allows_loopback() -> Result<(), Box<dyn std::error::Error>> {
    // Local-only deployment: Convex storage serves artifacts from loopback.
    let cases = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

    for case in cases {
        assert!(is_allowed_artifact_addr(case.parse()?));
    }

    Ok(())
}

#[test]
fn artifact_host_filter_rejects_special_use_addresses() -> Result<(), Box<dyn std::error::Error>> {
    let cases = [
        "224.0.0.1",
        "198.18.0.1",
        "100.64.0.1",
        "240.0.0.1",
        "ff02::1",
    ];

    for case in cases {
        assert!(!is_allowed_artifact_addr(case.parse()?));
    }

    Ok(())
}

#[tokio::test]
async fn ingest_request_rejects_oversized_content_length() -> Result<(), Box<dyn std::error::Error>>
{
    let request = Request::builder()
        .method("POST")
        .uri("/ingest")
        .header(CONTENT_TYPE, "application/json")
        .header("content-length", MAX_ARTIFACT_BYTES + 4097)
        .body(Body::empty())?;

    let response = app().oneshot(request).await?;

    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    Ok(())
}

#[tokio::test]
async fn analyze_known_regression_returns_failed_verdict() -> Result<(), Box<dyn std::error::Error>>
{
    let request = AnalysisRequest {
        baselines: baselines(),
        candidate: run(
            "candidate",
            BASE_TIME + 60_000,
            &[120.0, 121.0, 180.0, 182.0, 185.0, 188.0, 190.0, 192.0],
            8.0,
            0.0,
        ),
    };
    let response = post_json("/analyze", serde_json::to_value(request)?).await?;

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], true);
    assert_eq!(body["data"]["verdict"], "failed");
    assert_eq!(body["data"]["primaryMetric"], "http_req_duration");
    assert_eq!(body["data"]["findings"][0]["kind"], "latency");
    Ok(())
}

#[tokio::test]
async fn analyze_invalid_input_returns_typed_error() -> Result<(), Box<dyn std::error::Error>> {
    let request = AnalysisRequest {
        baselines: Vec::new(),
        candidate: run("candidate", BASE_TIME, &[120.0, 121.0, 119.0], 10.0, 0.0),
    };
    let response = post_json("/analyze", serde_json::to_value(request)?).await?;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "not_enough_baseline");
    assert_eq!(
        body["error"]["message"],
        "at least one baseline run is required"
    );
    Ok(())
}

fn gzip(bytes: &[u8]) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(bytes)?;

    Ok(encoder.finish()?)
}

fn synth_k6_jsonl(points: usize) -> String {
    let mut out = String::new();

    for index in 0..points {
        let second_of_day = index % 86_400;
        let hour = second_of_day / 3_600;
        let minute = (second_of_day % 3_600) / 60;
        let second = second_of_day % 60;
        out.push_str(&format!(
            "{{\"type\":\"Point\",\"metric\":\"http_req_duration\",\"data\":{{\"time\":\"2026-05-27T{hour:02}:{minute:02}:{second:02}Z\",\"value\":{}}}}}\n",
            100 + index % 50
        ));
    }

    out
}

#[test]
fn gzip_and_plain_artifacts_stream_to_the_same_request_count()
-> Result<(), Box<dyn std::error::Error>> {
    let raw = synth_k6_jsonl(200_000);
    let raw_bytes = raw.clone().into_bytes();
    let gz_bytes = gzip(raw.as_bytes())?;

    assert!(gz_bytes.len() < raw_bytes.len() / 10);

    let from_plain = parse_source_streaming(
        RunSource::K6,
        decoded_reader(Bytes::from(raw_bytes)),
        "synth.jsonl",
    )?;
    let from_gzip = parse_source_streaming(
        RunSource::K6,
        decoded_reader(Bytes::from(gz_bytes)),
        "synth.jsonl",
    )?;

    assert_eq!(from_plain.run.summary.request_count, 200_000);
    assert!(!from_plain.extracts.is_empty());
    assert_eq!(
        from_gzip.run.summary.request_count,
        from_plain.run.summary.request_count
    );
    assert_eq!(from_gzip.metrics, from_plain.metrics);
    Ok(())
}

#[test]
fn decoded_k6_limit_error_maps_to_invalid_artifact() {
    let bytes = vec![b'a'; 4096];
    let reader = LimitedReader::new(Cursor::new(bytes), 1024);
    let result = parse_source_streaming(RunSource::K6, BufReader::new(reader), "too-large.jsonl");

    assert!(result.is_err_and(|error| {
        error.to_string() == "invalid artifact: decompressed artifact exceeds maximum allowed size"
    }));
}

#[test]
fn decoded_non_k6_limit_error_maps_to_invalid_artifact() {
    let bytes = vec![b'a'; 4096];
    let reader = LimitedReader::new(Cursor::new(bytes), 1024);
    let result = parse_source_streaming(
        RunSource::Prometheus,
        BufReader::new(reader),
        "too-large.json",
    );

    assert!(result.is_err_and(|error| {
        error.to_string() == "invalid artifact: decompressed artifact exceeds maximum allowed size"
    }));
}

#[test]
fn limited_reader_aborts_past_the_decompressed_ceiling() {
    let bytes = vec![b'a'; 4096];
    let mut reader = LimitedReader::new(Cursor::new(bytes), 1024);
    let mut sink = Vec::new();
    let result = reader.read_to_end(&mut sink);

    assert!(result.is_err());
    assert_eq!(
        result.err().map(|error| error.kind()),
        Some(std::io::ErrorKind::InvalidData)
    );
}

async fn post_json(path: &str, body: Value) -> Result<Response, Box<dyn std::error::Error>> {
    let request = Request::builder()
        .method("POST")
        .uri(path)
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(serde_json::to_vec(&body)?))?;

    Ok(app().oneshot(request).await?)
}

async fn json_body(response: Response) -> Result<Value, Box<dyn std::error::Error>> {
    let bytes = to_bytes(response.into_body(), 1_000_000).await?;

    Ok(serde_json::from_slice(&bytes)?)
}

fn baselines() -> Vec<maple_analysis::NormalizedRun> {
    vec![
        run(
            "baseline_1",
            BASE_TIME,
            &[118.0, 121.0, 119.0, 122.0, 120.0, 121.0],
            10.0,
            0.0,
        ),
        run(
            "baseline_2",
            BASE_TIME + 1_000,
            &[119.0, 120.0, 118.0, 121.0, 122.0, 120.0],
            10.2,
            0.0,
        ),
        run(
            "baseline_3",
            BASE_TIME + 2_000,
            &[120.0, 122.0, 119.0, 121.0, 118.0, 120.0],
            9.9,
            0.0,
        ),
    ]
}

fn run(
    run_id: &str,
    started_at: u64,
    latencies: &[f64],
    throughput: f64,
    error_rate: f64,
) -> maple_analysis::NormalizedRun {
    maple_analysis::NormalizedRun {
        run_id: run_id.to_owned(),
        source: RunSource::K6,
        started_at,
        ended_at: started_at + latencies.len() as u64 * 1_000,
        metrics: vec![
            latency_metric(latencies),
            throughput_metric(latencies.len() as u64, throughput),
            error_rate_metric(latencies.len() as u64, error_rate),
        ],
        series: vec![Series {
            metric_index: 0,
            index: 0,
            points: points(started_at, latencies),
        }],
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
    maple_analysis::percentile(values, percentile)
        .ok()
        .map(|statistic| statistic.value)
}
