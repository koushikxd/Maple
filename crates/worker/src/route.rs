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
