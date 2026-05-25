//! HTTP worker boundary for Rust-backed ingest and analysis calls.

use axum::{
    Json, Router,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use cruize_analysis::{AnalysisError, AnalysisOutput, AnalysisRequest, analyze as analyze_run};
use cruize_ingest::{
    GatlingAdapter, IngestError, IngestOutput, JmeterAdapter, K6Adapter, OtlpAdapter,
    PrometheusAdapter, RunSource, SourceAdapter, SourceInput,
};
use serde::{Deserialize, Serialize};

/// Builds the worker router.
pub fn app() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/ingest", post(ingest))
        .route("/analyze", post(analyze))
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse {
        ok: true,
        status: "ready",
    })
}

async fn ingest(Json(request): Json<IngestRequest>) -> WorkerResult<IngestOutput> {
    let content = match request.payload {
        IngestPayload::Inline { content } => content,
        IngestPayload::Fixture { content } => content,
        IngestPayload::FileUrl { .. } => {
            return Err(WorkerError::source_unreachable(
                "file URL ingest is not available in the local worker",
            ));
        }
    };
    let input = SourceInput {
        bytes: content.as_bytes(),
        name: &request.name,
    };
    let output = match request.source {
        RunSource::K6 => K6Adapter.parse(input),
        RunSource::Jmeter => JmeterAdapter.parse(input),
        RunSource::Gatling => GatlingAdapter.parse(input),
        RunSource::Prometheus => PrometheusAdapter.parse(input),
        RunSource::Otlp => OtlpAdapter.parse(input),
    }
    .map_err(WorkerError::from)?;

    Ok(WorkerResponse::ok(output))
}

async fn analyze(Json(request): Json<AnalysisRequest>) -> WorkerResult<AnalysisOutput> {
    analyze_run(&request)
        .map(WorkerResponse::ok)
        .map_err(WorkerError::from)
}

type WorkerResult<T> = Result<WorkerResponse<T>, WorkerError>;

/// Request accepted by the worker ingest endpoint.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestRequest {
    /// Source adapter to use for this artifact.
    pub source: RunSource,
    /// Stable artifact name.
    pub name: String,
    /// Artifact payload.
    pub payload: IngestPayload,
}

/// Payload accepted by the worker ingest endpoint.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum IngestPayload {
    /// Inline artifact content.
    Inline {
        /// Raw artifact content.
        content: String,
    },
    /// Small fixture content for local contract tests.
    Fixture {
        /// Raw fixture content.
        content: String,
    },
    /// Artifact available at a private worker-readable URL.
    FileUrl {
        /// Private artifact URL.
        url: String,
    },
}

/// Successful worker response envelope.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkerResponse<T> {
    /// Discriminator for stable TypeScript boundary validation.
    pub ok: bool,
    /// Endpoint payload.
    pub data: T,
}

impl<T> WorkerResponse<T> {
    const fn ok(data: T) -> Self {
        Self { ok: true, data }
    }
}

impl<T> IntoResponse for WorkerResponse<T>
where
    T: Serialize,
{
    fn into_response(self) -> Response {
        (StatusCode::OK, Json(self)).into_response()
    }
}

/// Worker error response envelope.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkerError {
    /// Discriminator for stable TypeScript boundary validation.
    pub ok: bool,
    /// Safe typed error payload.
    pub error: ErrorBody,
}

impl WorkerError {
    fn source_unreachable(detail: &str) -> Self {
        Self {
            ok: false,
            error: ErrorBody {
                code: "source_unreachable",
                message: "source is unreachable",
                detail: Some(detail.to_owned()),
            },
        }
    }
}

impl IntoResponse for WorkerError {
    fn into_response(self) -> Response {
        let status = match self.error.code {
            "source_unreachable" => StatusCode::BAD_GATEWAY,
            "not_enough_baseline" | "insufficient_samples" | "non_finite_metric" => {
                StatusCode::UNPROCESSABLE_ENTITY
            }
            _ => StatusCode::BAD_REQUEST,
        };

        (status, Json(self)).into_response()
    }
}

impl From<IngestError> for WorkerError {
    fn from(error: IngestError) -> Self {
        let (code, message, detail) = match error {
            IngestError::UnsupportedSource => ("unsupported_source", "unsupported source", None),
            IngestError::ParseError {
                source_kind,
                detail,
            } => (
                "parse_error",
                "artifact could not be parsed",
                Some(format!("{source_kind:?}: {detail}")),
            ),
            IngestError::SchemaError {
                source_kind,
                detail,
            } => (
                "schema_error",
                "artifact failed source validation",
                Some(format!("{source_kind:?}: {detail}")),
            ),
            IngestError::InvalidArtifact(detail) => {
                ("invalid_artifact", "artifact is invalid", Some(detail))
            }
            IngestError::SourceUnreachable => ("source_unreachable", "source is unreachable", None),
            IngestError::NotImplemented(source) => (
                "not_implemented",
                "source adapter is not implemented",
                Some(format!("{source:?}")),
            ),
        };

        Self {
            ok: false,
            error: ErrorBody {
                code,
                message,
                detail,
            },
        }
    }
}

impl From<AnalysisError> for WorkerError {
    fn from(error: AnalysisError) -> Self {
        let (code, message, detail) = match error {
            AnalysisError::NotEnoughBaseline => (
                "not_enough_baseline",
                "at least one baseline run is required",
                None,
            ),
            AnalysisError::StaleBaseline(run_id) => (
                "stale_baseline",
                "baseline is too old",
                Some(format!("run `{run_id}` is outside the baseline window")),
            ),
            AnalysisError::MissingMetric(metric) => {
                ("missing_metric", "metric is missing", Some(metric))
            }
            AnalysisError::InsufficientSamples(metric) => (
                "insufficient_samples",
                "metric has insufficient samples",
                Some(metric),
            ),
            AnalysisError::NonFiniteMetric(metric) => (
                "non_finite_metric",
                "metric contains a non-finite value",
                Some(metric),
            ),
        };

        Self {
            ok: false,
            error: ErrorBody {
                code,
                message,
                detail,
            },
        }
    }
}

/// Safe typed error body returned by worker endpoints.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorBody {
    /// Stable machine-readable error code.
    pub code: &'static str,
    /// Safe user-facing summary.
    pub message: &'static str,
    /// Optional safe diagnostic detail.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthResponse {
    ok: bool,
    status: &'static str,
}

#[cfg(test)]
mod tests {
    use axum::{
        body::{Body, to_bytes},
        http::{Request, StatusCode, header::CONTENT_TYPE},
        response::Response,
    };
    use cruize_analysis::AnalysisRequest;
    use cruize_ingest::{Labels, Metric, MetricKind, MetricStats, Point, RunSource, Series};
    use serde_json::{Value, json};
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
    async fn ingest_malformed_payload_returns_safe_error() -> Result<(), Box<dyn std::error::Error>>
    {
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
    async fn analyze_known_regression_returns_failed_verdict()
    -> Result<(), Box<dyn std::error::Error>> {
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
}
