use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode, header::CONTENT_TYPE},
    response::Response,
};
use cruize_analysis::AnalysisRequest;
use cruize_ingest::{Labels, Metric, MetricKind, MetricStats, Point, RunSource, Series};
use serde_json::{Value, json};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};
use tower::ServiceExt;

use super::app;

const BASE_TIME: u64 = 1_779_876_000_000;
const K6_FIXTURE: &str = include_str!("../../ingest/fixtures/k6/quickpizza.jsonl");
const K6_MALFORMED: &str = include_str!("../../ingest/fixtures/k6/malformed.jsonl");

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
async fn ingest_url_payload_fetches_and_parses_k6() -> Result<(), Box<dyn std::error::Error>> {
    let url = serve_once(StatusCode::OK, K6_FIXTURE).await?;
    let body = json!({
        "source": "k6",
        "name": "quickpizza.jsonl",
        "payload": {
            "kind": "url",
            "url": url
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], true);
    assert_eq!(body["data"]["run"]["summary"]["requestCount"], 5);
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
async fn ingest_url_payload_rejects_unsuccessful_status() -> Result<(), Box<dyn std::error::Error>>
{
    let url = serve_once(StatusCode::NOT_FOUND, "missing").await?;
    let body = json!({
        "source": "k6",
        "name": "quickpizza.jsonl",
        "payload": {
            "kind": "url",
            "url": url
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::BAD_GATEWAY);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "source_unreachable");
    assert_eq!(body["error"]["message"], "source is unreachable");
    assert_eq!(
        body["error"]["detail"],
        "artifact URL returned an unsuccessful status"
    );
    Ok(())
}

#[tokio::test]
async fn ingest_url_payload_rejects_redirects() -> Result<(), Box<dyn std::error::Error>> {
    let url = serve_once_with_headers(
        StatusCode::FOUND,
        "redirect",
        &[("location", "http://127.0.0.1/redirected")],
    )
    .await?;
    let body = json!({
        "source": "k6",
        "name": "quickpizza.jsonl",
        "payload": {
            "kind": "url",
            "url": url
        }
    });
    let response = post_json("/ingest", body).await?;

    assert_eq!(response.status(), StatusCode::BAD_GATEWAY);

    let body = json_body(response).await?;

    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "source_unreachable");
    assert_eq!(body["error"]["message"], "source is unreachable");
    assert_eq!(
        body["error"]["detail"],
        "artifact URL returned an unsuccessful status"
    );
    Ok(())
}

#[tokio::test]
async fn ingest_url_payload_rejects_oversized_artifacts() -> Result<(), Box<dyn std::error::Error>>
{
    let url = serve_once_with_length(StatusCode::OK, "too large", 25 * 1024 * 1024 + 1).await?;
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
    assert_eq!(
        body["error"]["detail"],
        "artifact exceeds maximum allowed size"
    );
    Ok(())
}

#[tokio::test]
async fn ingest_url_payload_rejects_invalid_utf8() -> Result<(), Box<dyn std::error::Error>> {
    let url = serve_once_bytes(StatusCode::OK, &[0xff, 0xfe, 0xfd]).await?;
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
    assert_eq!(body["error"]["detail"], "artifact is not valid UTF-8");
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

async fn serve_once(status: StatusCode, body: &str) -> Result<String, Box<dyn std::error::Error>> {
    serve_once_with_length(status, body, body.len()).await
}

async fn serve_once_bytes(
    status: StatusCode,
    body: &[u8],
) -> Result<String, Box<dyn std::error::Error>> {
    serve_once_response(status, body.to_vec(), body.len(), &[]).await
}

async fn serve_once_with_headers(
    status: StatusCode,
    body: &str,
    headers: &[(&str, &str)],
) -> Result<String, Box<dyn std::error::Error>> {
    serve_once_response(status, body.as_bytes().to_vec(), body.len(), headers).await
}

async fn serve_once_with_length(
    status: StatusCode,
    body: &str,
    length: usize,
) -> Result<String, Box<dyn std::error::Error>> {
    serve_once_response(status, body.as_bytes().to_vec(), length, &[]).await
}

async fn serve_once_response(
    status: StatusCode,
    body: Vec<u8>,
    length: usize,
    headers: &[(&str, &str)],
) -> Result<String, Box<dyn std::error::Error>> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    let headers = headers
        .iter()
        .map(|(name, value)| format!("{name}: {value}\r\n"))
        .collect::<String>();

    tokio::spawn(async move {
        if let Ok((mut socket, _)) = listener.accept().await {
            let mut request = [0; 1024];
            let _ = socket.read(&mut request).await;
            let response = format!(
                "HTTP/1.1 {} {}\r\n{}content-length: {}\r\nconnection: close\r\n\r\n",
                status.as_u16(),
                status.canonical_reason().unwrap_or("status"),
                headers,
                length
            );
            let _ = socket.write_all(response.as_bytes()).await;
            let _ = socket.write_all(&body).await;
        }
    });

    Ok(format!("http://{addr}/artifact"))
}

fn baselines() -> Vec<cruize_analysis::NormalizedRun> {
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
) -> cruize_analysis::NormalizedRun {
    cruize_analysis::NormalizedRun {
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
    cruize_analysis::percentile(values, percentile)
        .ok()
        .map(|statistic| statistic.value)
}
