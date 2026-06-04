use axum::{
    Json, Router,
    routing::{get, post},
};
use cruize_analysis::{AnalysisOutput, AnalysisRequest, analyze as analyze_run};
use cruize_ingest::{
    GatlingAdapter, IngestOutput, JmeterAdapter, K6Adapter, OtlpAdapter, PrometheusAdapter,
    RunSource, SourceAdapter, SourceInput,
};

use crate::{
    error::WorkerError,
    schema::{HealthResponse, IngestPayload, IngestRequest, WorkerResponse},
};

const FETCH_TIMEOUT_SECONDS: u64 = 30;
const MAX_ARTIFACT_BYTES: u64 = 25 * 1024 * 1024;

type WorkerResult<T> = Result<WorkerResponse<T>, WorkerError>;

pub(crate) fn router() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/ingest", post(ingest))
        .route("/analyze", post(analyze))
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse::ready())
}

async fn ingest(Json(request): Json<IngestRequest>) -> WorkerResult<IngestOutput> {
    let content = match request.payload {
        IngestPayload::Inline { content } | IngestPayload::Fixture { content } => content,
        IngestPayload::Url { url } => fetch_artifact(&url).await?,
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

async fn fetch_artifact(url: &str) -> Result<String, WorkerError> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| WorkerError::invalid_artifact("artifact URL is invalid"))?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(WorkerError::invalid_artifact(
            "artifact URL must use http or https",
        ));
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(FETCH_TIMEOUT_SECONDS))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be fetched"))?;
    let response = client
        .get(parsed)
        .send()
        .await
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be fetched"))?;

    if !response.status().is_success() {
        return Err(WorkerError::source_unreachable(
            "artifact URL returned an unsuccessful status",
        ));
    }

    if response
        .content_length()
        .is_some_and(|size| size > MAX_ARTIFACT_BYTES)
    {
        return Err(WorkerError::invalid_artifact(
            "artifact exceeds maximum allowed size",
        ));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|_| WorkerError::source_unreachable("artifact URL could not be read"))?;

    if bytes.len() as u64 > MAX_ARTIFACT_BYTES {
        return Err(WorkerError::invalid_artifact(
            "artifact exceeds maximum allowed size",
        ));
    }

    String::from_utf8(bytes.to_vec())
        .map_err(|_| WorkerError::invalid_artifact("artifact is not valid UTF-8"))
}
